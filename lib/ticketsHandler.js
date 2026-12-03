// Ticket purchase handler, routed from /api/submit?form=tickets so the site
// stays under the Vercel Hobby 12-function limit.
//
// Payments are SIMULATED until real payment keys are connected: a successful
// purchase stores the order with payment_provider='simulated' and marks it
// paid immediately. The public flow (tiers -> details -> review -> confirm)
// is built so a real gateway (Paystack/iKhokha) can replace the simulated
// step without changing the data model.
//
// All state changes go through Postgres RPCs (CREATE_TICKETING_HARDENING.sql)
// so capacity checks, per-seat ticket issue, check-in and cancellation are
// atomic and cannot oversell or double-use a ticket.
//
// Actions (body.action):
//   purchase (default) - buy tickets, one unique code per seat
//   lookup   - buyer self-service order lookup (reference + email)
//   cancel   - buyer self-service cancellation (refund rule in cancel_order)
//   ticket   - public ticket verification by code (no buyer PII)
const { createClient } = require('@supabase/supabase-js');
const { Resend } = require('resend');
const { setCors } = require('./cors');
const { EMAIL_FROM } = require('./emailFrom');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;

const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});

let resendClient = null;
if (process.env.RESEND_API_KEY) {
  try {
    resendClient = new Resend(process.env.RESEND_API_KEY);
  } catch (e) {
    console.error('Resend init error:', e.message);
  }
}

const SITE_URL = 'https://missclubmodel.vercel.app';

function formatRand(cents) {
  return 'R ' + (cents / 100).toFixed(2);
}

async function getEmailSettings() {
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'email_settings')
      .single();
    if (error || !data) throw error || new Error('no settings');
    return data.value;
  } catch {
    return {
      event_registration_email: process.env.EVENT_EMAIL || 'elihsa@gmail.com',
      send_all_to_same: false,
      global_email: process.env.GLOBAL_EMAIL || 'elihsa@gmail.com'
    };
  }
}

function ticketListHtml(tickets) {
  return (tickets || []).map(t =>
    `<li><strong>${t.code}</strong> - ${t.tier} ` +
    `(<a href="${SITE_URL}/ticket.html?c=${encodeURIComponent(t.code)}">view ticket</a>)</li>`
  ).join('');
}

async function sendBuyerConfirmation(order, event, tierLines, tickets) {
  if (!resendClient) return;
  const rows = tierLines.map(l =>
    `<tr><td style="padding:6px 12px;border-bottom:1px solid #333;">${l.quantity} × ${l.name}</td>` +
    `<td style="padding:6px 12px;border-bottom:1px solid #333;text-align:right;">${formatRand(l.unit_price_cents * l.quantity)}</td></tr>`
  ).join('');
  const html = `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #c9a84c;">🎟️ Your Tickets - Miss Club Model SA</h2>
      <p><strong>Dear ${order.buyer_name},</strong></p>
      <p>Thank you for your purchase! Your tickets for <strong>${event.name}</strong> are confirmed.</p>
      <p><strong>Order reference:</strong> ${order.reference}<br>
         <strong>Event:</strong> ${event.name}<br>
         <strong>Date:</strong> ${event.event_date || 'TBA'}${event.event_time ? ' at ' + event.event_time : ''}<br>
         <strong>Venue:</strong> ${event.location || 'TBA'}</p>
      <table style="width:100%; border-collapse:collapse; margin:16px 0;">${rows}
        <tr><td style="padding:10px 12px;font-weight:bold;">Total</td>
            <td style="padding:10px 12px;text-align:right;font-weight:bold;">${formatRand(order.total_cents)}</td></tr>
      </table>
      <p><strong>Your ticket codes</strong> (one per ticket - each can be used once):</p>
      <ul>${ticketListHtml(tickets)}</ul>
      <p>Show a ticket code or its QR code at the door. To view your order or
      cancel (free up to 7 days before the event), visit
      <a href="${SITE_URL}/manage.html">Manage my tickets</a> with your order
      reference and email address.</p>
      <p style="color:#888;font-size:0.85em;">Payment: simulated test purchase - no amount was charged.</p>
      <hr style="border-color: #c9a84c;">
      <p><a href="${SITE_URL}" style="background: #c9a84c; color: #0a0a0a; padding: 10px 20px; text-decoration: none; border-radius: 4px; display: inline-block;">Miss Club Model SA</a></p>
    </div>`;
  try {
    const r = await resendClient.emails.send({
      from: EMAIL_FROM,
      to: order.buyer_email,
      subject: `🎟️ Tickets confirmed: ${event.name} (${order.reference})`,
      html
    });
    if (r && r.error) throw new Error(r.error.message || JSON.stringify(r.error));
    console.log('Ticket confirmation sent to:', order.buyer_email);
  } catch (e) {
    console.error('Ticket confirmation email failed:', e.message);
  }
}

