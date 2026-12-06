// Site Builder second factor, publish history and undo (Eli, 6 Dec 2026).
//
// - Admin login alone does not open the Site Builder: the admin must also enter
//   a one-time PIN emailed to their own address (free, via Resend).
// - PIN: 6 digits, stored only as an HMAC (never plain), expires in 10 minutes,
//   max 5 wrong tries per PIN, max 3 PINs per 15 minutes, 30 s between sends.
// - A correct PIN returns a builder token: HMAC-signed, bound to the admin's user
//   id, valid 60 minutes, kept by the browser in sessionStorage (session-scoped).
// - Publishing, history and undo all require BOTH the admin session and a valid
//   builder token, enforced here on the server.
// - Every published design is kept in a version history (site_settings row
//   'design_tokens_history', newest last, capped at 30) so a publish can be undone.
// State lives in the existing site_settings table: no new table or function.
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');
const { Resend } = require('resend');
const { EMAIL_FROM } = require('./emailFrom');

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_TRIES = 5;
const SEND_WINDOW_MS = 15 * 60 * 1000;
const SEND_MAX_PER_WINDOW = 3;
const SEND_COOLDOWN_MS = 30 * 1000;
const TOKEN_TTL_MS = 60 * 60 * 1000;
const HISTORY_MAX = 30;
const HISTORY_KEY = 'design_tokens_history';

let client = null;
function db() {
  if (!client) {
    client = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
  }
  return client;
}

function secret() {
  return process.env.BUILDER_SECRET || process.env.SUPABASE_SERVICE_KEY || '';
}

function hmac(data) {
  return crypto.createHmac('sha256', secret()).update(data).digest('base64url');
}

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function signBuilderToken(userId, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ u: userId, exp: now + TOKEN_TTL_MS })).toString('base64url');
  return payload + '.' + hmac('builder:' + payload);
}

function verifyBuilderToken(token, userId, now = Date.now()) {
  if (!token || typeof token !== 'string' || !userId) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !safeEqual(sig, hmac('builder:' + payload))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.u === userId && typeof data.exp === 'number' && data.exp > now;
  } catch (e) {
    return false;
  }
}

function hasBuilderAccess(req, adminUser) {
  return !!adminUser && verifyBuilderToken(req.headers['x-builder-token'], adminUser.id);
}

async function readSetting(key) {
  const { data } = await db().from('site_settings').select('value').eq('key', key).maybeSingle();
  if (!data) return null;
  return typeof data.value === 'string' ? JSON.parse(data.value) : data.value;
}

async function writeSetting(key, value, description) {
  const { error } = await db().from('site_settings').upsert([{ key, value, description }], { onConflict: 'key' });
  if (error) throw error;
}

function maskEmail(email) {
  const [name, domain] = String(email).split('@');
  return (name.slice(0, 2) + '***@' + domain);
}

// Step 1: email a new PIN to the admin's own address.
async function requestOtp(adminUser, now = Date.now()) {
  const key = 'builder_otp_' + adminUser.id;
  const state = (await readSetting(key)) || { sends: [] };
  const sends = (state.sends || []).filter(t => now - t < SEND_WINDOW_MS);
  const last = sends.length ? Math.max(...sends) : 0;
  if (now - last < SEND_COOLDOWN_MS) {
    return { status: 429, body: { error: 'Please wait a moment before requesting another PIN.' } };
  }
  if (sends.length >= SEND_MAX_PER_WINDOW) {
    return { status: 429, body: { error: 'Too many PIN requests. Try again in 15 minutes.' } };
  }
  if (!process.env.RESEND_API_KEY) {
    return { status: 503, body: { error: 'Email is not configured, so a PIN cannot be sent.' } };
  }

  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const exp = now + OTP_TTL_MS;
  await writeSetting(key, {
    hash: hmac('otp:' + adminUser.id + ':' + code),
    exp,
    tries: 0,
    sends: [...sends, now]
  }, 'Site Builder one-time PIN state (hashed)');

  try {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const result = await resend.emails.send({
      from: EMAIL_FROM,
      to: adminUser.email,
      subject: 'Your Site Builder PIN',
      html: `<div style="font-family: Georgia, serif; max-width: 480px; margin: 0 auto;">
        <h2 style="color:#c9a84c; letter-spacing:2px;">Miss Club Model SA</h2>
        <p>Your Site Builder PIN is:</p>
        <p style="font-size:32px; letter-spacing:8px; font-weight:bold;">${code}</p>
        <p>It expires in 10 minutes. If you did not ask for it, ignore this email and do not share the PIN.</p>
      </div>`
    });
    if (result && result.error) throw new Error(result.error.message || 'send failed');
  } catch (err) {
    console.error('Builder PIN email failed:', err.message);
    return { status: 502, body: { error: 'The PIN email could not be sent. Try again shortly.' } };
  }
  return { status: 200, body: { status: 'success', sentTo: maskEmail(adminUser.email), expiresInSeconds: OTP_TTL_MS / 1000 } };
}

