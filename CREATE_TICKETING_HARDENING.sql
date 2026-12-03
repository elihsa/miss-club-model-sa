-- Ticketing hardening migration (2026-12-03)
-- Run in the Supabase SQL Editor for project ekvwgxnryasrvltyukvj.
-- Adds: venue capacity on events, per-seat tickets with unguessable codes,
-- atomic purchase (no overselling), idempotency, door check-in, buyer
-- self-service lookup + cancellation.

-- 1. Venue capacity on events: the maximum number of tickets that may be on
--    sale for the event in total (set at event creation in admin).
alter table events add column if not exists venue_capacity integer;

-- 2. Idempotency key on orders: a retried/duplicated submit returns the
--    original order instead of creating a second one.
alter table ticket_orders add column if not exists idempotency_key text unique;

-- 3. One ticket row per seat, each with its own unguessable code.
create table if not exists tickets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references ticket_orders(id) on delete cascade,
  order_item_id uuid references ticket_order_items(id) on delete set null,
  tier_id uuid not null references ticket_tiers(id),
  event_id uuid not null references events(id),
  code text not null unique,
  status text not null default 'issued' check (status in ('issued','checked_in','cancelled')),
  checked_in_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tickets_order_idx on tickets(order_id);
create index if not exists tickets_event_idx on tickets(event_id);
-- No public RLS policies: all access goes through the security-definer RPCs
-- below, so codes cannot be enumerated.
alter table tickets enable row level security;

-- 4. Unguessable per-ticket code: 72 bits of randomness, URL-safe.
create or replace function gen_ticket_code() returns text
language plpgsql volatile as $$
declare
  c text;
begin
  c := translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/=', 'XYZ');
  return 'T-' || upper(substring(c from 1 for 12));
end $$;