async function sendAdminNotification(order, event, tierLines, settings) {
  if (!resendClient) return;
  const recipient = settings.send_all_to_same
    ? settings.global_email
    : (settings.event_registration_email || settings.global_email || 'elihsa@gmail.com');
  const lines = tierLines.map(l => `<li>${l.quantity} × ${l.name} @ ${formatRand(l.unit_price_cents)}</li>`).join('');
  const html = `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #c9a84c;">🎟️ New Ticket Order - ${event.name}</h2>
      <p><strong>Reference:</strong> ${order.reference}</p>
      <p><strong>Buyer:</strong> ${order.buyer_name} (${order.buyer_email}${order.buyer_phone ? ', ' + order.buyer_phone : ''})</p>
      <ul>${lines}</ul>
      <p><strong>Total:</strong> ${formatRand(order.total_cents)}</p>
      <p><strong>Payment:</strong> simulated (no real charge)</p>
      <hr style="border-color: #c9a84c;">
      <p><a href="${SITE_URL}/admin" style="background: #c9a84c; color: #0a0a0a; padding: 10px 20px; text-decoration: none; border-radius: 4px; display: inline-block;">View in Admin Dashboard</a></p>
    </div>`;
  try {
    const r = await resendClient.emails.send({
      from: EMAIL_FROM,
      to: recipient,
      subject: `Miss Club Model SA: Ticket order ${order.reference} - ${event.name}`,
      html
    });
    if (r && r.error) throw new Error(r.error.message || JSON.stringify(r.error));
    console.log('Ticket order admin notification sent to:', recipient);
  } catch (e) {
    console.error('Ticket admin email failed:', e.message);
  }
}

async function sendCancellationEmails(reference, email, name, totalCents, settings) {
  if (!resendClient) return;
  const recipient = settings.send_all_to_same
    ? settings.global_email
    : (settings.event_registration_email || settings.global_email || 'elihsa@gmail.com');
  const buyerHtml = `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #c9a84c;">Order ${reference} cancelled</h2>
      <p><strong>Dear ${name},</strong></p>
      <p>Your ticket order <strong>${reference}</strong> has been cancelled and a refund of
      <strong>${formatRand(totalCents)}</strong> has been recorded. Your ticket codes are no longer valid.</p>
      <p style="color:#888;font-size:0.85em;">Payment was simulated, so no real money moves.</p>
    </div>`;
  const adminHtml = `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #c9a84c;">Ticket order ${reference} cancelled by buyer</h2>
      <p><strong>Buyer:</strong> ${name} (${email})</p>
      <p><strong>Refund:</strong> ${formatRand(totalCents)} (simulated)</p>
    </div>`;
  try {
    await resendClient.emails.send({
      from: EMAIL_FROM, to: email,
      subject: `Miss Club Model SA: order ${reference} cancelled`, html: buyerHtml
    });
    await resendClient.emails.send({
      from: EMAIL_FROM, to: recipient,
      subject: `Miss Club Model SA: ticket order ${reference} cancelled`, html: adminHtml
    });
  } catch (e) {
    console.error('Cancellation email failed:', e.message);
  }
}

function rpcError(res, message) {
  const soldOut = /sold out|only \d+/i.test(message || '');
  return res.status(soldOut ? 409 : 400).json({ status: 'error', message });
}

