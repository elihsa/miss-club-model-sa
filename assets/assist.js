// MC-ASSIST: optional input helpers on the public forms.
// 1) "Use my current location" fills address fields (browser permission, free OpenStreetMap Nominatim lookup).
// 2) "Read text from a document photo" reads a floor plan image on the device (Tesseract.js, vendored, nothing uploaded).
// Everything stays editable. Nothing is stored by these helpers. POPIA: no applicant data goes to a third party;
// the location lookup sends only coordinates to OpenStreetMap, and only after the visitor taps the button and allows location.
(function () {
  const VD = '/vendor/tesseract';
  const css = document.createElement('style');
  css.textContent = '.mc-assist{margin:8px 0 0;display:flex;flex-wrap:wrap;gap:8px;align-items:center}.mc-assist button{background:transparent;border:1px solid var(--gold,#d4af37);color:var(--gold,#d4af37);padding:8px 14px;border-radius:6px;cursor:pointer;font:inherit;font-size:.85rem}.mc-assist button:hover{background:var(--gold,#d4af37);color:#000}.mc-assist button:disabled{opacity:.6;cursor:wait}.mc-note{font-size:.8rem;opacity:.85;flex-basis:100%}.mc-ocr-box{margin-top:10px;padding:10px;border:1px solid rgba(212,175,55,.5);border-radius:8px;font-size:.85rem}.mc-ocr-box pre{white-space:pre-wrap;max-height:160px;overflow:auto;margin:6px 0}';
  document.head.appendChild(css);

  const $ = (sel, root) => (root || document).querySelector(sel);
  function setVal(el, v) { if (!el || v == null || v === '') return; el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
  function bar(afterEl) { const d = document.createElement('div'); d.className = 'mc-assist'; afterEl.insertAdjacentElement('afterend', d); return d; }
  function note(d) { let n = $('.mc-note', d); if (!n) { n = document.createElement('span'); n.className = 'mc-note'; d.appendChild(n); } return n; }

  // ---------- location ----------
  function getPos() {
    return new Promise((res, rej) => {
      if (!navigator.geolocation) return rej(new Error('Location is not available in this browser. Please type the address.'));
      navigator.geolocation.getCurrentPosition(res, (e) => rej(new Error(e.code === 1 ? 'Location permission was declined. Please type the address.' : 'Could not get your location. Please type the address.')), { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    });
  }
  async function reverse(lat, lon) {
    const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=' + lat + '&lon=' + lon, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('The address lookup is unavailable. Please type the address.');
    const j = await r.json();
    const a = j.address || {};
    const street = [a.house_number, a.road].filter(Boolean).join(' ') || a.neighbourhood || a.suburb || '';
    const city = a.city || a.town || a.village || a.suburb || a.municipality || '';
    return { street, suburb: a.suburb || '', city, province: a.state || '', display: j.display_name || '' };
  }
  function addLocationButton(anchor, apply, label) {
    const d = bar(anchor);
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label || '📍 Use my current location';
    d.appendChild(b);
    b.addEventListener('click', async () => {
      const n = note(d); b.disabled = true; n.textContent = 'Finding your location…';
      try {
        const p = await getPos(); const a = await reverse(p.coords.latitude, p.coords.longitude);
        apply(a); n.textContent = 'Filled from your current location. Please check it and correct anything that is wrong.';
      } catch (e) { n.textContent = e.message; }
      b.disabled = false;
    });
  }
  function pickProvince(sel, name) {
    if (!sel || !name) return;
    const n = name.toLowerCase().replace(/[^a-z]/g, '');
    for (const o of sel.options) if (o.value !== '' || o.text) { if (o.text.toLowerCase().replace(/[^a-z]/g, '') === n) { sel.value = o.value || o.text; sel.dispatchEvent(new Event('change', { bubbles: true })); return; } }
  }

  // ---------- OCR ----------
  let tl = null;
  function loadTess() {
    if (window.Tesseract) return Promise.resolve();
    if (!tl) tl = new Promise((res, rej) => { const s = document.createElement('script'); s.src = VD + '/tesseract.min.js'; s.onload = res; s.onerror = () => rej(new Error('Could not load the text reader.')); document.head.appendChild(s); });
    return tl;
  }
  async function readText(file, onP) {
    await loadTess();
    const w = await Tesseract.createWorker(['eng'], Tesseract.OEM.LSTM_ONLY, { workerPath: VD + '/worker.min.js', corePath: VD, langPath: VD, logger: (m) => { if (onP && m.status === 'recognizing text') onP(m.progress); } });
    try { const { data } = await w.recognize(file); return (data.text || '').trim(); } finally { await w.terminate(); }
  }
  function parseVenue(t) {
    const out = {};
    const cap = t.match(/(?:capacity|max(?:imum)?(?:\s+guests)?|seats?|pax)\D{0,12}(\d{2,5})/i) || t.match(/(\d{2,5})\s*(?:guests|pax|seats|people)/i);
    if (cap) out.capacity = cap[1];
    const em = t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/); if (em) out.email = em[0];
    const ph = t.match(/(?:\+27|0)[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{4}/); if (ph) out.phone = ph[0].replace(/\s+/g, ' ');
    const web = t.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, ' ').match(/\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:co\.za|com|org|net|africa)\b(?:\/\S*)?/i); if (web) out.website = web[0];
    return out;
  }
  function addOcr() {
    const inp = $('#venueFloorPlan'); if (!inp) return;
    const holder = inp.closest('.form-group'); const d = bar(holder.lastElementChild);
    d.style.display = 'none';
    const b = document.createElement('button'); b.type = 'button'; b.textContent = '🔎 Read text from a document photo'; d.appendChild(b);
    const box = document.createElement('div'); box.className = 'mc-ocr-box'; box.style.display = 'none'; d.appendChild(box);
    inp.addEventListener('change', () => { const f = inp.files[0]; d.style.display = f && f.type.startsWith('image/') ? '' : 'none'; box.style.display = 'none'; });
    b.addEventListener('click', async () => {
      const f = inp.files[0]; if (!f) return; b.disabled = true; b.textContent = 'Reading… 0%';
      try {
        const t = await readText(f, (p) => { b.textContent = 'Reading… ' + Math.round(p * 100) + '%'; });
        const v = parseVenue(t); const form = $('#venueForm');
        box.style.display = ''; box.innerHTML = '';
        const pre = document.createElement('pre'); pre.textContent = t || '(no text found)'; box.appendChild(pre);
        const found = []; if (v.capacity) found.push('capacity ' + v.capacity); if (v.phone) found.push('phone ' + v.phone); if (v.email) found.push('email ' + v.email); if (v.website) found.push('website ' + v.website);
        const p = document.createElement('p'); p.textContent = found.length ? 'Found: ' + found.join(', ') + '.' : 'No capacity or contact details were recognised.'; box.appendChild(p);
        if (found.length) { const fb = document.createElement('button'); fb.type = 'button'; fb.textContent = 'Fill empty fields from this'; fb.onclick = () => { const set = (n, val) => { const el = form.elements[n]; if (el && !el.value) setVal(el, val); }; set('capacity', v.capacity); set('manager_phone', v.phone); set('manager_email', v.email); set('website_url', v.website); fb.textContent = 'Filled. Please check the fields.'; }; box.appendChild(fb); }
        const w = document.createElement('p'); w.className = 'mc-note'; w.textContent = 'Text reading is not perfect. Always check the fields before submitting. Read on your device, nothing is uploaded for this step.'; box.appendChild(w);
      } catch (e) { box.style.display = ''; box.textContent = e.message; }
      b.disabled = false; b.textContent = '🔎 Read text from a document photo';
    });
  }

  function init() {
    const app = $('#applicationForm');
    if (app) { const a = app.elements['address']; if (a) addLocationButton(a, (r) => { setVal(app.elements['address'], r.street || r.display); setVal(app.elements['city'], r.city); pickProvince(app.elements['province'], r.province); }); }
    const ven = $('#venueForm');
    if (ven) {
      const va = ven.elements['venue_address']; if (va) addLocationButton(va, (r) => { setVal(ven.elements['venue_address'], r.display || r.street); setVal(ven.elements['venue_location'], [r.city, r.province].filter(Boolean).join(', ')); }, '📍 Use my current location (venue)');
      addOcr();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
