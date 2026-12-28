/* Folquill homepage: animated background, editor demo, Smart Redact demo, prices. Nothing here sends data anywhere. */

/* ---------- animated background: drifting pages (original artwork, drawn in code) ---------- */
(() => {
  const cv = document.getElementById('bg'), ctx = cv.getContext('2d'), btn = document.getElementById('motionBtn');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let W = 0, H = 0, pages = [], running = !reduce.matches, raf = 0, mx = 0, my = 0, t = 0, last = performance.now();
  function size() {
    const dpr = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(16, Math.max(7, W / 110)));
    pages = Array.from({ length: n }, (_, i) => ({
      x: Math.random() * W, y: Math.random() * H, z: .35 + Math.random() * .65, r: (Math.random() - .5) * .5,
      vx: (Math.random() - .5) * 6, vy: -4 - Math.random() * 8, vr: (Math.random() - .5) * .02,
      lines: Array.from({ length: 7 }, () => .45 + Math.random() * .5), mark: i % 2 ? 'rx' : 'hl', ml: 1 + (i % 5), phase: Math.random() * 10,
    }));
  }
  function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function paint() {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#140f24'); g.addColorStop(1, '#241a44');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(W * .5 + mx * 40, H * .66 + my * 24, 0, W * .5, H * .66, Math.max(W, H) * .62);
    glow.addColorStop(0, 'rgba(123,57,252,.5)'); glow.addColorStop(.45, 'rgba(123,57,252,.13)'); glow.addColorStop(1, 'rgba(123,57,252,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    for (const p of pages) {
      const w = 70 + p.z * 90, h = w * 1.3, x = p.x + mx * 28 * p.z, y = p.y + my * 18 * p.z;
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.r);
      ctx.globalAlpha = .05 + p.z * .13; ctx.fillStyle = '#efe9ff'; roundRect(-w / 2, -h / 2, w, h, 6); ctx.fill();
      ctx.globalAlpha = .06 + p.z * .2;
      p.lines.forEach((len, i) => {
        const ly = -h / 2 + h * .18 + i * h * .1, lx = -w / 2 + w * .14, lw = w * .72 * len;
        if (i === p.ml) { // a mark grows and fades: a page being edited
          const k = (Math.sin(t * .6 + p.phase) + 1) / 2;
          ctx.fillStyle = p.mark === 'rx' ? '#140f24' : '#ffe866'; ctx.fillRect(lx - 2, ly - 4, lw * k + 4, 8);
        }
        ctx.fillStyle = '#2b2344'; ctx.fillRect(lx, ly - 1.5, lw, 3);
      });
      ctx.restore();
    }
  }
  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000); last = now; t += dt;
    for (const p of pages) {
      p.x += p.vx * p.z * dt; p.y += p.vy * p.z * dt; p.r += p.vr * dt * 10;
      if (p.y < -160) { p.y = H + 160; p.x = Math.random() * W; }
      if (p.x < -160) p.x = W + 160; else if (p.x > W + 160) p.x = -160;
    }
    paint();
    if (running) raf = requestAnimationFrame(frame);
  }
  function setRunning(on) {
    running = on; cancelAnimationFrame(raf);
    btn.setAttribute('aria-pressed', String(!on));
    btn.innerHTML = `<svg aria-hidden="true"><use href="#i-${on ? 'pause' : 'play'}"/></svg><span>${on ? 'Pause' : 'Play'} animation</span>`;
    if (on) { last = performance.now(); raf = requestAnimationFrame(frame); } else paint();
  }
  addEventListener('resize', () => { size(); if (!running) paint(); });
  addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; if (!running) paint(); }, { passive: true });
  btn.addEventListener('click', () => setRunning(!running));
  if (reduce.addEventListener) reduce.addEventListener('change', (e) => setRunning(!e.matches));
  /* stop drawing while the hero is off screen */
  new IntersectionObserver(([e]) => { if (!e.isIntersecting) cancelAnimationFrame(raf); else if (running) { last = performance.now(); raf = requestAnimationFrame(frame); } }).observe(cv);
  size(); setRunning(running);
})();

/* ---------- personal-detail finder (shared by both demos) ---------- */
function luhn(d) { let s = 0, alt = false; for (let i = d.length - 1; i >= 0; i--) { let n = +d[i]; if (alt) { n *= 2; if (n > 9) n -= 9; } s += n; alt = !alt; } return s % 10 === 0; }
function findPII(text, kinds) {
  const R = [];
  const add = (re, kind, ok = () => true) => { if (!kinds.includes(kind)) return; for (const m of text.matchAll(re)) if (ok(m[0])) R.push({ s: m.index, e: m.index + m[0].length, kind }); };
  add(/\b\d{5}\s?-\s?\d{7}\s?-\s?\d\b/g, 'id');
  add(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, 'email');
  add(/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,4})?\b/g, 'bank');
  add(/\b(?:\d[ -]?){12,18}\d\b/g, 'bank', (s) => luhn(s.replace(/\D/g, '')));
  add(/(?:\+\d{1,3}[\s-]?)?\(?0?\d{2,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}\b/g, 'phone', (s) => { const d = s.replace(/\D/g, ''); return d.length >= 10 && d.length <= 13; });
  R.sort((a, b) => a.s - b.s || b.e - a.e);
  const out = []; for (const r of R) { if (out.length && r.s < out[out.length - 1].e) continue; out.push(r); }
  return out;
}

