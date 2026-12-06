// Submitter auto-replies for the public forms (Eli, 6 Dec 2026): every form
// submission sends a confirmation to the email the person supplied.
// - Subject and body are CMS-editable: sheet keys <keyBase>Subject / <keyBase>Body,
//   with {placeholders} filled from vars (e.g. {name}, {event}, {venue}).
// - Reply-To is the site's contact email (CMS key contactEmail), so a reply
//   reaches the team; the From stays the verified Resend sender.
// - Admin notifications are untouched and live in the handlers.
const { EMAIL_FROM } = require('./emailFrom');
const { getCmsContent, cmsValue } = require('./cmsContent');

const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fill(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined ? String(vars[k]) : m));
}

// sendFn: (message) => Promise, e.g. (msg) => resendClient.emails.send(msg).
// Returns true when the mail left, false when skipped or failed (never throws:
// a failed auto-reply must never fail the form submission).
async function sendAutoReply(sendFn, { to, keyBase, vars, fallbackSubject, fallbackBody, signature }) {
  if (!sendFn || !to || !EMAIL_RE.test(String(to).trim())) return false;

  const cms = await getCmsContent();
  const subject = fill(cmsValue(cms, keyBase + 'Subject', fallbackSubject), vars);
  const bodyText = fill(cmsValue(cms, keyBase + 'Body', fallbackBody), vars);
  const contactEmail = cmsValue(cms, 'contactEmail', process.env.CONTACT_RECIPIENT_EMAIL || 'elihsa@gmail.com');
  const replyTo = EMAIL_RE.test(contactEmail) ? contactEmail : undefined;

  const html = `
    <div style="font-family: Georgia, serif; max-width: 600px; margin: 0 auto;">
      <h2 style="color: #c9a84c; letter-spacing: 2px;">Miss Club Model SA</h2>
      <p>${esc(bodyText).replace(/\n/g, '<br>')}</p>
      <hr style="border-color: #c9a84c;">
      ${signature ? `<div style="margin-top:20px; padding-top:20px; border-top:1px solid #c9a84c;">${esc(signature).replace(/\n/g, '<br>')}</div>` : ''}
      <p><a href="https://missclubmodel.vercel.app" style="background: #c9a84c; color: #0a0a0a; padding: 10px 20px; text-decoration: none; border-radius: 4px; display: inline-block;">Visit Miss Club Model SA</a></p>
    </div>
  `;

  try {
    const result = await sendFn({ from: EMAIL_FROM, to: String(to).trim(), reply_to: replyTo, subject, html });
    if (result && result.error) throw new Error(result.error.message || JSON.stringify(result.error));
    console.log(`Auto-reply (${keyBase}) sent to:`, to);
    return true;
  } catch (err) {
    console.error(`Auto-reply (${keyBase}) failed:`, err.message);
    return false;
  }
}

module.exports = { sendAutoReply };