// Step 2: check the PIN, hand back a builder token.
async function verifyOtp(adminUser, code, now = Date.now()) {
  const key = 'builder_otp_' + adminUser.id;
  const state = await readSetting(key);
  const clean = String(code || '').trim();
  if (!state || !state.hash || !state.exp || state.exp < now) {
    return { status: 400, body: { error: 'That PIN has expired. Request a new one.' } };
  }
  if ((state.tries || 0) >= OTP_MAX_TRIES) {
    return { status: 429, body: { error: 'Too many wrong tries. Request a new PIN.' } };
  }
  if (!/^\d{6}$/.test(clean) || !safeEqual(state.hash, hmac('otp:' + adminUser.id + ':' + clean))) {
    await writeSetting(key, { ...state, tries: (state.tries || 0) + 1 }, 'Site Builder one-time PIN state (hashed)');
    return { status: 401, body: { error: 'Incorrect PIN.' } };
  }
  // One use only: burn the PIN, keep the send log for rate limiting.
  await writeSetting(key, { sends: state.sends || [], tries: 0 }, 'Site Builder one-time PIN state (hashed)');
  return { status: 200, body: { status: 'success', token: signBuilderToken(adminUser.id, now), expiresInSeconds: TOKEN_TTL_MS / 1000 } };
}

async function loadHistory() {
  const h = await readSetting(HISTORY_KEY);
  return Array.isArray(h && h.versions) ? h.versions : [];
}

async function saveHistory(versions) {
  await writeSetting(HISTORY_KEY, { versions: versions.slice(-HISTORY_MAX) }, 'Published Site Builder designs, newest last');
}

// Record a published design. Seeds the history with the design that was live
// before the first tracked publish, so even the first publish can be undone.
async function recordPublish(adminUser, newValue, previousLive, now = Date.now()) {
  let versions = await loadHistory();
  if (!versions.length && previousLive) {
    versions.push({ id: 'v' + (now - 1), ts: new Date(now - 1).toISOString(), by: 'system', note: 'Design live before the first tracked publish', value: previousLive });
  }
  versions.push({ id: 'v' + now, ts: new Date(now).toISOString(), by: adminUser.email, note: 'Published', value: newValue });
  await saveHistory(versions);
}

function summarize(versions) {
  return versions.map(v => ({ id: v.id, ts: v.ts, by: v.by, note: v.note })).reverse();
}

async function history() {
  return { status: 200, body: { status: 'success', versions: summarize(await loadHistory()) } };
}

// Undo: drop the newest published state and make the one before it live.
async function undo(adminUser) {
  const versions = await loadHistory();
  if (versions.length < 2) {
    return { status: 409, body: { error: 'Nothing to undo: there is no earlier published design.' } };
  }
  versions.pop();
  const target = versions[versions.length - 1];
  await writeSetting('design_tokens', target.value, 'Visual design tokens edited via the Site Builder');
  await saveHistory(versions);
  return { status: 200, body: { status: 'success', restored: { id: target.id, ts: target.ts }, value: target.value, versions: summarize(versions) } };
}

// Restore any earlier version as a new published state (history only grows).
async function restore(adminUser, versionId, now = Date.now()) {
  const versions = await loadHistory();
  const target = versions.find(v => v.id === versionId);
  if (!target) return { status: 404, body: { error: 'That version no longer exists.' } };
  await writeSetting('design_tokens', target.value, 'Visual design tokens edited via the Site Builder');
  versions.push({ id: 'v' + now, ts: new Date(now).toISOString(), by: adminUser.email, note: 'Restored from ' + target.ts, value: target.value });
  await saveHistory(versions);
  return { status: 200, body: { status: 'success', value: target.value, versions: summarize(versions) } };
}

module.exports = {
  hasBuilderAccess, requestOtp, verifyOtp, recordPublish, history, undo, restore,
  signBuilderToken, verifyBuilderToken, readSetting
};