/* ---------- editor demo ---------- */
(() => {
  const desk = document.getElementById('desk'), sheet = document.getElementById('sheet'), hint = document.getElementById('hint');
  const tools = [...document.querySelectorAll('.tool[data-tool]')], pad = document.getElementById('sigpad');
  const original = sheet.innerHTML;
  const HINTS = {
    edit: 'Edit text: click any text on the page and type.',
    highlight: 'Highlight: click text, or press Tab to reach it and Enter to mark it.',
    redact: 'Black out: click text, or press Tab to reach it and Enter to hide it.',
    sign: 'Sign: draw in the box below or type your name, then choose Place signature.',
    stamp: 'Stamp: click anywhere on the page. With a keyboard, Tab to the page and press Enter.',
  };
  let tool = 'edit';
  function bind() {
    sheet.querySelectorAll('[data-text]').forEach((el) => {
      const marking = tool === 'highlight' || tool === 'redact';
      el.contentEditable = tool === 'edit' ? 'true' : 'false'; el.spellcheck = false;
      if (tool === 'edit') { el.setAttribute('role', 'textbox'); el.setAttribute('aria-label', 'Editable text: ' + el.textContent.slice(0, 40)); el.tabIndex = 0; el.removeAttribute('aria-pressed'); }
      else if (marking) { el.setAttribute('role', 'button'); el.removeAttribute('aria-label'); el.tabIndex = 0; el.setAttribute('aria-pressed', String(el.classList.contains(tool === 'highlight' ? 'hl' : 'rx'))); }
      else { el.removeAttribute('role'); el.removeAttribute('aria-label'); el.removeAttribute('tabindex'); el.removeAttribute('aria-pressed'); }
    });
    if (tool === 'stamp') { sheet.tabIndex = 0; sheet.setAttribute('aria-label', 'Sample tenancy agreement. Press Enter to place a stamp'); }
    else { sheet.removeAttribute('tabindex'); sheet.setAttribute('aria-label', 'Sample tenancy agreement'); }
  }
  function setTool(name) {
    tool = name;
    tools.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === name)));
    desk.className = 'desk mode-' + name; hint.textContent = HINTS[name];
    pad.hidden = name !== 'sign'; if (name === 'sign') sizePad();
    bind();
  }
  tools.forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  function toggleMark(el) {
    const cls = tool === 'highlight' ? 'hl' : 'rx';
    const on = el.classList.toggle(cls); el.setAttribute('aria-pressed', String(on));
    hint.textContent = on ? (cls === 'hl' ? 'Highlighted.' : 'Blacked out. In the app, saving removes the text underneath.') : 'Mark removed.';
  }
  function placeStamp(x, y) {
    const s = document.createElement('div'); s.className = 'stamp'; s.textContent = 'APPROVED'; s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Approved stamp');
    s.style.left = Math.max(0, Math.min(sheet.clientWidth - 110, x - 50)) + 'px'; s.style.top = Math.max(0, y - 16) + 'px'; sheet.append(s);
    hint.textContent = 'Stamp placed. Click again to add another.';
  }
  sheet.addEventListener('click', (e) => {
    const el = e.target.closest('[data-text]');
    if ((tool === 'highlight' || tool === 'redact') && el) return toggleMark(el);
    if (tool === 'stamp') { const r = sheet.getBoundingClientRect(); placeStamp(e.clientX - r.left, e.clientY - r.top); }
  });
  sheet.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target.closest('[data-text]');
    if ((tool === 'highlight' || tool === 'redact') && el) { e.preventDefault(); toggleMark(el); }
    else if (tool === 'stamp' && e.target === sheet) { e.preventDefault(); placeStamp(sheet.clientWidth - 160, sheet.clientHeight - 100); }
    else if (tool === 'edit' && e.key === 'Enter' && el) { e.preventDefault(); el.blur(); }
  });
  /* signature pad */
  const cv = document.getElementById('sigCanvas'), c2 = cv.getContext('2d'), nameIn = document.getElementById('sigName');
  let drawing = false, drawn = false;
  function sizePad() {
    requestAnimationFrame(() => {
      const r = cv.getBoundingClientRect(); if (!r.width) return; const d = devicePixelRatio || 1;
      cv.width = r.width * d; cv.height = r.height * d; c2.setTransform(d, 0, 0, d, 0, 0);
      c2.lineWidth = 2.6; c2.lineCap = c2.lineJoin = 'round'; c2.strokeStyle = '#1b2f86'; drawn = false;
    });
  }
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', (e) => { drawing = true; cv.setPointerCapture(e.pointerId); c2.beginPath(); c2.moveTo(...pos(e)); });
  cv.addEventListener('pointermove', (e) => { if (!drawing) return; c2.lineTo(...pos(e)); c2.stroke(); drawn = true; });
  ['pointerup', 'pointercancel'].forEach((ev) => cv.addEventListener(ev, () => { drawing = false; }));
  document.getElementById('sigClear').addEventListener('click', () => { c2.clearRect(0, 0, cv.width, cv.height); drawn = false; nameIn.value = ''; hint.textContent = 'Cleared.'; });
  function placeSig() {
    const line = document.getElementById('sigLine'); line.querySelectorAll('img,.typed').forEach((n) => n.remove());
    const name = nameIn.value.trim();
    if (name) { const s = document.createElement('span'); s.className = 'typed'; s.textContent = name; line.prepend(s); }
    else if (drawn) { const img = new Image(); img.src = cv.toDataURL('image/png'); img.alt = 'Your drawn signature'; line.prepend(img); }
    else { hint.textContent = 'Draw in the box or type your name first.'; return; }
    hint.textContent = 'Signed. In the app you can save signatures and place them with one click.';
  }
  document.getElementById('sigPlace').addEventListener('click', placeSig);
  nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); placeSig(); } });
  document.getElementById('resetBtn').addEventListener('click', () => { sheet.innerHTML = original; setTool('edit'); hint.textContent = 'Back to the original page.'; });
  document.getElementById('smartBtn').addEventListener('click', () => {
    setTool('redact'); let n = 0;
    sheet.querySelectorAll('[data-text]').forEach((el) => { if (findPII(el.textContent, ['id', 'phone', 'email', 'bank']).length && !el.classList.contains('rx')) { el.classList.add('rx'); el.setAttribute('aria-pressed', 'true'); n++; } });
    hint.textContent = n ? `Smart Redact found ${n} personal detail${n > 1 ? 's' : ''} and blacked ${n > 1 ? 'them' : 'it'} out. In the app you review each one before saving.` : 'Nothing new to black out.';
  });
  setTool('edit');
})();