async function purchase(req, res, body) {
  const eventId = body.event_id;
  const buyerName = String(body.buyer_name || '').trim();
  const buyerEmail = String(body.buyer_email || '').trim();
  const buyerPhone = String(body.buyer_phone || '').trim() || null;
  const items = Array.isArray(body.items) ? body.items : [];
  const termsAccepted = body.terms_accepted === true;
  const idempotencyKey = String(body.idempotency_key || '').trim() || null;

  if (!eventId) return res.status(400).json({ status: 'error', message: 'Missing event' });
  if (!buyerName) return res.status(400).json({ status: 'error', message: 'Please enter your full name' });
  if (!buyerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
    return res.status(400).json({ status: 'error', message: 'Please enter a valid email address' });
  }
  if (!items.length) return res.status(400).json({ status: 'error', message: 'Please select at least one ticket' });
  if (!termsAccepted) return res.status(400).json({ status: 'error', message: 'Please accept the Terms & Conditions' });
  for (const item of items) {
    const qty = Math.floor(Number(item.quantity));
    if (!item.tier_id || !isFinite(qty) || qty < 1 || qty > 10) {
      return res.status(400).json({ status: 'error', message: 'Invalid ticket selection' });
    }
  }

  const { data: event } = await supabase.from('events').select('*').eq('id', eventId).single();
  if (!event) return res.status(404).json({ status: 'error', message: 'Event not found' });

  // Atomic purchase: capacity re-checked under row locks, one ticket row with
  // an unguessable code per seat, idempotent on the client key.
  const { data: result, error: rpcErr } = await supabase.rpc('purchase_tickets', {
    p_event_id: eventId,
    p_buyer_name: buyerName,
    p_buyer_email: buyerEmail,
    p_buyer_phone: buyerPhone,
    p_items: items.map(i => ({ tier_id: i.tier_id, quantity: Math.floor(Number(i.quantity)) })),
    p_idempotency_key: idempotencyKey,
    p_payment_provider: 'simulated'
  });
  if (rpcErr) throw rpcErr;
  if (!result || result.status !== 'success') {
    return rpcError(res, (result && result.message) || 'Purchase failed');
  }

  const order = {
    reference: result.reference,
    buyer_name: buyerName,
    buyer_email: buyerEmail,
    buyer_phone: buyerPhone,
    total_cents: result.total_cents,
    payment_provider: 'simulated'
  };
  const tierLines = (result.tickets || []).reduce((acc, t) => {
    const line = acc.find(l => l.name === t.tier);
    if (line) line.quantity += 1;
    else acc.push({ name: t.tier, quantity: 1, unit_price_cents: 0 });
    return acc;
  }, []);
  // Recover unit prices from the order lines stored by the RPC.
  const { data: stored } = await supabase
    .from('ticket_orders').select('items').eq('reference', result.reference).single();
  const priced = (stored && Array.isArray(stored.items) ? stored.items : tierLines).map(l => ({
    name: l.name, quantity: l.quantity, unit_price_cents: l.unit_price_cents || 0
  }));

  if (!result.duplicate) {
    const settings = await getEmailSettings();
    await Promise.all([
      sendBuyerConfirmation(order, event, priced, result.tickets).catch(e => console.error(e)),
      sendAdminNotification(order, event, priced, settings).catch(e => console.error(e))
    ]);
  }

  return res.status(200).json({
    status: 'success',
    message: 'Tickets booked',
    order: {
      reference: result.reference,
      total_cents: result.total_cents,
      payment_provider: 'simulated',
      items: priced,
      tickets: result.tickets || []
    }
  });
}

async function lookup(res, body) {
  const reference = String(body.reference || '').trim();
  const email = String(body.email || '').trim();
  if (!reference || !email) {
    return res.status(400).json({ status: 'error', message: 'Enter your order reference and email address' });
  }
  const { data: result, error } = await supabase.rpc('lookup_order', {
    p_reference: reference, p_email: email
  });
  if (error) throw error;
  if (!result || result.status !== 'success') {
    return res.status(404).json(result || { status: 'error', message: 'Order not found' });
  }
  return res.status(200).json(result);
}

async function cancel(res, body) {
  const reference = String(body.reference || '').trim();
  const email = String(body.email || '').trim();
  if (!reference || !email) {
    return res.status(400).json({ status: 'error', message: 'Enter your order reference and email address' });
  }
  const { data: result, error } = await supabase.rpc('cancel_order', {
    p_reference: reference, p_email: email
  });
  if (error) throw error;
  if (!result || result.status !== 'success') {
    return res.status(400).json(result || { status: 'error', message: 'Could not cancel this order' });
  }
  const { data: order } = await supabase
    .from('ticket_orders').select('buyer_name').eq('reference', result.reference).single();
  const settings = await getEmailSettings();
  await sendCancellationEmails(result.reference, email.toLowerCase(),
    (order && order.buyer_name) || 'there', result.total_cents, settings).catch(e => console.error(e));
  return res.status(200).json({
    status: 'success',
    message: `Order ${result.reference} cancelled. A refund of ${formatRand(result.total_cents)} has been recorded (simulated).`
  });
}

async function ticket(res, body) {
  const code = String(body.code || '').trim();
  if (!code) return res.status(400).json({ status: 'error', message: 'Missing ticket code' });
  const { data: result, error } = await supabase.rpc('get_ticket', { p_code: code });
  if (error) throw error;
  if (!result || result.status === 'error') {
    return res.status(404).json(result || { status: 'error', message: 'Ticket not found' });
  }
  return res.status(200).json(result);
}

async function handler(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = req.body || {};
    const action = String(body.action || 'purchase');
    if (action === 'purchase') return await purchase(req, res, body);
    if (action === 'lookup') return await lookup(res, body);
    if (action === 'cancel') return await cancel(res, body);
    if (action === 'ticket') return await ticket(res, body);
    return res.status(400).json({ status: 'error', message: 'Unknown action' });
  } catch (err) {
    console.error('Ticket handler error:', err);
    return res.status(500).json({ status: 'error', message: err.message || 'Internal server error' });
  }
}

module.exports = handler;
