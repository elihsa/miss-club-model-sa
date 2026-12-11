// One phone rule for every public form, used on the client and the server.
// A South African number is 10 digits (leading 0) or +27 and 9 digits;
// international numbers run 9-15 digits. Anything else is refused rather
// than stored, so a junk value can never reach the database or an email.
function phoneDigits(value) {
  return String(value == null ? '' : value).replace(/[^0-9]/g, '');
}

function isValidPhone(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return false;
  if (!/^[+0-9()\s.-]+$/.test(raw)) return false;
  const digits = phoneDigits(raw);
  if (digits.length < 9 || digits.length > 15) return false;
  // Reject obviously fake runs such as 000000000 or 111111111.
  if (/^(\d)\1+$/.test(digits)) return false;
  return true;
}

// Optional phone: empty is allowed, anything present must be valid.
function isValidOptionalPhone(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return true;
  return isValidPhone(raw);
}

module.exports = { isValidPhone, isValidOptionalPhone, phoneDigits };
