const { createClient } = require('@supabase/supabase-js');
const { Resend } = require('resend');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;
const resendApiKey = process.env.RESEND_API_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_KEY environment variables');
}

const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});

let resendClient = null;
if (resendApiKey) {
  try {
    resendClient = new Resend(resendApiKey);
  } catch (e) {
    console.error('Resend init error:', e.message);
  }
}

// Get email settings from database
async function getEmailSettings() {
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'email_settings')
      .single();

    if (error || !data) {
      return {
        candidate_application_email: process.env.CANDIDATE_EMAIL || 'elihsa@gmail.com',
        venue_partner_email: process.env.VENUE_EMAIL || 'elihsa@gmail.com',
        event_registration_email: process.env.EVENT_EMAIL || 'elihsa@gmail.com',
        send_all_to_same: false,
        global_email: process.env.GLOBAL_EMAIL || 'elihsa@gmail.com'
      };
    }
    return data.value;
  } catch (err) {
    console.error('Error fetching email settings:', err);
    return {
      candidate_application_email: 'elihsa@gmail.com',
      venue_partner_email: 'elihsa@gmail.com',
      event_registration_email: 'elihsa@gmail.com',
      send_all_to_same: false,
      global_email: 'elihsa@gmail.com'
    };
  }
}

const { setCors } = require('../lib/cors');
const { EMAIL_FROM } = require('../lib/emailFrom');

