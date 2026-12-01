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
// Only APPROVED candidates are public (QA finding, 1 Dec 2026): new
// applications land as 'undecided' and must never appear on the public site
// before an admin approves them (POPIA). Declined/deleted stay excluded.
const PUBLIC_FIELDS = 'id, full_name, city, province, event_id, event_name, status, platform, essay, occupation, education, height, talent, instagram, headshot_url, fullbody_url, created_at';

const MEDIA_BUCKET = 'videos';
const PUBLIC_MARKER = `/object/public/${MEDIA_BUCKET}/`;

// Turn a stored public media URL into a 1-hour signed URL for the same file.
// Passes through anything that is not a URL from this bucket.
async function signMediaUrl(url) {
  if (!url || typeof url !== 'string') return url;
  const idx = url.indexOf(PUBLIC_MARKER);
  if (idx === -1) return url;
  const path = url.slice(idx + PUBLIC_MARKER.length);
  try {
    const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600);
    if (error || !data || !data.signedUrl) return url;
    return data.signedUrl;
  } catch (e) {
    console.error('signMediaUrl error:', e.message);
    return url;
  }
}

async function getCandidates(req, res) {
  try {
    const { data, error } = await supabase
      .from('applications')
      .select(PUBLIC_FIELDS)
      .eq('status', 'approved')
      .order('created_at', { ascending: false });

    if (error) throw error;

    // Applicant media lives in the 'videos' storage bucket, which is being
    // moved to private (POPIA: applicant photos/videos must not be world
    // readable). Serve short-lived signed URLs instead of permanent public
    // ones. Works in both bucket states, so nothing breaks before the flip.
    const signed = await Promise.all((data || []).map(async (row) => {
      const out = { ...row };
      out.headshot_url = await signMediaUrl(row.headshot_url);
      out.fullbody_url = await signMediaUrl(row.fullbody_url);
      return out;
    }));

    return res.status(200).json(signed);
  } catch (error) {
    console.error('Get candidates error:', error);
    return res.status(500).json({ error: error.message });
  }
}

module.exports = handler;
