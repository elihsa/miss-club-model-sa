/* Column tools: sort by header click, show/hide columns, drag to reorder. Vanilla, no deps. */
(function (global) {
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function cellKey(txt) {
    const t = (txt || '').trim();
    if (!t) return { k: 3, v: '' };
    let m = t.replace(/[R$€£,%\s]/g, '');
    if (/^-?\d+(\.\d+)?$/.test(m)) return { k: 0, v: parseFloat(m) };
    m = t.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s-,]+(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (m && MONTHS[m[2].slice(0, 3).toLowerCase()]) {
      const mth = MONTHS[m[2].slice(0, 3).toLowerCase()];
      return { k: 0, v: Date.UTC(+m[3], mth - 1, +m[1], +(m[4] || 0), +(m[5] || 0)) };
    }
    m = t.match(/^(\d{1,2}):(\d{2})$/);
    if (m) return { k: 0, v: (+m[1]) * 60 + (+m[2]) };
    m = t.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+)$/); // "12 / 27" scores
    if (m) return { k: 0, v: parseFloat(m[1]) / parseFloat(m[2]) };
    m = t.match(/^[R$€£]?\s*(\d+(?:\.\d+)?)/); // leading number: "R450 (12 ads)"
    if (m) return { k: 0, v: parseFloat(m[1]) };
    return { k: 1, v: t.toLowerCase() };
  }
  function cmp(a, b) {
    if (a.k !== b.k) return a.k - b.k;
    if (a.k === 0) return a.v - b.v;
    return a.v < b.v ? -1 : a.v > b.v ? 1 : 0;
  }
  function colCount(table) {
    const ths = headCells(table);
    return ths.length;
  }
  function headCells(table) {
    const thead = table.querySelector('thead');
    if (thead) return Array.from(thead.querySelectorAll('th'));
    const first = table.querySelector('tr');
    return first ? Array.from(first.querySelectorAll('th')) : [];
  }
  function bodyRows(table) {
    return Array.from(table.querySelectorAll('tbody tr')).filter((r) => !r.querySelector('td[colspan]'));
  }
  function sig(table) {
    return headCells(table).map((h) => h.textContent.trim().toLowerCase()).join('|');
  }
  function loadState(storeKey) {
    try { return JSON.parse(localStorage.getItem(storeKey) || 'null') || {}; } catch (e) { return {}; }
  }
  function saveState(storeKey, st) {
    try { localStorage.setItem(storeKey, JSON.stringify(st)); } catch (e) {}
  }
  function applyOrder(table, order) {
    const hr = table.querySelector('thead tr') || table.querySelector('tr');
    const hcells = Array.from(hr.children);
    order.forEach((idx) => hr.appendChild(hcells[idx]));
    bodyRows(table).forEach((r) => {
      const cells = Array.from(r.children);
      order.forEach((idx) => r.appendChild(cells[idx]));
    });
  }
  function applyHidden(table, hidden) {
    const hs = headCells(table);
    hs.forEach((h, i) => { h.style.display = hidden.includes(i) ? 'none' : ''; });
    bodyRows(table).forEach((r) => {
      Array.from(r.children).forEach((c, i) => { c.style.display = hidden.includes(i) ? 'none' : ''; });
    });
  }
  function applySort(table, sort) {
    if (!sort || sort.col == null || !sort.dir) return;
    const rows = bodyRows(table);
    const idx = sort.col;
    rows.sort((ra, rb) => {
      const ka = cellKey(ra.children[idx] ? ra.children[idx].textContent : '');
      const kb = cellKey(rb.children[idx] ? rb.children[idx].textContent : '');
      return sort.dir === 'desc' ? cmp(kb, ka) : cmp(ka, kb);
    });
    const tbody = table.querySelector('tbody');
    rows.forEach((r) => tbody.appendChild(r));
    markSort(table, idx, sort.dir);
  }
  function markSort(table, idx, dir) {
    headCells(table).forEach((h, i) => {
      h.dataset.ctSort = i === idx ? dir : '';
      const arrow = h.querySelector('.ct-arrow');
      if (arrow) arrow.textContent = i === idx ? (dir === 'desc' ? ' ▼' : ' ▲') : '';
    });
  }
  function enhanceTable(table, appKey) {
    if (table.dataset.ctEnhanced) return;
    const heads = headCells(table);
    if (heads.length < 2 || !table.querySelector('tbody')) return;
    table.dataset.ctEnhanced = '1';
    table.classList.add('ct-table');
    const storeKey = 'coltool:' + appKey + ':' + sig(table);
    let st = loadState(storeKey);
    // header interactions
    heads.forEach((h, i) => {
      h.classList.add('ct-th');
      h.setAttribute('draggable', 'true');
      h.title = 'Click to sort. Drag to reorder.';
      if (!h.querySelector('.ct-arrow')) h.insertAdjacentHTML('beforeend', '<span class="ct-arrow"></span>');
      h.addEventListener('click', (ev) => {
        if (table.dataset.ctDragged === '1') { table.dataset.ctDragged = ''; return; }
        const cur = st.sort && st.sort.col === i ? st.sort.dir : null;
        const dir = cur === 'asc' ? 'desc' : cur === 'desc' ? null : 'asc';
        st.sort = dir ? { col: i, dir } : null;
        if (!dir) { // restore original order by re-applying saved order only
          const rows = bodyRows(table);
          rows.sort((a, b) => (+a.dataset.ctOrig) - (+b.dataset.ctOrig));
          const tbody = table.querySelector('tbody');
          rows.forEach((r) => tbody.appendChild(r));
          markSort(table, -1, null);
        } else applySort(table, st.sort);
        saveState(storeKey, st);
      });
      h.addEventListener('dragstart', (ev) => {
        ev.dataTransfer.setData('text/plain', String(i));
        ev.dataTransfer.effectAllowed = 'move';
        h.classList.add('ct-dragging');
      });
      h.addEventListener('dragend', () => h.classList.remove('ct-dragging'));
      h.addEventListener('dragover', (ev) => { ev.preventDefault(); ev.dataTransfer.dropEffect = 'move'; h.classList.add('ct-over'); });
      h.addEventListener('dragleave', () => h.classList.remove('ct-over'));
      h.addEventListener('drop', (ev) => {
        ev.preventDefault(); h.classList.remove('ct-over');
        const from = +ev.dataTransfer.getData('text/plain');
        const to = i;
        if (from === to || isNaN(from)) return;
        table.dataset.ctDragged = '1';
        moveCol(table, from, to);
        const nh = headCells(table);
        st.order = nh.map((x) => +x.dataset.ctOrig);
        if (st.sort) st.sort.col = nh.findIndex((x) => x.dataset.ctSort);
        saveState(storeKey, st);
      });
    });
    // remember original column identity
    heads.forEach((h, i) => { h.dataset.ctOrig = String(i); });
    bodyRows(table).forEach((r, ri) => {
      Array.from(r.children).forEach((c) => {});
      r.dataset.ctOrig = String(ri);
    });
    // column chooser
    const wrap = table.parentNode;
    const bar = wrap.ownerDocument.createElement('div');
    bar.className = 'ct-bar';
    bar.innerHTML = '<button type="button" class="ct-btn">▦ Columns</button>';
    const menu = wrap.ownerDocument.createElement('div');
    menu.className = 'ct-menu';
    menu.style.display = 'none';
    heads.forEach((h, i) => {
      const lab = wrap.ownerDocument.createElement('label');
      lab.className = 'ct-menu-item';
      const cb = wrap.ownerDocument.createElement('input');
      cb.type = 'checkbox'; cb.checked = true; cb.dataset.ctCol = String(i);
      cb.addEventListener('change', () => {
        const hidden = [];
        menu.querySelectorAll('input[type=checkbox]').forEach((x) => { if (!x.checked) hidden.push(+x.dataset.ctCol); });
        st.hidden = hidden;
        applyHidden(table, hidden);
        saveState(storeKey, st);
      });
      lab.appendChild(cb);
      lab.appendChild(wrap.ownerDocument.createTextNode(' ' + (h.textContent.replace(/[▲▼]/g, '').trim() || 'Column ' + (i + 1))));
      menu.appendChild(lab);
    });
    bar.appendChild(menu);
    bar.querySelector('.ct-btn').addEventListener('click', (ev) => {
      ev.stopPropagation();
      menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
    });
    wrap.ownerDocument.addEventListener('click', (ev) => { if (!bar.contains(ev.target)) menu.style.display = 'none'; });
    wrap.insertBefore(bar, table);
    // restore saved state
    if (st.order && st.order.length === heads.length && new Set(st.order).size === heads.length) {
      try { applyOrder(table, st.order.slice()); } catch (e) {}
    }
    if (st.hidden) {
      applyHidden(table, st.hidden);
      menu.querySelectorAll('input[type=checkbox]').forEach((x) => { x.checked = !st.hidden.includes(+x.dataset.ctCol); });
    }
    if (st.sort) applySort(table, st.sort);
  }
  function moveCol(table, from, to) {
    const moveIn = (row) => {
      const cells = row.children;
      const el = cells[from];
      if (!el) return;
      const ref = cells[to];
      if (from < to) row.insertBefore(el, ref ? ref.nextSibling : null);
      else row.insertBefore(el, ref);
    };
    moveIn(table.querySelector('thead tr') || table.querySelector('tr'));
    bodyRows(table).forEach(moveIn);
  }
  global.enhanceTables = function (root, appKey, selector) {
    const tables = (root || document).querySelectorAll(selector || 'table');
    tables.forEach((t) => enhanceTable(t, appKey || 'app'));
  };
})(typeof window !== 'undefined' ? window : this);
