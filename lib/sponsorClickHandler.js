// Sponsor click-through logging (Eli, 6 Dec 2026).
// GET /api/sponsor-click?id=<sponsor uuid>&page=<page label>
// Logs the click server-side (time, IP, user agent, referrer, page,
// sponsor id) to sponsor_clicks, then 302-redirects to the sponsor's
// website. POPIA: retained 90 days, then purged from the admin dashboard.
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false }
});

const FALLBACK = 'https://missclubmodel.vercel.app/';

function redirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  return res.end();
}

module.exports = async function sponsorClickHandler(req, res) {
  try {
    const id = String((req.query && req.query.id) || '');
    if (!/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(id)) {
      return redirect(res, FALLBACK);
    }
    const page = String((req.query && req.query.page) || '').replace(/[<>"']/g, '').slice(0, 100);
    const ip = (String(req.headers['x-forwarded-for'] || '').split(',')[0].trim())
      || (req.socket && req.socket.remoteAddress)
      || null;
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 500);
    const referrer = String(req.headers['referer'] || '').slice(0, 500);

    const { data: sponsor, error: lookupError } = await supabase
      .from('sponsors')
      .select('id, website_url')
      .eq('id', id)
      .single();

    if (lookupError || !sponsor) {
      return redirect(res, FALLBACK);
    }

    const { error: logError } = await supabase
      .from('sponsor_clicks')
      .insert([{ sponsor_id: id, ip, user_agent: userAgent, referrer, page }]);
    if (logError) console.error('Sponsor click log failed:', logError.message);

    const dest = /^https?:\/\//i.test(sponsor.website_url || '') ? sponsor.website_url : FALLBACK;
    return redirect(res, dest);
  } catch (err) {
    console.error('Sponsor click error:', err.message);
    return redirect(res, FALLBACK);
  }
};
