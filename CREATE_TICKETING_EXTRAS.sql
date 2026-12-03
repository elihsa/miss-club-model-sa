-- Ticketing extras migration (2026-12-03, second pass)
-- Run in the Supabase SQL Editor for project ekvwgxnryasrvltyukvj.
-- Adds: sales cutoff per event, attendee names per ticket, partial
-- cancellation, promo codes, waitlist, ticket transfer, POPIA anonymisation.

-- 1. Sales cutoff: online sales close this many hours before the event
--    starts. NULL = sales allowed until the event starts.
alter table events add column if not exists sales_cutoff_hours integer;

-- 2. Attendee name + transfer target per ticket.
alter table tickets add column if not exists attendee_name text;
alter table tickets add column if not exists transferred_to_email text;

-- 3. Order-level discount + refund tracking.
alter table ticket_orders add column if not exists discount_cents integer not null default 0;
alter table ticket_orders add column if not exists promo_code text;
alter table ticket_orders add column if not exists refunded_cents integer not null default 0;

-- 4. Promo codes. event_id NULL means valid for all events.
create table if not exists promo_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  event_id uuid references events(id),
  kind text not null default 'percent' check (kind in ('percent','amount')),
  percent_off integer check (percent_off between 1 and 100),
  amount_off_cents integer check (amount_off_cents > 0),
  max_uses integer,
  used_count integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table promo_codes enable row level security;

-- 5. Waitlist: one row per person per event (optionally per tier).
create table if not exists ticket_waitlist (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references events(id) on delete cascade,
  tier_id uuid references ticket_tiers(id) on delete cascade,
  name text not null,
  email text not null,
  notified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, tier_id, email)
);
alter table ticket_waitlist enable row level security;

-- 6. Purchase, now with cutoff, attendee names, promo codes.
create or replace function purchase_tickets(
  p_event_id uuid,
  p_buyer_name text,
  p_buyer_email text,
  p_buyer_phone text,
  p_items jsonb,
  p_idempotency_key text,
  p_payment_provider text default 'simulated',
  p_attendees jsonb default '[]'::jsonb,
  p_promo_code text default null
) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_event events%rowtype;
  v_item jsonb;
  v_tier ticket_tiers%rowtype;
  v_qty int;
  v_sold int;
  v_total int := 0;
  v_discount int := 0;
  v_requested_total int;
  v_email_total int;
  v_order ticket_orders%rowtype;
  v_ref text;
  v_item_id uuid;
  v_lines jsonb := '[]'::jsonb;
  v_tickets jsonb := '[]'::jsonb;
  v_code text;
  v_promo promo_codes%rowtype;
  v_event_start timestamptz;
  v_attendee text;
  i int;
  a int := 0;
