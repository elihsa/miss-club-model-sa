const { setCors } = require('../lib/cors');
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing Supabase environment variables');
}

const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});

function handler(req, res) {
  setCors(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    return getCandidates(req, res);
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

// Public candidate list for the site's candidate gallery, Spotlight and the
// public candidate profile page (/candidate?id=...). Only display fields are
// returned: identity, location, pageant profile (platform, essay, occupation,
// education, height, talent, public Instagram handle) and publicity photos.
// Applicant PII (dob, email, phone, address, emergency-contact fields, intro
// video and file metadata) stays server-side; the signed-in admin dashboard
// reads full records through Supabase directly.
// Declined and deleted applications are never public (Eli, 1 Dec 2026):
// declining a candidate in admin must remove her from the site.
const PUBLIC_FIELDS = 'id, full_name, city, province, event_id, event_name, status, platform, essay, occupation, education, height, talent, instagram, headshot_url, fullbody_url, created_at';

async function getCandidates(req, res) {
  try {
    const { data, error } = await supabase
      .from('applications')
      .select(PUBLIC_FIELDS)
      .not('status', 'in', '("declined","deleted")')
      .order('created_at', { ascending: false });

    if (error) throw error;

    return res.status(200).json(data || []);
  } catch (error) {
    console.error('Get candidates error:', error);
    return res.status(500).json({ error: error.message });
  }
}

module.exports = handler;
