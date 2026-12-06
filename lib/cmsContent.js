// Shared server-side reader for the public CMS sheet - the same published CSV
// that /api/cms serves to the pages. Handlers use it for CMS-editable copy in
// emails (auto-replies). Cached in memory for 5 minutes per serverless instance.
// Tests inject content with _setContent() so no network is touched.
const CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTfyDuaZ3UGKmMCNsKGYwG0oqfADQJMcNnrWkt0qYjhjTuNWL0LTGpWM-WORdoz10AW7P1_QxJNW2G_/pub?gid=1299416052&single=true&output=csv';

let cache = { at: 0, content: null };

async function getCmsContent() {
  if (cache.content && Date.now() - cache.at < 5 * 60 * 1000) return cache.content;
  try {
    const response = await fetch(CSV_URL);
    if (!response.ok) throw new Error(`Failed to fetch CMS CSV: ${response.status}`);
    const content = parseCSV(await response.text());
    cache = { at: Date.now(), content };
    return content;
  } catch (err) {
    console.error('CMS content fetch error:', err.message);
    // Fall back to the last good read, or empty (callers use their own defaults)
    return cache.content || {};
  }
}

function parseCSV(text) {
  const lines = text.trim().split('\n');
  if (lines.length < 2) return {};
  const content = {};
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const firstComma = line.indexOf(',');
    if (firstComma === -1) continue;
    const key = line.substring(0, firstComma).trim();
    let value = line.substring(firstComma + 1).trim();
    value = value.replace(/,+$/, '').trim();
    value = value.replace(/^"|"$/g, '');
    value = value.replace(/""/g, '"');
    if (key) content[key] = value;
  }
  return content;
}

// Value for a CMS key, or the fallback when the key is absent or blank.
function cmsValue(content, key, fallback) {
  const v = content && content[key];
  return (v !== undefined && v !== null && String(v).trim() !== '') ? String(v).trim() : fallback;
}

module.exports = { getCmsContent, cmsValue };
module.exports._setContent = (content) => { cache = { at: Date.now(), content }; };
