const { createClient } = require('@supabase/supabase-js');
const { Resend } = require('resend');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;
const resendApiKey = process.env.RESEND_API_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  throw new Error('Missing Supabase environment variables');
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
  // /api/contact is rewritten here (vercel.json) to stay under the 12 function limit.
  if (req.query && req.query.form === 'contact') return require('../lib/contactHandler')(req, res);
  // Ticket purchases share this function to stay under the 12-function limit.
  if (req.query && req.query.form === 'tickets') return require('../lib/ticketsHandler')(req, res);
  // Sponsor click-through logging shares this function too (12-function limit).
  if (req.query && req.query.form === 'sponsor-click') return require('../lib/sponsorClickHandler')(req, res);
  setCors(req, res);

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'POST') {
    return submitApplication(req, res);
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

async function sendAdminNotification(emailData, settings) {
  if (!resendClient) return;

  // Determine recipient
  const recipient = settings.send_all_to_same
    ? settings.global_email
    : settings.candidate_application_email;

  const subject = `Miss Club Model SA: New Candidate Application - ${emailData.full_name}`;
  const html = `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #c9a84c;">👑 New Candidate Application Received</h2>
      <p><strong>Name:</strong> ${emailData.full_name}</p>
      <p><strong>Email:</strong> ${emailData.email}</p>
      <p><strong>Phone:</strong> ${emailData.phone || 'N/A'}</p>
      <p><strong>Event:</strong> ${emailData.event_name || 'General Application'}</p>
      <p><strong>Platform:</strong> ${emailData.platform || 'N/A'}</p>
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
    console.log('Candidate application notification sent to:', recipient);
  } catch (error) {
    console.error('Failed to send admin notification:', error.message);
  }
}

async function sendUserConfirmationEmail(emailData) {
  if (!resendClient) return;

  const settings = await getEmailSettings();
  const signature = settings.candidate_signature || '';

  const subject = '👑 Application Received - Miss Club Model SA';
  const html = `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #c9a84c;">🎭 Application Confirmed!</h2>
      <p><strong>Dear ${emailData.full_name},</strong></p>
      <p>Thank you for applying to <strong>Miss Club Model SA</strong>!</p>
      <p>We've received your application${emailData.event_name ? ` for <strong>${emailData.event_name}</strong>` : ''}.</p>
      <p>Our team will review your submission and contact you within 5-7 business days.</p>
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
    console.log('User confirmation email sent to:', emailData.email);
  } catch (error) {
    console.error('Failed to send user confirmation email:', error.message);
  }
}

async function submitApplication(req, res) {
  try {
    const data = req.body;

    // Handle missing/invalid request body (prevents "Cannot set properties of undefined")
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid request body'
      });
    }

    // Validate required fields up front — these map to NOT NULL columns in the DB.
    // Return 4xx here so a missing field never surfaces as a 500 DB constraint error.
    const missing = [];
    if (!data.fullName && !data.full_name) missing.push('fullName');
    if (!data.platform) missing.push('platform');
    if (!data.essay) missing.push('essay');

    if (missing.length > 0) {
      return res.status(400).json({
        status: 'error',
        message: `Missing required field(s): ${missing.join(', ')}`,
        missing
      });
    }

    // Empty optional numerics arrive as ''; integer columns reject '' (22P02).
    ['height'].forEach(k => { if (data[k] === '') data[k] = null; });

    // Minimum age 18+ (Terms & Conditions and Privacy Policy state 18+;
    // QA finding 1 Dec 2026: no age check existed). dob arrives as dob (snake)
    // or dob already camel-normalised by the client.
    const dobValue = data.dob || data.dateOfBirth;
    if (dobValue) {
      const dobDate = new Date(dobValue);
      const ageMs = Date.now() - dobDate.getTime();
      const age = Math.floor(ageMs / (365.25 * 24 * 3600 * 1000));
      if (isNaN(dobDate.getTime()) || age < 18) {
        return res.status(400).json({
          status: 'error',
          message: 'Applicants must be at least 18 years old.'
        });
      }
    }

    // "All Events (General Application)" arrives as event_id 'all'; the
    // applications.event_id column is uuid, so store NULL for a general
    // application (QA 6 Dec 2026: submitting with 'all' failed 22P02).
    if (data.event_id === 'all' || data.event_id === '') data.event_id = null;

    // Add timestamp
    data.created_at = new Date().toISOString();
    // Default status for new applications
    data.status = 'undecided';

    // Convert camelCase to snake_case for database
    function toSnakeCase(obj) {
      const result = {};
      for (const [key, value] of Object.entries(obj)) {
        const snakeKey = key.replace(/([A-Z])/g, '_$1').toLowerCase();
        result[snakeKey] = value;
      }
      return result;
    }

    const dbData = toSnakeCase(data);

    // Insert into applications table
    const { data: result, error } = await supabase
      .from('applications')
      .insert([dbData])
      .select()
      .single();

    if (error) {
      console.error('Supabase insert error:', error);
      return res.status(500).json({
        status: 'error',
        message: error.message
      });
    }

    // Get email settings
    const settings = await getEmailSettings();

    // Get event name if event_id provided
    let eventName = null;
    if (data.event_id) {
      const { data: eventData } = await supabase
        .from('events')
        .select('name')
        .eq('id', data.event_id)
        .single();
      eventName = eventData?.name;
    }

    // Send admin notification (async)
    const emailPromise1 = sendAdminNotification({
      full_name: data.fullName || data.full_name,
      email: data.email,
      phone: data.phone,
      event_name: eventName,
      platform: data.platform,
      created_at: data.created_at
    }, settings).catch(err => console.error('Admin email error:', err));

    // Send user confirmation (async)
    const emailPromise2 = sendUserConfirmationEmail({
      full_name: data.fullName || data.full_name,
      email: data.email,
      event_name: eventName
    }).catch(err => console.error('User email error:', err));

    await Promise.all([emailPromise1, emailPromise2]);

    return res.status(200).json({
      status: 'success',
      message: 'Application submitted successfully',
      data: result
    });

  } catch (err) {
    console.error('Submission error:', err);

    // Classify Postgres constraint violations as client errors, not 5xx.
    // Even if frontend validation is bypassed, a bad/missing field must never
    // surface as a 500 server crash.
    const code = err && err.code;
    const message = (err && err.message) || 'Internal server error';

    if (code === '23502') {
      // not_null_violation -> missing required field
      return res.status(400).json({ status: 'error', message });
    }
    if (code === '23505') {
      // unique_violation -> duplicate submission
      return res.status(409).json({ status: 'error', message });
    }
    if (code === '23503') {
      // foreign_key_violation -> invalid reference (e.g. bad event_id)
      return res.status(400).json({ status: 'error', message });
    }
    if (code === '22P02') {
      // invalid_text_representation -> e.g. bad UUID
      return res.status(400).json({ status: 'error', message });
    }

    // Genuine server fault (network, infra, unexpected) -> 500
    return res.status(500).json({ status: 'error', message });
  }
}

module.exports = handler;

