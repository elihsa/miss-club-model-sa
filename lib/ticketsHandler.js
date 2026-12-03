// Ticket purchase handler, routed from /api/submit?form=tickets so the site
// stays under the Vercel Hobby 12-function limit.
//
// Payments are SIMULATED until real payment keys are connected: a successful
// purchase stores the order with payment_provider='simulated' and marks it
// paid immediately. The public flow (tiers -> details -> review -> confirm)
// is built so a real gateway (Paystack/iKhokha) can replace the simulated
// step without changing the data model.
const { createClient } = require('@supabase/supabase-js');
const { Resend } = require('resend');
const { setCors } = require('./cors');
const { EMAIL_FROM } = require('./emailFrom');
const { soldCounts } = require('./ticketTiers');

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

const MAX_QTY_PER_TIER = 10;

function formatRand(cents) {
  return 'R ' + (cents / 100).toFixed(2);
}

function makeReference() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return 'MC-' + code;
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

async function sendBuyerConfirmation(order, event, tierLines) {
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
      <p>Show this email or your order reference at the door.</p>
      <p style="color:#888;font-size:0.85em;">Payment: simulated test purchase - no amount was charged.</p>
      <hr style="border-color: #c9a84c;">
      <p><a href="https://missclubmodel.vercel.app" style="background: #c9a84c; color: #0a0a0a; padding: 10px 20px; text-decoration: none; border-radius: 4px; display: inline-block;">Miss Club Model SA</a></p>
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
      <p><a href="https://missclubmodel.vercel.app/admin" style="background: #c9a84c; color: #0a0a0a; padding: 10px 20px; text-decoration: none; border-radius: 4px; display: inline-block;">View in Admin Dashboard</a></p>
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

async function handler(req, res) {
  setCors(req, res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const body = req.body || {};
    const eventId = body.event_id;
    const buyerName = String(body.buyer_name || '').trim();
    const buyerEmail = String(body.buyer_email || '').trim();
    const buyerPhone = String(body.buyer_phone || '').trim() || null;
    const items = Array.isArray(body.items) ? body.items : [];
    const termsAccepted = body.terms_accepted === true;

    if (!eventId) return res.status(400).json({ status: 'error', message: 'Missing event' });
    if (!buyerName) return res.status(400).json({ status: 'error', message: 'Please enter your full name' });
    if (!buyerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail)) {
      return res.status(400).json({ status: 'error', message: 'Please enter a valid email address' });
    }
    if (!items.length) return res.status(400).json({ status: 'error', message: 'Please select at least one ticket' });
    if (!termsAccepted) return res.status(400).json({ status: 'error', message: 'Please accept the Terms & Conditions' });

    // Event must exist and be launched (publicly bookable).
    const { data: event, error: evErr } = await supabase
      .from('events')
      .select('*')
      .eq('id', eventId)
      .single();
    if (evErr || !event) return res.status(404).json({ status: 'error', message: 'Event not found' });
    if (event.status !== 'launched') {
      return res.status(400).json({ status: 'error', message: 'Tickets are not on sale for this event' });
    }

    // Validate requested tiers.
    const requested = [];
    for (const item of items) {
      const qty = Math.floor(Number(item.quantity));
      if (!item.tier_id || !isFinite(qty) || qty < 1) {
        return res.status(400).json({ status: 'error', message: 'Invalid ticket selection' });
      }
      if (qty > MAX_QTY_PER_TIER) {
        return res.status(400).json({ status: 'error', message: `A maximum of ${MAX_QTY_PER_TIER} tickets per tier applies` });
      }
      requested.push({ tier_id: item.tier_id, quantity: qty });
    }

    const tierIds = requested.map(r => r.tier_id);
    const { data: tiers, error: tierErr } = await supabase
      .from('ticket_tiers')
      .select('*')
      .in('id', tierIds)
      .eq('event_id', eventId)
      .eq('is_active', true);
    if (tierErr) throw tierErr;
    if (!tiers || tiers.length !== new Set(tierIds).size) {
      return res.status(400).json({ status: 'error', message: 'One or more selected tickets are no longer available' });
    }

    // Capacity check against already-paid orders.
    const sold = await soldCounts(supabase, tierIds);
    for (const req2 of requested) {
      const tier = tiers.find(t => t.id === req2.tier_id);
      if (tier.capacity !== null && (sold[tier.id] || 0) + req2.quantity > tier.capacity) {
        const left = Math.max(0, tier.capacity - (sold[tier.id] || 0));
        return res.status(409).json({
          status: 'error',
          message: left === 0
            ? `"${tier.name}" is sold out`
            : `Only ${left} "${tier.name}" ticket${left === 1 ? '' : 's'} left`
        });
      }
    }

    const tierLines = requested.map(r => {
      const tier = tiers.find(t => t.id === r.tier_id);
      return { tier_id: tier.id, name: tier.name, quantity: r.quantity, unit_price_cents: tier.price_cents };
    });
    const totalCents = tierLines.reduce((sum, l) => sum + l.unit_price_cents * l.quantity, 0);

    // Create the order (unique reference with one retry on collision).
    let order = null;
    for (let attempt = 0; attempt < 2 && !order; attempt++) {
      const { data: inserted, error: insErr } = await supabase
        .from('ticket_orders')
        .insert([{
          reference: makeReference(),
          event_id: eventId,
          buyer_name: buyerName,
          buyer_email: buyerEmail,
          buyer_phone: buyerPhone,
          items: tierLines,
          total_cents: totalCents,
          status: 'paid',
          payment_provider: 'simulated',
          terms_accepted: true
        }])
        .select()
        .single();
      if (insErr) {
        if (insErr.code === '23505' && attempt === 0) continue; // reference collision, retry once
        throw insErr;
      }
      order = inserted;
    }

    const { error: itemsErr } = await supabase
      .from('ticket_order_items')
      .insert(tierLines.map(l => ({
        order_id: order.id,
        tier_id: l.tier_id,
        quantity: l.quantity,
        unit_price_cents: l.unit_price_cents
      })));
    if (itemsErr) {
      await supabase.from('ticket_orders').delete().eq('id', order.id);
      throw itemsErr;
    }

    // Post-insert capacity re-check: if a concurrent purchase pushed a tier
    // over capacity, roll this order back and report sold out.
    const soldAfter = await soldCounts(supabase, tierIds);
    for (const req3 of requested) {
      const tier = tiers.find(t => t.id === req3.tier_id);
      if (tier.capacity !== null && (soldAfter[tier.id] || 0) > tier.capacity) {
        await supabase.from('ticket_orders').delete().eq('id', order.id);
        return res.status(409).json({ status: 'error', message: `"${tier.name}" has just sold out` });
      }
    }

    const settings = await getEmailSettings();
    await Promise.all([
      sendBuyerConfirmation(order, event, tierLines).catch(e => console.error(e)),
      sendAdminNotification(order, event, tierLines, settings).catch(e => console.error(e))
    ]);

    return res.status(200).json({
      status: 'success',
      message: 'Tickets booked',
      order: {
        reference: order.reference,
        total_cents: order.total_cents,
        payment_provider: order.payment_provider,
        items: tierLines
      }
    });
  } catch (err) {
    console.error('Ticket purchase error:', err);
    return res.status(500).json({ status: 'error', message: err.message || 'Internal server error' });
  }
}

module.exports = handler;