/* ---------- Smart Redact form ---------- */
(() => {
  const form = document.getElementById('rxForm'), out = document.getElementById('rxOut'), found = document.getElementById('rxFound'), reveal = document.getElementById('rxReveal');
  const NAMES = { id: ['ID number', 'ID numbers'], phone: ['phone number', 'phone numbers'], email: ['email', 'emails'], bank: ['bank or card number', 'bank or card numbers'] };
  function run() {
    const text = document.getElementById('rxIn').value;
    const kinds = [...form.querySelectorAll('input[name=t]:checked')].map((i) => i.value);
    const hits = findPII(text, kinds);
    out.textContent = ''; let at = 0;
    for (const h of hits) {
      out.append(text.slice(at, h.s));
      const m = document.createElement('mark'); m.textContent = text.slice(h.s, h.e); m.title = NAMES[h.kind][0]; out.append(m); at = h.e;
    }
    out.append(text.slice(at));
    const counts = {}; hits.forEach((h) => { counts[h.kind] = (counts[h.kind] || 0) + 1; });
    found.textContent = hits.length ? 'Found ' + Object.entries(counts).map(([k, n]) => `${n} ${NAMES[k][n > 1 ? 1 : 0]}`).join(', ') + '.' : 'Nothing found. Try other text or tick more boxes.';
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
  reveal.addEventListener('click', () => { const on = out.classList.toggle('reveal'); reveal.setAttribute('aria-pressed', String(on)); reveal.textContent = on ? 'Hide again' : 'Show what was found'; });
  run();
})();

/* ---------- prices and the Buy button ---------- */
(() => {
  const P = { usd: { free: '$0', pro: '$9', note: 'one-time launch price, later $15' }, pkr: { free: 'Rs 0', pro: 'Rs 1,499', note: 'one-time launch price in Pakistan' } };
  document.getElementById('currency').addEventListener('change', (e) => {
    const p = P[e.target.value];
    document.querySelector('[data-price=free]').textContent = p.free;
    document.querySelector('[data-price=pro]').textContent = p.pro;
    document.querySelector('[data-price-note]').textContent = p.note;
  });
  const buy = document.getElementById('buy');
  if (SITE.BUY_URL) {
    buy.href = SITE.BUY_URL; buy.removeAttribute('aria-disabled'); buy.textContent = 'Buy Pro';
    document.getElementById('buyNote').innerHTML = 'Your key arrives by email. Refund within 14 days, see the <a href="refunds.html">refund policy</a>.';
  } else buy.addEventListener('click', (e) => e.preventDefault());
})();

// the "Android coming soon" badge opens its answer in the questions
addEventListener("click",e=>{const a=e.target.closest('a[href="#android"]');if(a){const d=document.getElementById("android");if(d)d.open=true;}});if(location.hash==="#android"){const d=document.getElementById("android");if(d)d.open=true;}