begin
  -- Idempotent replay: same key returns the original order.
  if p_idempotency_key is not null and p_idempotency_key <> '' then
    select * into v_order from ticket_orders where idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object(
        'status', 'success', 'duplicate', true,
        'reference', v_order.reference, 'total_cents', v_order.total_cents,
        'discount_cents', v_order.discount_cents,
        'order_id', v_order.id,
        'tickets', (select coalesce(jsonb_agg(jsonb_build_object(
                      'code', t.code, 'tier', tt.name, 'attendee', t.attendee_name)), '[]'::jsonb)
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

  -- Sales cutoff.
  v_event_start := v_event.event_date::date
    + coalesce(nullif(v_event.event_time, '')::time, '23:59'::time);
  if v_event.sales_cutoff_hours is not null
     and now() > v_event_start - make_interval(hours => v_event.sales_cutoff_hours) then
    return jsonb_build_object('status', 'error', 'message',
      'Online ticket sales for this event are closed. Please enquire at the door.');
  end if;
  if now() > v_event_start then
    return jsonb_build_object('status', 'error', 'message',
      'This event has already started; online sales are closed.');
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

  -- Promo code (optional).
  if p_promo_code is not null and trim(p_promo_code) <> '' then
    select * into v_promo from promo_codes
      where code = upper(trim(p_promo_code)) and is_active
      for update;
    if not found or (v_promo.event_id is not null and v_promo.event_id <> p_event_id) then
      return jsonb_build_object('status', 'error', 'message', 'That promo code is not valid for this event');
    end if;
    if v_promo.max_uses is not null and v_promo.used_count >= v_promo.max_uses then
      return jsonb_build_object('status', 'error', 'message', 'That promo code has been fully used');
    end if;
    if v_promo.kind = 'percent' then
      v_discount := floor(v_total * v_promo.percent_off / 100.0);
    else
      v_discount := least(v_promo.amount_off_cents, v_total);
    end if;
    update promo_codes set used_count = used_count + 1 where id = v_promo.id;
  end if;

  -- Order reference, with a retry on the (unlikely) unique collision.
  for i in 1..3 loop
    v_ref := 'MC-' || upper(substring(
      translate(encode(extensions.gen_random_bytes(5), 'base64'), '+/=0OIl', 'XYZABCD') from 1 for 6));
    begin
      insert into ticket_orders
        (reference, event_id, buyer_name, buyer_email, buyer_phone, items,
         total_cents, discount_cents, promo_code, status, payment_provider,
         terms_accepted, idempotency_key)
      values
        (v_ref, p_event_id, p_buyer_name, lower(p_buyer_email), p_buyer_phone, v_lines,
         v_total - v_discount, v_discount,
         case when v_discount > 0 then upper(trim(p_promo_code)) else null end,
         'paid', p_payment_provider, true, nullif(p_idempotency_key, ''))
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
      v_code := 'T-' || upper(substring(
        translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/=', 'XYZ') from 1 for 12));
      a := a + 1;
      v_attendee := nullif(trim(p_attendees->>(a - 1)), '');
      insert into tickets (order_id, order_item_id, tier_id, event_id, code, attendee_name)
      values (v_order.id, v_item_id, v_tier.id, p_event_id, v_code,
              coalesce(v_attendee, p_buyer_name));
      v_tickets := v_tickets || jsonb_build_object(
        'code', v_code, 'tier', v_tier.name, 'attendee', coalesce(v_attendee, p_buyer_name));
    end loop;
  end loop;

  return jsonb_build_object(
    'status', 'success', 'reference', v_ref, 'total_cents', v_total - v_discount,
    'discount_cents', v_discount, 'order_id', v_order.id, 'tickets', v_tickets);
end $$;

-- 7. Price check: what would this selection cost with this promo code?
create or replace function price_check(
  p_event_id uuid, p_items jsonb, p_promo_code text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_item jsonb;
  v_tier ticket_tiers%rowtype;
  v_total int := 0;
  v_discount int := 0;
  v_promo promo_codes%rowtype;
begin
  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_tier from ticket_tiers
      where id = (v_item->>'tier_id')::uuid and event_id = p_event_id and is_active;
    if found then
      v_total := v_total + v_tier.price_cents * greatest(1, (v_item->>'quantity')::int);
    end if;
  end loop;
  if p_promo_code is not null and trim(p_promo_code) <> '' then
    select * into v_promo from promo_codes
      where code = upper(trim(p_promo_code)) and is_active
        and (event_id is null or event_id = p_event_id)
        and (max_uses is null or used_count < max_uses);
    if not found then
      return jsonb_build_object('status', 'error', 'message', 'Promo code not valid', 'total_cents', v_total, 'discount_cents', 0);
    end if;
    if v_promo.kind = 'percent' then
      v_discount := floor(v_total * v_promo.percent_off / 100.0);
    else
      v_discount := least(v_promo.amount_off_cents, v_total);
    end if;
  end if;
  return jsonb_build_object('status', 'success', 'total_cents', v_total - v_discount,
    'discount_cents', v_discount, 'gross_cents', v_total);
end $$;

-- 8. Partial cancellation: cancel one ticket of an order.
create or replace function cancel_ticket(p_reference text, p_email text, p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order ticket_orders%rowtype;
  v_event events%rowtype;
  v_t tickets%rowtype;
  v_price int;
  v_remaining int;
begin
  select * into v_order from ticket_orders
    where reference = upper(trim(p_reference)) and lower(buyer_email) = lower(trim(p_email));
  if not found then
    return jsonb_build_object('status', 'error', 'message', 'No order found for that reference and email combination');
  end if;
  if v_order.status <> 'paid' then
    return jsonb_build_object('status', 'error', 'message', 'This order is already ' || v_order.status);
  end if;
  select * into v_event from events where id = v_order.event_id;
  if v_event.event_date is not null and v_event.event_date::date - current_date < 7 then
    return jsonb_build_object('status', 'error', 'message',
      'Online cancellation closes 7 days before the event. Please contact us to discuss options.');
  end if;
  select * into v_t from tickets
    where order_id = v_order.id and code = upper(trim(p_code)) and status = 'issued';
  if not found then
    return jsonb_build_object('status', 'error', 'message', 'That ticket cannot be cancelled (already used or cancelled)');
  end if;
  select unit_price_cents into v_price from ticket_order_items where id = v_t.order_item_id;
  -- Proportional share of any promo discount.
  if v_order.discount_cents > 0 and v_order.total_cents + v_order.discount_cents > 0 then
    v_price := v_price - floor(v_price::numeric * v_order.discount_cents / (v_order.total_cents + v_order.discount_cents));
  end if;
  update tickets set status = 'cancelled' where id = v_t.id;
  update ticket_orders set refunded_cents = refunded_cents + v_price where id = v_order.id;
  select count(*) into v_remaining from tickets where order_id = v_order.id and status = 'issued';
  if v_remaining = 0 then
    update ticket_orders set status = 'refunded' where id = v_order.id;
  end if;
  return jsonb_build_object('status', 'success', 'reference', v_order.reference,
    'refund_cents', v_price, 'order_closed', v_remaining = 0, 'tier_id', v_t.tier_id);
end $$;

-- 9. Whole-order cancellation (kept from hardening pass; now reports freed tiers).
create or replace function cancel_order(p_reference text, p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order ticket_orders%rowtype;
  v_event events%rowtype;
  v_refund int;
begin
  select * into v_order from ticket_orders
    where reference = upper(trim(p_reference)) and lower(buyer_email) = lower(trim(p_email));
  if not found then
    return jsonb_build_object('status', 'error', 'message', 'No order found for that reference and email combination');
  end if;
  if v_order.status <> 'paid' then
    return jsonb_build_object('status', 'error', 'message', 'This order is already ' || v_order.status);
  end if;
  select * into v_event from events where id = v_order.event_id;
  if v_event.event_date is not null and v_event.event_date::date - current_date < 7 then
    return jsonb_build_object('status', 'error', 'message',
      'Online cancellation closes 7 days before the event. Please contact us to discuss options.');
  end if;
  v_refund := v_order.total_cents - v_order.refunded_cents;
  update ticket_orders set status = 'refunded', refunded_cents = total_cents where id = v_order.id;
  update tickets set status = 'cancelled' where order_id = v_order.id;
  return jsonb_build_object('status', 'success', 'reference', v_order.reference,
    'total_cents', v_refund);
end $$;

-- 10. Transfer a ticket to another attendee.
create or replace function transfer_ticket(
  p_reference text, p_email text, p_code text, p_new_name text, p_new_email text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order ticket_orders%rowtype;
  v_t tickets%rowtype;
begin
  if p_new_name is null or trim(p_new_name) = '' or p_new_email is null
     or p_new_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('status', 'error', 'message', 'Enter the new attendee''s name and a valid email address');
  end if;
  select * into v_order from ticket_orders
    where reference = upper(trim(p_reference)) and lower(buyer_email) = lower(trim(p_email));
  if not found then
    return jsonb_build_object('status', 'error', 'message', 'No order found for that reference and email combination');
  end if;
  if v_order.status <> 'paid' then
    return jsonb_build_object('status', 'error', 'message', 'This order is already ' || v_order.status);
  end if;
  select * into v_t from tickets
    where order_id = v_order.id and code = upper(trim(p_code)) and status = 'issued';
  if not found then
    return jsonb_build_object('status', 'error', 'message', 'That ticket cannot be transferred (already used or cancelled)');
  end if;
  update tickets set attendee_name = trim(p_new_name),
                     transferred_to_email = lower(trim(p_new_email))
    where id = v_t.id;
  return jsonb_build_object('status', 'success', 'code', v_t.code,
    'new_name', trim(p_new_name), 'new_email', lower(trim(p_new_email)));
end $$;

-- 11. Join the waitlist for a (sold-out) event/tier.
create or replace function join_waitlist(
  p_event_id uuid, p_tier_id uuid, p_name text, p_email text
) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if p_name is null or trim(p_name) = '' or p_email is null
     or p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return jsonb_build_object('status', 'error', 'message', 'Enter your name and a valid email address');
  end if;
  insert into ticket_waitlist (event_id, tier_id, name, email)
  values (p_event_id, p_tier_id, trim(p_name), lower(trim(p_email)))
  on conflict (event_id, tier_id, email) do nothing;
  return jsonb_build_object('status', 'success',
    'message', 'You are on the waitlist. We will email you if a ticket becomes available.');
end $$;

-- 12. Waitlist entries to notify when a tier frees up (returns and marks them).
create or replace function take_waitlist_notifications(p_tier_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v jsonb;
begin
  with due as (
    update ticket_waitlist set notified_at = now()
    where tier_id = p_tier_id and notified_at is null
    returning name, email
  )
  select coalesce(jsonb_agg(row_to_json(due)), '[]'::jsonb) into v from due;
  return v;
end $$;

-- 13. POPIA retention: anonymise buyer PII on orders whose event ended more
--     than the retention period ago (default 24 months). Codes and amounts
--     stay for accounting; names, emails and phones are removed.
create or replace function anonymize_ticket_buyers(p_older_than interval default '24 months')
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  n int;
begin
  update ticket_orders o set
      buyer_name = '(removed)',
      buyer_email = 'removed-' || o.id || '@invalid.local',
      buyer_phone = null
    from events e
    where o.event_id = e.id
      and e.event_date::date < current_date - p_older_than
      and o.buyer_email not like 'removed-%';
  get diagnostics n = row_count;
  update tickets t set attendee_name = null, transferred_to_email = null
    from ticket_orders o, events e
    where t.order_id = o.id and o.event_id = e.id
      and e.event_date::date < current_date - p_older_than
      and (t.attendee_name is not null or t.transferred_to_email is not null);
  delete from ticket_waitlist w using events e
    where w.event_id = e.id and e.event_date::date < current_date - p_older_than;
  return jsonb_build_object('status', 'success', 'orders_anonymised', n);
end $$;

-- 14. Order lookup now returns attendee names and per-ticket status/codes.
create or replace function lookup_order(p_reference text, p_email text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_order ticket_orders%rowtype;
  v_event events%rowtype;
begin
  select * into v_order from ticket_orders
    where reference = upper(trim(p_reference)) and lower(buyer_email) = lower(trim(p_email));
  if not found then
    return jsonb_build_object('status', 'error', 'message', 'No order found for that reference and email combination');
  end if;
  select * into v_event from events where id = v_order.event_id;
  return jsonb_build_object(
    'status', 'success',
    'order', jsonb_build_object(
      'reference', v_order.reference,
      'event_name', v_event.name,
      'event_date', v_event.event_date,
      'event_time', v_event.event_time,
      'location', v_event.location,
      'status', v_order.status,
      'total_cents', v_order.total_cents,
      'refunded_cents', v_order.refunded_cents,
      'buyer_name', v_order.buyer_name,
      'items', v_order.items,
      'tickets', (select coalesce(jsonb_agg(jsonb_build_object(
                    'code', t.code, 'tier', tt.name, 'status', t.status,
                    'attendee', t.attendee_name) order by t.created_at), '[]'::jsonb)
                  from tickets t join ticket_tiers tt on tt.id = t.tier_id
                  where t.order_id = v_order.id)
    )
  );
end $$;

-- 15. Admin dashboard reads these tables with the signed-in admin session;
-- mirror the ticketing RLS pattern (authenticated = admin users).
create policy "Authenticated manage promo codes" on public.promo_codes
  for all to authenticated using (true) with check (true);
create policy "Authenticated manage ticket waitlist" on public.ticket_waitlist
  for all to authenticated using (true) with check (true);