-- 5. Atomic purchase: locks the event and tier rows inside one transaction,
--    re-checks capacity under the lock, then writes order + items + one
--    ticket per seat. Concurrent purchases serialise on the row locks, so a
--    tier can never sell past its capacity.
create or replace function purchase_tickets(
  p_event_id uuid,
  p_buyer_name text,
  p_buyer_email text,
  p_buyer_phone text,
  p_items jsonb,
  p_idempotency_key text,
  p_payment_provider text default 'simulated'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_event events%rowtype;
  v_item jsonb;
  v_tier ticket_tiers%rowtype;
  v_qty int;
  v_sold int;
  v_total int := 0;
  v_requested_total int;
  v_email_total int;
  v_order ticket_orders%rowtype;
  v_ref text;
  v_item_id uuid;
  v_lines jsonb := '[]'::jsonb;
  v_tickets jsonb := '[]'::jsonb;
  v_code text;
  i int;
begin
  -- Idempotent replay: same key returns the original order.
  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select * into v_order from ticket_orders where idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object(
        'status', 'success', 'duplicate', true,
        'reference', v_order.reference, 'total_cents', v_order.total_cents,
        'order_id', v_order.id,
        'tickets', (select coalesce(jsonb_agg(jsonb_build_object('code', t.code, 'tier', tt.name)), '[]'::jsonb)
                    from tickets t join ticket_tiers tt on tt.id = t.tier_id
                    where t.order_id = v_order.id)
      );
    end if;
  end if;

  select * into v_event from events where id = p_event_id for update;
  if not found then
    return jsonb_build_object('status', 'error', 'message', 'Event not found');
  end if;
  if v_event.status <> 'launched' then
    return jsonb_build_object('status', 'error', 'message', 'Tickets are not on sale for this event');
  end if;

  select coalesce(sum((x->>'quantity')::int), 0) into v_requested_total
  from jsonb_array_elements(p_items) x;
  if v_requested_total is null or v_requested_total < 1 then
    return jsonb_build_object('status', 'error', 'message', 'Please select at least one ticket');
  end if;

  -- Fraud guard: one email may hold at most 10 paid tickets per event.
  select coalesce(sum(oi.quantity), 0) into v_email_total
  from ticket_order_items oi
  join ticket_orders o on o.id = oi.order_id
  where o.event_id = p_event_id and o.status = 'paid'
    and lower(o.buyer_email) = lower(p_buyer_email);
  if v_email_total + v_requested_total > 10 then
    return jsonb_build_object('status', 'error', 'message',
      'A maximum of 10 tickets per event applies per email address');
  end if;

  -- Validate tiers and capacity under row locks.
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::int;
    if v_qty is null or v_qty < 1 or v_qty > 10 then
      return jsonb_build_object('status', 'error', 'message', 'Invalid ticket selection');
    end if;
    select * into v_tier from ticket_tiers
      where id = (v_item->>'tier_id')::uuid and event_id = p_event_id and is_active
      for update;
    if not found then
      return jsonb_build_object('status', 'error', 'message',
        'One or more selected tickets are no longer available');
    end if;
    select coalesce(sum(oi.quantity), 0) into v_sold
    from ticket_order_items oi
    join ticket_orders o on o.id = oi.order_id
    where oi.tier_id = v_tier.id and o.status = 'paid';
    if v_tier.capacity is not null and v_sold + v_qty > v_tier.capacity then
      return jsonb_build_object('status', 'error', 'message',
        case when v_tier.capacity - v_sold <= 0
          then '"' || v_tier.name || '" is sold out'
          else 'Only ' || (v_tier.capacity - v_sold) || ' "' || v_tier.name || '" ticket' ||
               (case when v_tier.capacity - v_sold = 1 then '' else 's' end) || ' left'
        end);
    end if;
    v_total := v_total + v_tier.price_cents * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'tier_id', v_tier.id, 'name', v_tier.name,
      'quantity', v_qty, 'unit_price_cents', v_tier.price_cents);
  end loop;

  -- Order reference, with a retry on the (unlikely) unique collision.
  for i in 1..3 loop
    v_ref := 'MC-' || upper(substring(
      translate(encode(extensions.gen_random_bytes(5), 'base64'), '+/=0OIl', 'XYZABCD') from 1 for 6));
    begin
      insert into ticket_orders
        (reference, event_id, buyer_name, buyer_email, buyer_phone, items,
         total_cents, status, payment_provider, terms_accepted, idempotency_key)
      values
        (v_ref, p_event_id, p_buyer_name, lower(p_buyer_email), p_buyer_phone, v_lines,
         v_total, 'paid', p_payment_provider, true, nullif(p_idempotency_key, ''))
      returning * into v_order;
      exit;
    exception when unique_violation then
      if i = 3 then raise; end if;
    end;
  end loop;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::int;
    select * into v_tier from ticket_tiers where id = (v_item->>'tier_id')::uuid;
    insert into ticket_order_items (order_id, tier_id, quantity, unit_price_cents)
    values (v_order.id, v_tier.id, v_qty, v_tier.price_cents)
    returning id into v_item_id;
    for i in 1..v_qty loop
      v_code := gen_ticket_code();
      insert into tickets (order_id, order_item_id, tier_id, event_id, code)
      values (v_order.id, v_item_id, v_tier.id, p_event_id, v_code);
      v_tickets := v_tickets || jsonb_build_object('code', v_code, 'tier', v_tier.name);
    end loop;
  end loop;

  return jsonb_build_object(
    'status', 'success', 'reference', v_ref, 'total_cents', v_total,
    'order_id', v_order.id, 'tickets', v_tickets);
end $$;

