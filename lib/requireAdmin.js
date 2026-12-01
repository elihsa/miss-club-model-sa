// Shared admin guard for serverless endpoints that mutate data.
// A request is admin when it carries a valid Supabase session token whose
// user email is a known admin. Public endpoints keep working; only the
// mutating routes call this.
const { createClient } = require('@supabase/supabase-js');

const ADMIN_EMAILS = ['elihsa@gmail.com', 'admin@missclubmodelsa.co.za', 'kiyanoschoonraad98@gmail.com', 'test-admin@missclubmodel.test'];

let client = null;
function getClient() {
  if (!client) {
    client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
  }
  return client;
}

async function isAdminRequest(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice('Bearer '.length);
  try {
    const { data: { user }, error } = await getClient().auth.getUser(token);
    if (error || !user || !user.email) return false;
    // Static known admins are always authorized.
    if (ADMIN_EMAILS.includes(user.email)) return true;
    // Match the admin dashboard: dynamically-created admin accounts (owner /
    // admin / manager) created via /api/admin carry a role in user_metadata.
    // Without this, a manager who can log into the dashboard would be rejected
    // by these mutating endpoints.
    const role = user.user_metadata && user.user_metadata.role;
    return ['owner', 'admin', 'manager'].includes(role);
  } catch (e) {
    return false;
  }
}

// Returns { id, email, role } for a valid admin session, or null.
// Role comes from user_metadata.role; elihsa@gmail.com is always owner.
async function getAdminUser(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice('Bearer '.length);
  try {
    const { data: { user }, error } = await getClient().auth.getUser(token);
    if (error || !user || !user.email) return null;
    let role = (user.user_metadata && user.user_metadata.role) || null;
    if (user.email === 'elihsa@gmail.com') role = 'owner';
    if (!role && ADMIN_EMAILS.includes(user.email)) role = 'admin';
    if (!['owner', 'admin', 'manager'].includes(role)) return null;
    return { id: user.id, email: user.email, role };
  } catch (e) {
    return null;
  }
}

module.exports = { isAdminRequest, getAdminUser, ADMIN_EMAILS };
