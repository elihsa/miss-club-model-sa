-- Ticketing for events (3 Dec 2026, Eli request): per-event ticket tiers,
-- orders and order items. Run once in the Supabase SQL editor.
-- Payments are SIMULATED until a real payment gateway is connected: orders are
-- stored with payment_provider = 'simulated' and status = 'paid'.

-- Ticket tiers per event (General, VIP, etc.). Capacity NULL = unlimited.
CREATE TABLE IF NOT EXISTS public.ticket_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  price_cents integer NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
  capacity integer CHECK (capacity IS NULL OR capacity >= 0),
  display_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One row per purchase. items holds a display snapshot; ticket_order_items
-- holds the relational rows used for capacity counts.
CREATE TABLE IF NOT EXISTS public.ticket_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  event_id uuid NOT NULL REFERENCES public.events(id),
  buyer_name text NOT NULL,
  buyer_email text NOT NULL,
  buyer_phone text,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_cents integer NOT NULL DEFAULT 0 CHECK (total_cents >= 0),
  status text NOT NULL DEFAULT 'paid' CHECK (status IN ('paid','cancelled','refunded')),
  payment_provider text NOT NULL DEFAULT 'simulated',
  terms_accepted boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ticket_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.ticket_orders(id) ON DELETE CASCADE,
  tier_id uuid NOT NULL REFERENCES public.ticket_tiers(id),
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0)
);

CREATE INDEX IF NOT EXISTS idx_ticket_tiers_event ON public.ticket_tiers(event_id);
CREATE INDEX IF NOT EXISTS idx_ticket_orders_event ON public.ticket_orders(event_id);
CREATE INDEX IF NOT EXISTS idx_ticket_order_items_tier ON public.ticket_order_items(tier_id);
CREATE INDEX IF NOT EXISTS idx_ticket_order_items_order ON public.ticket_order_items(order_id);

ALTER TABLE public.ticket_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_order_items ENABLE ROW LEVEL SECURITY;

-- Admin dashboard (signed-in staff) manages tiers and views orders.
CREATE POLICY "Authenticated manage ticket tiers" ON public.ticket_tiers
  FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Authenticated read ticket orders" ON public.ticket_orders
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated read ticket order items" ON public.ticket_order_items
  FOR SELECT TO authenticated USING (true);

-- No anon policies: public buyers purchase through /api/submit?form=tickets,
-- which uses the service key. Tier lists are served via /api/events?include=tiers.