-- 6. Door redemption: marks a ticket used exactly once. Second scan of the
--    same code reports "already used" with the original check-in time.
create or replace function check_in_ticket(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_t tickets%rowtype;
  v_event_name text;
  v_event_date date;
  v_tier_name text;
begin
  select * into v_t from tickets where code = upper(trim(p_code));
  if not found then
    return jsonb_build_object('status', 'error', 'message', 'Ticket not found - check the code');
  end if;
  select name, event_date into v_event_name, v_event_date from events where id = v_t.event_id;
  select name into v_tier_name from ticket_tiers where id = v_t.tier_id;
  if v_t.status = 'issued' then
    update tickets set status = 'checked_in', checked_in_at = now()
      where id = v_t.id and status = 'issued';
    return jsonb_build_object('status', 'checked_in', 'code', v_t.code,
      'tier', v_tier_name, 'event', v_event_name, 'event_date', v_event_date);
  end if;
  return jsonb_build_object('status', v_t.status, 'code', v_t.code,
    'tier', v_tier_name, 'event', v_event_name, 'event_date', v_event_date,
    'checked_in_at', v_t.checked_in_at,
    'message', case v_t.status
      when 'checked_in' then 'Already used at ' || to_char(v_t.checked_in_at, 'YYYY-MM-DD HH24:MI')
      when 'cancelled' then 'Cancelled or refunded - do not admit'
      else v_t.status end);
end $$;

-- 7. Public ticket verification (no buyer PII): powers ticket.html so door
--    staff can scan a QR and see valid / used / cancelled.
create or replace function get_ticket(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_t tickets%rowtype;
  v_event_name text;
  v_event_date date;
  v_event_time text;
  v_location text;
  v_tier_name text;
begin
  select * into v_t from tickets where code = upper(trim(p_code));
  if not found then
    return jsonb_build_object('status', 'error', 'message', 'Ticket not found');
  end if;
  select name, event_date, event_time, location into v_event_name, v_event_date, v_event_time, v_location
    from events where id = v_t.event_id;
  select name into v_tier_name from ticket_tiers where id = v_t.tier_id;
  return jsonb_build_object(
    'status', v_t.status, 'code', v_t.code, 'tier', v_tier_name,
    'event', v_event_name, 'event_date', v_event_date,
    'event_time', v_event_time, 'location', v_location,
    'checked_in_at', v_t.checked_in_at);
end $$;

-- 8. Buyer self-service: look up an order by reference + email (both must
--    match, so the reference alone is not enough).
create or replace function lookup_order(p_reference text, p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order ticket_orders%rowtype;
  v_event_name text;
  v_event_date date;
begin
  select * into v_order from ticket_orders
    where reference = upper(trim(p_reference)) and lower(buyer_email) = lower(trim(p_email));
  if not found then
    return jsonb_build_object('status', 'error', 'message',
      'No order found for that reference and email combination');
  end if;
  select name, event_date into v_event_name, v_event_date from events where id = v_order.event_id;
  return jsonb_build_object(
    'status', 'success',
    'order', jsonb_build_object(
      'reference', v_order.reference, 'status', v_order.status,
      'buyer_name', v_order.buyer_name, 'total_cents', v_order.total_cents,
      'created_at', v_order.created_at, 'items', v_order.items),
    'event', jsonb_build_object('name', v_event_name, 'event_date', v_event_date),
    'tickets', (select coalesce(jsonb_agg(jsonb_build_object(
                  'code', t.code, 'tier', tt.name, 'status', t.status)), '[]'::jsonb)
                from tickets t join ticket_tiers tt on tt.id = t.tier_id
                where t.order_id = v_order.id));
end $$;

-- 9. Buyer self-service cancellation. Policy: full (simulated) refund up to
--    7 days before the event; inside 7 days the buyer must contact us.
create or replace function cancel_order(p_reference text, p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order ticket_orders%rowtype;
  v_event events%rowtype;
begin
  select * into v_order from ticket_orders
    where reference = upper(trim(p_reference)) and lower(buyer_email) = lower(trim(p_email));
  if not found then
    return jsonb_build_object('status', 'error', 'message',
      'No order found for that reference and email combination');
  end if;
  if v_order.status <> 'paid' then
    return jsonb_build_object('status', 'error', 'message',
      'This order is already ' || v_order.status);
  end if;
  select * into v_event from events where id = v_order.event_id;
  if v_event.event_date is not null and v_event.event_date::date - current_date < 7 then
    return jsonb_build_object('status', 'error', 'message',
      'Online cancellation closes 7 days before the event. Please contact us to discuss options.');
  end if;
  update ticket_orders set status = 'refunded' where id = v_order.id;
  update tickets set status = 'cancelled' where order_id = v_order.id;
  return jsonb_build_object('status', 'success', 'reference', v_order.reference,
    'total_cents', v_order.total_cents);
end $$;
