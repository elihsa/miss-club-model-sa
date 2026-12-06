// const { createClient } = require('@supabase/supabase-js');  // Reserved for future use
const { setCors } = require('../lib/cors');
const { EMAIL_FROM } = require('../lib/emailFrom');
const { sendAutoReply } = require('../lib/autoReply');
const { Resend } = require('resend');

module.exports = async function handler(req, res) {
  setCors(req, res);

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email } = req.body;

  if (!email || !email.includes('@')) {
    return res.status(400).json({ status: 'error', message: 'Valid email required' });
  }

  try {
    // Store in Supabase newsletter_subscriptions table
    const SUPABASE_URL = 'https://ekvwgxnryasrvltyukvj.supabase.co';
    const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || 'sb_secret_REDACTED';

    const response = await fetch(`${SUPABASE_URL}/rest/v1/newsletter_subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SUPABASE_SERVICE_KEY}`,
        'apikey': SUPABASE_SERVICE_KEY,
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({
        email: email.toLowerCase().trim(),
        source: 'homepage_footer',
        subscribed_at: new Date().toISOString(),
        status: 'active'
      })
    });

    if (!response.ok) {
      const error = await response.text();
      // Check if duplicate email
      if (error.includes('duplicate') || error.includes('unique')) {
        return res.status(200).json({ status: 'success', message: 'Already subscribed' });
      }
      throw new Error(`Supabase error: ${error}`);
    }

    // Send welcome email via Resend if configured (CMS keys emailConfirmSubscribeSubject / emailConfirmSubscribeBody)
    const resendClient = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
    if (resendClient) {
      await sendAutoReply((msg) => resendClient.emails.send(msg), {
        to: email.toLowerCase().trim(),
        keyBase: 'emailConfirmSubscribe',
        vars: {},
        fallbackSubject: 'Welcome to Miss Club Model SA',
        fallbackBody: 'Thank you for subscribing to the Miss Club Model SA newsletter.\n\nYou will now receive updates about upcoming events, candidate spotlights, venue partnerships and exclusive behind-the-scenes content.'
      });
    }

    return res.status(200).json({ status: 'success', message: 'Subscribed successfully' });
  } catch (err) {
    console.error('Newsletter subscribe error:', err);
    return res.status(500).json({ status: 'error', message: 'Subscription failed. Please try again.' });
  }
};
