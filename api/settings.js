const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing Supabase environment variables');
}

const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});

const { setCors } = require('../lib/cors');
const { isAdminRequest, getAdminUser } = require('../lib/requireAdmin');
const builder = require('../lib/builderGuard');

// Settings change the site's email routing and name, so writes are
// admin-only: a valid Supabase session token for a known admin email.
// GET returns only the site name and design tokens unless the caller is an admin.
async function handler(req, res) {
  setCors(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'GET') {
    return getSettings(req, res);
  }

  if (req.method === 'POST' || req.method === 'PUT') {
    const adminUser = await getAdminUser(req);
    if (!adminUser) {
      return res.status(401).json({ error: 'Unauthorized - admin sign-in required to change settings' });
    }
    const action = req.body && req.body.action;
    // Site Builder second factor, history and undo (see lib/builderGuard.js).
    if (action === 'builderOtpRequest') {
      const r = await builder.requestOtp(adminUser);
      return res.status(r.status).json(r.body);
    }
    if (action === 'builderOtpVerify') {
      const r = await builder.verifyOtp(adminUser, req.body.code);
      return res.status(r.status).json(r.body);
    }
    if (['builderCheck', 'builderHistory', 'builderUndo', 'builderRestore'].includes(action) ||
        (req.body && req.body.key === 'design_tokens')) {
      if (!builder.hasBuilderAccess(req, adminUser)) {
        return res.status(403).json({ error: 'Site Builder PIN required', code: 'builder_pin_required' });
      }
      if (action === 'builderCheck') return res.status(200).json({ status: 'success' });
      if (action === 'builderHistory') { const r = await builder.history(); return res.status(r.status).json(r.body); }
      if (action === 'builderUndo') { const r = await builder.undo(adminUser); return res.status(r.status).json(r.body); }
      if (action === 'builderRestore') { const r = await builder.restore(adminUser, req.body.versionId); return res.status(r.status).json(r.body); }
    }
    req.adminUser = adminUser;
    return updateSettings(req, res);
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

// Default design tokens mirror the values hardcoded in each page's <style>
// block. The Site Builder edits a superset of these; the frontend loader maps
// the builder's keys onto the live page CSS variables.
const DEFAULT_DESIGN_TOKENS = {
  colorGold: '#c9a84c', colorGoldLight: '#f0d878', colorGoldDark: '#8b6914',
  colorBlack: '#0a0a0a', colorDark: '#1a1a1a', colorDarker: '#121212',
  colorCream: '#f5f0e8', colorTextMuted: '#999999',
  fontHeading: '\'Playfair Display\', serif', fontBody: '\'Inter\', sans-serif', fontButton: '\'Playfair Display\', serif',
  sectionPy: '100px', sectionPx: '40px', containerMax: '1400px',
  radiusBtn: '8px', radiusCard: '16px',
  shadowMd: '0 8px 24px rgba(0,0,0,0.3)', shadowGold: '0 8px 30px rgba(201,168,76,0.3)',
  transitionNormal: '300ms ease', animFadeIn: '300ms', animSlideUp: '400ms'
};

async function getSettings(req, res) {
  try {
    // ?key=design_tokens returns the visual tokens; default is email_settings.
    const key = req.query.key === 'design_tokens' ? 'design_tokens' : 'email_settings';
    const isTokens = key === 'design_tokens';
    // Email routing and signatures are admin-only. Signed-out callers get
    // the site name and design tokens, which the public pages need.
    const admin = !isTokens && await isAdminRequest(req);

    const { data, error } = await supabase
      .from('site_settings')
      .select('key, value, description')
      .eq('key', key)
      .single();

    if (error) {
      // Return defaults if not found
      const defaults = isTokens ? DEFAULT_DESIGN_TOKENS : !admin ? { site_name: 'Miss Club Model SA' } : {
        candidate_application_email: 'elihsa@gmail.com',
        venue_partner_email: 'elihsa@gmail.com',
        event_registration_email: 'elihsa@gmail.com',
        contact_email: 'elihsa@gmail.com',
        send_all_to_same: false,
        global_email: 'elihsa@gmail.com',
        candidate_signature: '',
        venue_signature: '',
        event_signature: '',
        site_name: 'Miss Club Model SA'
      };
      return res.status(200).json({ status: 'success', data: defaults });
    }

    // Parse the value to ensure it has the right structure
    const parsedValue = typeof data.value === 'string' ? JSON.parse(data.value) : data.value;

    if (isTokens) return res.status(200).json({ status: 'success', data: parsedValue });
    const full = { ...parsedValue, site_name: parsedValue.site_name || 'Miss Club Model SA' };
    return res.status(200).json({ status: 'success', data: admin ? full : { site_name: full.site_name } });
  } catch (error) {
    console.error('Error fetching settings:', error);
    return res.status(200).json({ status: 'success', data: {} });
  }
}

async function updateSettings(req, res) {
  try {
    const body = req.body || {};
    const key = body.key === 'design_tokens' ? 'design_tokens' : 'email_settings';

    if (key === 'design_tokens') {
      // Design tokens: a plain object of CSS custom-property values.
      if (typeof body.value !== 'object' || body.value === null || Array.isArray(body.value)) {
        return res.status(400).json({ error: 'value must be a JSON object of design tokens' });
      }
      const previousLive = await builder.readSetting('design_tokens');
      const { data, error } = await supabase
        .from('site_settings')
        .upsert([{
          key: 'design_tokens',
          value: body.value,
          description: 'Visual design tokens edited via the Site Builder'
        }], { onConflict: 'key' })
        .select()
        .single();

      if (error) throw error;
      await builder.recordPublish(req.adminUser, body.value, previousLive);
      return res.status(200).json({ status: 'success', data: data.value });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const fields = ['candidate_application_email', 'venue_partner_email', 'event_registration_email', 'contact_email', 'global_email'];

    for (const field of fields) {
      if (body[field] && !emailRegex.test(body[field])) {
        return res.status(400).json({ error: `Invalid email format for ${field}` });
      }
    }

    // Ensure site_name is preserved or set to default
    if (!body.site_name) {
      body.site_name = 'Miss Club Model SA';
    }

    const { data, error } = await supabase
      .from('site_settings')
      .upsert([{
        key: 'email_settings',
        value: body,
        description: 'Email configuration for form submissions and site settings'
      }], { onConflict: 'key' })
      .select()
      .single();

    if (error) throw error;

    return res.status(200).json({
      status: 'success',
      data: data.value
    });
  } catch (error) {
    console.error('Update settings error:', error);
    return res.status(500).json({ error: error.message });
  }
}

module.exports = handler;
