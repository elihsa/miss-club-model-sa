-- Run this in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/ekvwgxnryasrvltyukvj/sql/new

-- 1. Create interested_parties table
CREATE TABLE IF NOT EXISTS interested_parties (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  event_id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT NOT NULL,
  favorite_candidate TEXT,
  submitted_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE interested_parties ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon insert interested_parties" ON interested_parties;
CREATE POLICY "Allow anon insert interested_parties" ON interested_parties
  FOR INSERT TO anon WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated read interested_parties" ON interested_parties;
CREATE POLICY "Allow authenticated read interested_parties" ON interested_parties
  FOR SELECT TO authenticated USING (true);

-- 2. Create event_organizers table
CREATE TABLE IF NOT EXISTS event_organizers (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  venue_name TEXT NOT NULL,
  venue_location TEXT NOT NULL,
  venue_address TEXT,
  website_url TEXT,
  venue_description TEXT,
  capacity INT,
  equipment TEXT,
  availability TEXT,
  terms_accepted BOOLEAN DEFAULT FALSE,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE event_organizers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon insert event_organizers" ON event_organizers;
CREATE POLICY "Allow anon insert event_organizers" ON event_organizers
  FOR INSERT TO anon WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated read event_organizers" ON event_organizers;
CREATE POLICY "Allow authenticated read event_organizers" ON event_organizers
  FOR SELECT TO authenticated USING (true);

-- 3. Create events table
CREATE TABLE IF NOT EXISTS events (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  event_date DATE NOT NULL,
  event_time TEXT,
  location TEXT,
  description TEXT,
  poster_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow anon insert events" ON events;
CREATE POLICY "Allow anon insert events" ON events
  FOR INSERT TO anon WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated read events" ON events;
CREATE POLICY "Allow authenticated read events" ON events
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Allow authenticated update events" ON events;
CREATE POLICY "Allow authenticated update events" ON events
  FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "Allow authenticated delete events" ON events;
CREATE POLICY "Allow authenticated delete events" ON events
  FOR DELETE TO authenticated USING (true);

-- 4. Update videos bucket to allow webp
UPDATE storage.buckets 
SET allowed_mime_types = ARRAY['video/mp4', 'video/webm', 'video/quicktime', 'image/jpeg', 'image/png', 'image/webp']
WHERE id = 'videos';

-- 5. Create sponsors table
CREATE TABLE IF NOT EXISTS sponsors (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  logo_url TEXT,
  website_url TEXT,
  tier TEXT DEFAULT 'partner' CHECK (tier IN ('platinum', 'gold', 'silver', 'bronze', 'partner')),
  description TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  display_order INT DEFAULT 0,
  start_date DATE,
  end_date DATE,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE sponsors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated read sponsors" ON sponsors;
CREATE POLICY "Allow authenticated read sponsors" ON sponsors
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Allow authenticated insert sponsors" ON sponsors;
CREATE POLICY "Allow authenticated insert sponsors" ON sponsors
  FOR INSERT TO authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Allow authenticated update sponsors" ON sponsors;
CREATE POLICY "Allow authenticated update sponsors" ON sponsors
  FOR UPDATE TO authenticated USING (true);

DROP POLICY IF EXISTS "Allow authenticated delete sponsors" ON sponsors;
CREATE POLICY "Allow authenticated delete sponsors" ON sponsors
  FOR DELETE TO authenticated USING (true);

-- Public read for active sponsors (for frontend display)
DROP POLICY IF EXISTS "Allow anon read active sponsors" ON sponsors;
CREATE POLICY "Allow anon read active sponsors" ON sponsors
  FOR SELECT TO anon USING (is_active = true AND (start_date IS NULL OR start_date <= CURRENT_DATE) AND (end_date IS NULL OR end_date >= CURRENT_DATE));

-- Storage bucket for sponsor logos (run in Supabase Storage UI)
-- INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- VALUES ('sponsors', 'sponsors', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
-- ON CONFLICT (id) DO NOTHING;