function handler(req, res) {
  setCors(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'POST') {
    return submitOrganizer(req, res);
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

async function sendOrganizerNotification(emailData, settings) {
  if (!resendClient) return;

  // Determine recipient
  const recipient = settings.send_all_to_same
    ? settings.global_email
    : settings.venue_partner_email;

  const subject = `Miss Club Model SA: New Venue Application - ${emailData.venue_name}`;
  const html = `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #c9a84c;">🏛️ New Venue Application Received</h2>
      <p><strong>Name:</strong> ${emailData.full_name}</p>
      <p><strong>Email:</strong> ${emailData.email}</p>
      <p><strong>Phone:</strong> ${emailData.phone || 'N/A'}</p>
      <p><strong>Venue:</strong> ${emailData.venue_name}</p>
      <p><strong>Location:</strong> ${emailData.venue_location}</p>
      ${emailData.manager_name ? `<p><strong>Venue Manager:</strong> ${emailData.manager_name}${emailData.manager_phone ? ' · ' + emailData.manager_phone : ''}${emailData.manager_email ? ' · ' + emailData.manager_email : ''}</p>` : ''}
      ${(emailData.instagram || emailData.facebook || emailData.tiktok) ? `<p><strong>Socials:</strong> ${[emailData.instagram, emailData.facebook, emailData.tiktok].filter(Boolean).join(' · ')}</p>` : ''}
      ${emailData.floor_plan_url ? `<p><strong>Floor Plan:</strong> <a href="${emailData.floor_plan_url}">${emailData.floor_plan_name || 'View'}</a></p>` : ''}
      ${emailData.media_url ? `<p><strong>Photos/Video:</strong> <a href="${emailData.media_url}">${emailData.media_name || 'View'}</a></p>` : ''}
      <p><strong>Submitted:</strong> ${new Date(emailData.created_at).toLocaleString()}</p>
      <hr style="border-color: #c9a84c;">
      <p><a href="https://missclubmodel.vercel.app/admin" style="background: #c9a84c; color: #0a0a0a; padding: 10px 20px; text-decoration: none; border-radius: 4px; display: inline-block;">View in Admin Dashboard</a></p>
    </div>
  `;

  try {
    const sendResult = await resendClient.emails.send({
      from: EMAIL_FROM,
      to: recipient,
      subject,
      html,
    });
    if (sendResult && sendResult.error) { throw new Error('Resend API error: ' + (sendResult.error.message || JSON.stringify(sendResult.error))); }
    console.log('Organizer notification sent to:', recipient);
  } catch (error) {
    console.error('Failed to send organizer notification:', error.message);
  }
}

async function sendOrganizerConfirmation(emailData) {
  if (!resendClient) return;

  const settings = await getEmailSettings();
  const signature = settings.venue_signature || '';

  const subject = '🏛️ Venue Application Received - Miss Club Model SA';
  const html = `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #c9a84c;">🎭 Application Confirmed!</h2>
      <p><strong>Dear ${emailData.full_name},</strong></p>
      <p>Thank you for applying as a <strong>Miss Club Model SA Venue Partner</strong>!</p>
      <p>We've received your application for <strong>${emailData.venue_name}</strong>.</p>
      <p>Our team will review your submission and contact you within 3-5 business days.</p>
      <hr style="border-color: #c9a84c;">
      ${signature ? `<div style="margin-top:20px; padding-top:20px; border-top:1px solid #c9a84c;">${signature.replace(/\n/g, '<br>')}</div>` : ''}
      <p><a href="https://missclubmodel.vercel.app" style="background: #c9a84c; color: #0a0a0a; padding: 10px 20px; text-decoration: none; border-radius: 4px; display: inline-block;">Visit Miss Club Model SA</a></p>
    </div>
  `;

  try {
    const sendResult = await resendClient.emails.send({
      from: EMAIL_FROM,
      to: emailData.email,
      subject,
      html,
    });
    if (sendResult && sendResult.error) { throw new Error('Resend API error: ' + (sendResult.error.message || JSON.stringify(sendResult.error))); }
    console.log('Organizer confirmation email sent to:', emailData.email);
  } catch (error) {
    console.error('Failed to send organizer confirmation email:', error.message);
  }
}

async function submitOrganizer(req, res) {
  try {
    const body = req.body;

    // Validate required fields
    if (!body.full_name) {
      return res.status(400).json({ error: 'Full name is required' });
    }
    if (!body.email) {
      return res.status(400).json({ error: 'Email is required' });
    }
    if (!body.venue_name) {
      return res.status(400).json({ error: 'Venue name is required' });
    }
    if (!body.venue_location) {
      return res.status(400).json({ error: 'Venue location is required' });
    }
    if (!body.terms_accepted) {
      return res.status(400).json({ error: 'Please accept the terms and conditions' });
    }

    const { data, error } = await supabase
      .from('event_organizers')
      .insert([{
        full_name: body.full_name,
        email: body.email,
        phone: body.phone,
        venue_name: body.venue_name,
        venue_location: body.venue_location,
        venue_address: body.venue_address,
        website_url: body.website_url,
        venue_description: body.venue_description,
        capacity: body.capacity === '' || body.capacity === undefined ? null : body.capacity,
        equipment: body.equipment,
        availability: body.availability,
        instagram: body.instagram,
        facebook: body.facebook,
        tiktok: body.tiktok,
        manager_name: body.manager_name,
        manager_phone: body.manager_phone,
        manager_email: body.manager_email,
        floor_plan_url: body.floor_plan_url,
        floor_plan_name: body.floor_plan_name,
        media_url: body.media_url,
        media_name: body.media_name,
        media_type: body.media_type,
        terms_accepted: body.terms_accepted === 'on' || body.terms_accepted === true,
        status: 'pending',
        created_at: new Date().toISOString()
      }])
      .select()
      .single();

    if (error) throw error;

    // Get email settings
    const settings = await getEmailSettings();

    // Send notification email to admin (async)
    const emailPromise1 = sendOrganizerNotification({
      full_name: body.full_name,
      email: body.email,
      phone: body.phone,
      venue_name: body.venue_name,
      venue_location: body.venue_location,
      manager_name: body.manager_name,
      manager_phone: body.manager_phone,
      manager_email: body.manager_email,
      instagram: body.instagram,
      facebook: body.facebook,
      tiktok: body.tiktok,
      floor_plan_url: body.floor_plan_url,
      floor_plan_name: body.floor_plan_name,
      media_url: body.media_url,
      media_name: body.media_name,
      created_at: new Date().toISOString()
    }, settings).catch(err => console.error('Email send error:', err));

    // Send user confirmation (async)
    const emailPromise2 = sendOrganizerConfirmation({
      full_name: body.full_name,
      email: body.email,
      venue_name: body.venue_name
    }).catch(err => console.error('User email error:', err));

    await Promise.all([emailPromise1, emailPromise2]);

    return res.status(201).json({
      status: 'success',
      message: 'Thank you for your interest! Our team will review your venue application and get back to you within 3-5 business days.',
      data: data
    });
  } catch (error) {
    console.error('Submit organizer error:', error);
    return res.status(500).json({ error: error.message });
  }
}

module.exports = handler;
