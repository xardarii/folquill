'use strict';
if (top !== self) { document.documentElement.innerHTML = ''; throw new Error('framed'); }
const CFG = window.FOLQUILL_ADMIN || {};
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (d) => d ? new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fmtT = (d) => d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const SRC = { gumroad: 'Gumroad', jazzcash: 'JazzCash', easypaisa: 'Easypaisa', bank: 'Bank transfer', gift: 'Free / gift', manual: 'Other', other: 'Other' };
const STATUS = { active: 'Active', disabled: 'Turned off', refunded: 'Refunded' };
const icon = (n) => `<svg><use href="#i-${n}"/></svg>`;
const MARK = '<svg class="mark"><use href="#i-mark"/></svg>';
function pips(used, max) {
  if (max > 8) return '';
  return '<span class="pips" aria-hidden="true">' + Array.from({ length: max }, (_, i) => `<i class="${i < used ? 'on' : ''}"></i>`).join('') + '</span>';
}
const keyHtml = (k) => esc(k).split('-').join('<i>-</i>');
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('show'), 2600); }
async function copy(t, what) { try { await navigator.clipboard.writeText(t); toast(what + ' copied'); } catch { prompt('Copy this:', t); } }
const PLACEHOLDER = `<div class="placeholder">${icon('key')}Pick a key to see its PCs, history and settings.</div>`;
$('#detail').innerHTML = PLACEHOLDER;

/* ---------- sign-in session (kept only for this browser tab) ---------- */
let S = JSON.parse(sessionStorage.getItem('fqa') || 'null');
async function auth(grant, body) {
  const r = await fetch(CFG.url + '/auth/v1/token?grant_type=' + grant, { method: 'POST', headers: { apikey: CFG.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.msg || 'Sign-in failed');
  S = { at: j.access_token, rt: j.refresh_token, exp: Date.now() + (j.expires_in - 60) * 1000, email: j.user?.email || '' };
  sessionStorage.setItem('fqa', JSON.stringify(S));
}
function setSession(s, email) {
  S = { at: s.access_token, rt: s.refresh_token, exp: Date.now() + (s.expires_in - 60) * 1000, email };
  sessionStorage.setItem('fqa', JSON.stringify(S));
}
async function aa(action, body) {
  const r = await fetch(CFG.url + '/functions/v1/admin-auth', { method: 'POST', headers: { apikey: CFG.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }) });
  const j = await r.json().catch(() => ({ ok: false, message: 'The server sent an unreadable reply.' }));
  if (!j.ok) { const e = new Error(j.message || 'Sign-in failed'); e.code = j.error; throw e; }
  return j;
}
async function gt(method, path, token, body) {
  const r = await fetch(CFG.url + '/auth/v1' + path, { method, headers: { apikey: CFG.anonKey, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.msg || j.message || j.error_description || 'Could not set up 2-step login');
  return j;
}
async function api(action, data = {}) {
  if (S && Date.now() > S.exp) { try { await auth('refresh_token', { refresh_token: S.rt }); } catch { return signOut('Please sign in again.'); } }
  const r = await fetch(CFG.url + '/functions/v1/admin', { method: 'POST', headers: { apikey: CFG.anonKey, Authorization: 'Bearer ' + S.at, 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...data }) });
  const j = await r.json().catch(() => ({ ok: false, message: 'The server sent an unreadable reply.' }));
  if (r.status === 401) { signOut(j.message || 'Please sign in again.'); throw new Error(j.message || 'Please sign in again.'); }
  if (!j.ok) throw new Error(j.message || 'Something went wrong');
  return j;
}
let T = null; // signed in with the password only, waiting for the 6-digit code
function showStep(id) { ['#loginForm', '#codeForm', '#setupForm'].forEach((f) => $(f).classList.toggle('hidden', f !== id)); const i = $(id).querySelector('input'); if (i) i.focus(); }
function signOut(msg) {
  S = null; T = null; sessionStorage.removeItem('fqa');
  $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); showStep('#loginForm');
  $('#loginErr').textContent = msg || '';
}
async function busy(form, fn) {
  const b = form.querySelector('.btn.primary'), t = b.textContent;
  b.disabled = true; b.textContent = 'Checking…';
  try { await fn(); } finally { b.disabled = false; b.textContent = t; }
}
document.querySelectorAll('[data-back]').forEach((b) => b.onclick = () => signOut());
$('#loginForm').onsubmit = (e) => {
  e.preventDefault(); $('#loginErr').textContent = '';
  if (!CFG.url || !CFG.anonKey) { $('#loginErr').textContent = 'config.js is missing the server address.'; return; }
  busy($('#loginForm'), async () => {
    try {
      const email = $('#em').value.trim();
      const j = await aa('login', { email, password: $('#pw').value });
      $('#pw').value = '';
      T = { ...j.session, email, factor: j.factor };
      if (j.factor) { $('#code').value = ''; $('#codeErr').textContent = ''; showStep('#codeForm'); return; }
      for (const id of j.unverified || []) { try { await gt('DELETE', '/factors/' + id, T.access_token); } catch {} }
      const f = await gt('POST', '/factors', T.access_token, { factor_type: 'totp', friendly_name: 'Folquill admin ' + new Date().toISOString().slice(0, 16) });
      T.factor = f.id;
      $('#qrImg').src = qrSrc(f.totp.qr_code || '');
      $('#secretTxt').textContent = f.totp.secret;
      $('#setupCode').value = ''; $('#setupErr').textContent = ''; showStep('#setupForm');
    } catch (err) { $('#loginErr').textContent = err.message; }
  });
};
// Supabase returns the QR as raw SVG markup (older versions: a "data:image/svg+xml;utf-8," URI).
function qrSrc(qr) {
  let svg = String(qr || '').trim();
  if (svg.startsWith('data:')) {
    const i = svg.indexOf(',');
    const head = svg.slice(0, i), body = svg.slice(i + 1);
    if (/;base64/i.test(head)) return svg;
    try { svg = decodeURIComponent(body); } catch { svg = body; }
  }
  const at = svg.search(/<svg[\s>]/);
  if (at < 0) return '';
  svg = svg.slice(at);
  if (!/\sxmlns=/.test(svg.slice(0, svg.indexOf('>')))) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
async function finishCode(form, input, errEl, setup) {
  errEl.textContent = '';
  await busy(form, async () => {
    try {
      const j = await aa('mfa_verify', { access_token: T.access_token, factor_id: T.factor, code: input.value, setup });
      setSession(j.session, T.email); T = null; input.value = ''; await start();
    } catch (err) {
      input.value = ''; input.focus();
      if (err.code === 'expired') return signOut(err.message);
      errEl.textContent = err.message;
    }
  });
}
$('#codeForm').onsubmit = (e) => { e.preventDefault(); finishCode($('#codeForm'), $('#code'), $('#codeErr'), false); };
$('#setupForm').onsubmit = (e) => { e.preventDefault(); finishCode($('#setupForm'), $('#setupCode'), $('#setupErr'), true); };

// sign out after 30 minutes without using the page
let lastUse = Date.now();
['pointerdown', 'keydown'].forEach((t) => addEventListener(t, () => { lastUse = Date.now(); }, { passive: true }));
setInterval(() => { if (S && Date.now() - lastUse > 30 * 60_000) signOut('Signed out after 30 minutes without activity.'); }, 30_000);
$('#outBtn').onclick = () => signOut();

/* ---------- dashboard ---------- */
const L = { page: 0, total: 0, rows: [], sel: null };
let SETUP = { mail: false, gumroad: false };
let CUR = 'keys';
async function start() {
  try { await api('stats'); } catch (err) { return signOut(err.message); }
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden'); $('#who').textContent = S.email;
  showView('keys'); loadStats(); loadList(); loadSecurity(true);
  api('setup').then((j) => { SETUP = j; }).catch(() => {});
}
// keep the key list current: new Gumroad buyers appear when they activate, without a reload
function liveRefresh() {
  if (!S || document.hidden || $('#app').classList.contains('hidden')) return;
  loadStats().catch(() => {}); loadList();
  loadSecurity(true, CUR === 'sec'); // on the Security tab, new items count as seen
}
document.addEventListener('visibilitychange', liveRefresh);
setInterval(liveRefresh, 60_000);
const figs = (items) => items.map(([v, t, cls], i) => `<div class="fig ${i === 0 ? 'lead' : ''} ${cls || ''}"><b>${v ?? 0}</b><span>${t}</span></div>`).join('');

/* ---------- security log ---------- */
function showView(v) {
  CUR = v;
  for (const [name, view, tab] of [['keys', '#keysView', '#keysTab'], ['mail', '#mailView', '#mailTab'], ['gum', '#gumView', '#gumTab'], ['sec', '#secView', '#secTab']]) {
    $(view).classList.toggle('hidden', v !== name);
    if (v === name) $(tab).setAttribute('aria-current', 'page'); else $(tab).removeAttribute('aria-current');
  }
}
$('#keysTab').onclick = () => showView('keys');
$('#mailTab').onclick = () => openMail();
$('#gumTab').onclick = () => { showView('gum'); loadGumroad(); };
$('#gumReload').onclick = () => loadGumroad();
$('#secTab').onclick = () => { showView('sec'); loadSecurity(false, true); };
$('#secReload').onclick = () => loadSecurity();
$('#outAll').onclick = async () => {
  if (!confirm('Sign out the admin account everywhere, including this browser? Use this if you think someone else got in.')) return;
  try { await api('signout_all'); } catch {}
  signOut('Signed out on all devices.');
};
const BAD = ['login_fail', 'mfa_fail', 'login_blocked', 'mfa_blocked', 'api_denied'];
const MID = ['login_password_ok', 'signout_all'];
const SIGNIN = ['mfa_ok', 'mfa_enrolled', 'login_password_ok', 'new_session'];
function secText(e) {
  const x = e.detail || {};
  switch (e.kind) {
    case 'login_fail': return x.reason === 'not_admin' ? 'Sign-in refused: not an authorised email' : 'Wrong password';
    case 'login_password_ok': return 'Password correct, asked for the 6-digit code';
    case 'login_blocked': return 'Locked out after too many failed tries';
    case 'mfa_ok': return 'Signed in';
    case 'new_session': return 'New admin session started';
    case 'mfa_enrolled': return 'Set up 2-step login and signed in';
    case 'mfa_fail': return x.reason === 'wrong_code' ? 'Wrong 6-digit code' : 'Code step refused (sign-in expired or faked)';
    case 'mfa_blocked': return 'Locked out after too many wrong codes';
    case 'signout_all': return 'Signed out all devices';
    case 'act_keys_created': return 'Made ' + (x.count || 1) + ' key' + (x.count > 1 ? 's' : '') + (x.source ? ' (' + (SRC[x.source] || x.source) + ')' : '');
    case 'act_key_edited': return 'Edited key ' + (x.key || '') + (x.fields ? ': ' + x.fields.join(', ').replace(/_/g, ' ') : '');
    case 'act_key_deleted': return 'Deleted a key';
    case 'act_device_removed': return 'Removed ' + (x.device || 'a PC') + ' from a key';
    case 'act_emails_sent': return 'Emailed ' + (x.kind === 'discount' ? 'discount codes' : 'keys') + ': ' + (x.sent || 0) + ' sent' + (x.failed ? ', ' + x.failed + ' failed' : '') + (x.to ? ' to ' + x.to : '') + (x.campaign ? ' (' + x.campaign + ')' : '');
    case 'act_codes_created': return 'Made ' + (x.count || 1) + ' single-use discount code' + (x.count > 1 ? 's' : '') + (x.off ? ', ' + x.off : '');
    case 'act_code_created': case 'gum_code_created': return 'Made discount code ' + (x.code || '') + (x.off ? ', ' + x.off : '');
    case 'act_code_deleted': case 'gum_code_deleted': return 'Deleted discount code ' + (x.code || '');
    case 'api_denied': return ({ no_login: 'Request without a login refused', bad_login: 'Request with a fake or expired login refused', not_admin: 'Request from a non-authorised account refused', no_2step: 'Request that skipped the 6-digit code refused' })[x.reason] || 'Request refused';
    default: return e.kind.replace(/_/g, ' ');
  }
}
const isAct = (e) => e.kind.startsWith('act_') || e.kind.startsWith('gum_code');
function browserOf(ua) {
  if (!ua) return 'Unknown';
  if (!/Mozilla/.test(ua)) return 'Script or tool (' + ua.split(/[\s/]/)[0].slice(0, 20) + ')';
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const o = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return b + (o ? ' on ' + o : '');
}
const SEC = { events: [], seenAt: null, shownSeen: null, unread: 0, toasted: false };
function setBadge(n) { $('#secBadge').textContent = n > 99 ? '99+' : n; $('#secBadge').classList.toggle('hidden', !n); }
// viewing: true when the Security tab is opened. New items stay highlighted on screen, and the
// server remembers they were seen, so they don't come back as new on any device.
async function loadSecurity(quiet, viewing) {
  let j; try { j = await api('security'); } catch (err) { if (!quiet) toast(err.message); return; }
  const s = j.summary;
  SEC.events = j.events; SEC.unread = s.unread; SEC.seenAt = s.seen_at;
  if ((viewing && !quiet) || SEC.shownSeen === null) SEC.shownSeen = s.seen_at;
  renderSecAlert(); renderSecRows();
  $('#secStats').innerHTML = figs([[s.failed_24h, 'failed in 24 hours', s.failed_24h ? 'alarm' : ''], [s.failed_7d, 'failed in 7 days'], [s.lockouts_7d, 'lockouts in 7 days'], [s.networks_7d, 'IP addresses with failures (7 days)'], [s.signins_30d, 'your sign-ins (30 days)']]);
  if (viewing && s.unread) markSecRead(j.events[0]?.at);
  else setBadge(s.unread);
  if (quiet && !viewing && s.unread && !SEC.toasted) { SEC.toasted = true; toast(`${s.unread} new security alert${s.unread === 1 ? '' : 's'}: see Security`); }
}
async function markSecRead(at) {
  try { const r = await api('sec_seen', { at: at || new Date().toISOString() }); SEC.seenAt = r.seen_at; SEC.unread = 0; setBadge(0); renderSecAlert(); } catch (err) { toast(err.message); }
}
function renderSecAlert() {
  const a = $('#secAlert'), n = SEC.unread, fresh = SEC.events.filter((e) => BAD.includes(e.kind) && (!SEC.shownSeen || e.at > SEC.shownSeen)).length;
  a.classList.remove('hidden'); a.classList.toggle('calm', !n);
  const since = SEC.shownSeen ? ' since ' + fmtT(SEC.shownSeen) : '';
  if (n) a.innerHTML = `<span class="dot">${icon('alert')}</span><div><b>${n} new failed or refused attempt${n === 1 ? '' : 's'}${esc(since)}</b><p>The server refused them all, so nobody got in. If you see "Password correct" lines that weren't you, change your password in Supabase.</p></div><button class="btn small" id="secRead" type="button">Mark as read</button>`;
  else if (fresh) a.innerHTML = `<span class="dot">${icon('check')}</span><div><b>Marked as read</b><p>${fresh} attempt${fresh === 1 ? ' is' : 's are'} highlighted below until you leave this page. All were refused.</p></div>`;
  else a.innerHTML = `<span class="dot">${icon('check')}</span><div><b>All clear</b><p>Nothing new${esc(since)}.</p></div>`;
  const b = $('#secRead'); if (b) b.onclick = () => markSecRead(SEC.events[0]?.at);
}
function renderSecRows() {
  const q = $('#sq').value.trim().toLowerCase(), f = $('#sf').value;
  const isNew = (e) => !SEC.shownSeen || e.at > SEC.shownSeen;
  const rows = SEC.events.filter((e) => {
    if (f === 'bad' && !BAD.includes(e.kind)) return false;
    if (f === 'signin' && !SIGNIN.includes(e.kind)) return false;
    if (f === 'act' && !isAct(e)) return false;
    if (f === 'new' && !(isNew(e) && BAD.includes(e.kind))) return false;
    if (!q) return true;
    return [secText(e), e.email, e.ip, e.country, browserOf(e.user_agent), e.user_agent, fmtT(e.at)].join(' ').toLowerCase().includes(q);
  });
  $('#secRows').innerHTML = rows.slice(0, 400).map((e) => {
    const unread = BAD.includes(e.kind) && isNew(e);
    const cls = [BAD.includes(e.kind) ? 'bad' : MID.includes(e.kind) ? 'mid' : isAct(e) ? 'act' : '', unread ? 'unread' : ''].join(' ');
    return `<tr class="${cls}">
    <td style="white-space:nowrap">${fmtT(e.at)}</td><td><span class="what">${esc(secText(e))}${unread ? '<span class="tag new">New</span>' : ''}${isAct(e) ? '<span class="tag act">Admin</span>' : ''}</span></td><td>${esc(e.email || '')}</td>
    <td class="key">${esc(e.ip || 'unknown')}${e.country ? ' · ' + esc(e.country) : ''}</td>
    <td title="${esc(e.user_agent || '')}">${esc(browserOf(e.user_agent))}</td></tr>`;
  }).join('');
  $('#secEmpty').classList.toggle('hidden', rows.length > 0);
  $('#secCount').textContent = SEC.events.length ? `${rows.length === SEC.events.length ? '' : rows.length + ' of '}${SEC.events.length} events from the last 90 days` + (rows.length > 400 ? ' (first 400 shown)' : '') : '';
}
let sqT; $('#sq').oninput = () => { clearTimeout(sqT); sqT = setTimeout(renderSecRows, 150); };
$('#sf').onchange = renderSecRows;
// leaving the Security tab: highlights reset so only newer items show as new next time
document.querySelectorAll('.nav button').forEach((b) => b.addEventListener('click', () => { if (b.id !== 'secTab') SEC.shownSeen = SEC.seenAt; }));
async function loadStats() {
  const { stats: s } = await api('stats');
  $('#stats').innerHTML = figs([[s.active, 'active keys'], [s.devices, 'PCs using Pro'], [s.seen30, 'PCs seen in 30 days'], [s.last30, 'new keys in 30 days'], [s.gumroad, 'from Gumroad'], [s.disabled, 'turned off'], [s.refunded, 'refunded']]);
}
async function loadList() {
  try {
    const j = await api('list', { search: $('#q').value, status: $('#st').value, page: L.page });
    L.rows = j.rows; L.total = j.total;
    $('#rows').innerHTML = j.rows.map((r) => `<tr data-id="${r.id}" class="${r.id === L.sel ? 'sel' : ''}" tabindex="0">
      <td><div class="name">${esc(r.name) || '<span class="sub">No name</span>'}</div><div class="sub">${esc(r.email)}</div></td>
      <td><span class="key">${esc(r.key)}</span><div class="sub">${esc(SRC[r.source] || r.source)}</div></td>
      <td><span class="pill ${r.status}">${STATUS[r.status]}</span></td>
      <td class="pcs">${pips(r.devices, r.max_devices)}${r.devices}/${r.max_devices}</td>
      <td class="sub" style="white-space:nowrap">${fmt(r.created_at)}</td></tr>`).join('');
    $('#empty').classList.toggle('hidden', j.rows.length > 0);
    const from = j.total ? j.page * j.size + 1 : 0, to = j.page * j.size + j.rows.length;
    $('#count').textContent = j.total ? `${from}–${to} of ${j.total}` : '';
    $('#prev').disabled = j.page === 0; $('#next').disabled = to >= j.total;
  } catch (err) { toast(err.message); }
}
$('#rows').onclick = (e) => { const tr = e.target.closest('tr'); if (tr) openKey(tr.dataset.id); };
$('#rows').onkeydown = (e) => { if (e.key === 'Enter') { const tr = e.target.closest('tr'); if (tr) openKey(tr.dataset.id); } };
let qt; $('#q').oninput = () => { clearTimeout(qt); qt = setTimeout(() => { L.page = 0; loadList(); }, 250); };
$('#st').onchange = () => { L.page = 0; loadList(); };
$('#prev').onclick = () => { L.page--; loadList(); };
$('#next').onclick = () => { L.page++; loadList(); };

const DL_SETUP = 'https://github.com/xardarii/folquill/releases/latest/download/FolquillSetup.exe';
const DL_ZIP = 'https://github.com/xardarii/folquill/releases/latest/download/Folquill.zip';
function buyerMessage(l) {
  return `Hi${l.name ? ' ' + l.name : ''}, here is your Folquill Pro key:\n${l.key}\n\n1. Download Folquill for Windows (free):\nInstaller: ${DL_SETUP}\nOr .zip: ${DL_ZIP}\n\n2. Open Folquill, click Pro in the top right, then "I have a key", and paste the key while you're online.\n\nQuestions? Email wagma.support@gmail.com`;
}

async function openKey(id) {
  L.sel = id; document.querySelectorAll('#rows tr').forEach((tr) => tr.classList.toggle('sel', tr.dataset.id === id));
  const d = $('#detail'); d.innerHTML = '<div class="placeholder">Loading…</div>';
  let j; try { j = await api('get', { id }); } catch (err) { d.innerHTML = `<div class="placeholder">${esc(err.message)}</div>`; return; }
  const l = j.licence, live = j.activations.filter((a) => !a.deactivated_at);
  const meta = [esc(l.email) || 'No email', esc(SRC[l.source] || l.source), l.order_ref ? 'Ref ' + esc(l.order_ref) : '', 'made ' + fmt(l.created_at)].filter(Boolean).join(' · ');
  d.innerHTML = `
    <div class="licence">
      <div class="top">${MARK}<span>Folquill Pro key</span><span class="pill ${l.status}">${STATUS[l.status]}</span></div>
      <div class="k">${keyHtml(l.key)}</div>
      <div class="who2"><h2>${esc(l.name) || 'No name'}</h2><div>${meta}</div></div>
      <div class="slots">${pips(live.length, l.max_devices)}<span>${live.length} of ${l.max_devices} PC${l.max_devices === 1 ? '' : 's'} in use</span><button class="btn small" id="cKey" type="button">${icon('copy')}Copy key</button></div>
    </div>
    <div class="row">
      <button class="btn small" id="mail" type="button">${icon('mail')}Email key</button>
      <button class="btn small" id="cMsg" type="button">Copy buyer message</button>
      ${l.status === 'active' ? '<button class="btn small" id="off" type="button">Turn off</button>' : '<button class="btn small" id="on" type="button">Turn back on</button>'}
      ${l.status !== 'refunded' ? '<button class="btn small" id="ref" type="button">Mark refunded</button>' : ''}
    </div>
    <div class="sect"><h3>PCs</h3>
    <div id="devs">${j.activations.length ? j.activations.map((a) => `<div class="dev ${a.deactivated_at ? 'off' : ''}"><span class="ico">${icon('pc')}</span><div>${esc(a.device_name || 'PC')}<div class="sub">${a.deactivated_at ? 'Removed ' + fmt(a.deactivated_at) : 'Last seen ' + fmtT(a.last_seen)}${a.app_version ? ' · v' + esc(a.app_version) : ''}</div></div>${a.deactivated_at ? '' : `<button class="btn small" data-dev="${a.id}" type="button">Remove</button>`}</div>`).join('') : '<div class="sub" style="color:var(--faint);padding:6px 0">Not activated on any PC yet.</div>'}</div></div>
    <div class="sect"><h3>Edit</h3>
    <div class="grid2"><div><label for="eName">Name</label><input id="eName" value="${esc(l.name)}"></div><div><label for="eEmail">Email</label><input id="eEmail" value="${esc(l.email)}"></div></div>
    <div class="grid2"><div><label for="eDev">PCs allowed</label><input id="eDev" type="number" min="0" max="50" value="${l.max_devices}"></div><div><label for="eRef">Payment reference</label><input id="eRef" value="${esc(l.order_ref || '')}"></div></div>
    <label for="eNotes">Notes</label><textarea id="eNotes">${esc(l.notes)}</textarea>
    <div class="row" style="margin-top:14px"><button class="btn primary small" id="save" type="button">Save changes</button><button class="btn danger small" id="del" type="button" style="margin-left:auto">Delete key</button></div></div>
    <div class="sect"><h3>History</h3>
    ${j.events.length ? '<div class="timeline">' + j.events.map((e) => `<div class="ev ${evTone(e)}"><time>${fmtT(e.at)}</time>${esc(evText(e))}</div>`).join('') + '</div>' : '<div class="sub" style="color:var(--faint)">Nothing yet.</div>'}</div>`;
  const act = async (fn, msg) => { try { await fn(); toast(msg); await openKey(id); loadList(); loadStats(); } catch (err) { toast(err.message); } };
  $('#cKey').onclick = () => copy(l.key, 'Key');
  $('#cMsg').onclick = () => copy(buyerMessage(l), 'Message');
  $('#mail').onclick = () => openGift(l);
  if ($('#off')) $('#off').onclick = () => confirm('Turn off this key? Pro stops on its PCs the next time they check in (within 90 days, usually within a few days).') && act(() => api('update', { id, status: 'disabled' }), 'Key turned off');
  if ($('#on')) $('#on').onclick = () => act(() => api('update', { id, status: 'active' }), 'Key turned back on');
  if ($('#ref')) $('#ref').onclick = () => confirm('Mark this key as refunded? It stops unlocking Pro.') && act(() => api('update', { id, status: 'refunded' }), 'Marked refunded');
  d.querySelectorAll('[data-dev]').forEach((b) => b.onclick = () => confirm('Remove this PC from the key? That frees a slot. Pro stops on that PC at its next check-in.') && act(() => api('remove_device', { activation_id: b.dataset.dev }), 'PC removed'));
  $('#save').onclick = () => act(() => api('update', { id, name: $('#eName').value, email: $('#eEmail').value, max_devices: $('#eDev').value, order_ref: $('#eRef').value, notes: $('#eNotes').value }), 'Saved');
  $('#del').onclick = async () => {
    if (!confirm('Delete this key permanently? This cannot be undone. To stop a real buyer\'s key, use Turn off instead.')) return;
    try { await api('delete', { id }); L.sel = null; d.innerHTML = PLACEHOLDER; toast('Key deleted'); loadList(); loadStats(); } catch (err) { toast(err.message); }
  };
}
function evTone(e) { return ['activated', 'created', 'emailed'].includes(e.kind) ? 'good' : ['device_limit', 'blocked', 'refunded', 'email_failed'].includes(e.kind) ? 'badx' : ''; }
function evText(e) {
  const x = e.detail || {};
  const who = x.by ? ' by ' + x.by : '';
  switch (e.kind) {
    case 'created': return 'Key made (' + (SRC[x.source] || x.source || 'manual') + ')' + who;
    case 'activated': return 'Activated on ' + (x.device || 'a PC') + (x.version ? ' (v' + x.version + ')' : '');
    case 'deactivated': return 'Removed from ' + (x.device || 'a PC') + (x.by === 'user' ? ' by the buyer' : who);
    case 'device_limit': return 'Refused on ' + (x.device || 'a PC') + ': all PC slots in use';
    case 'blocked': return 'Refused (' + (x.reason || x.status || 'blocked') + ')' + (x.device ? ' on ' + x.device : '');
    case 'refunded': return 'Refund noticed' + (x.via ? ' via ' + x.via : '');
    case 'emailed': return 'Emailed to ' + (x.to || '') + who;
    case 'email_failed': return 'Email to ' + (x.to || '') + ' failed' + who;
    case 'edited': { const f = Object.keys(x).filter((k) => k !== 'by'); return 'Edited ' + f.map((k) => k === 'status' ? 'status → ' + (STATUS[x.status] || x.status) : k.replace('_', ' ')).join(', ') + who; }
    default: return e.kind;
  }
}

/* ---------- new key ---------- */
$('#newBtn').onclick = () => { $('#newForm').reset(); $('#newErr').textContent = ''; $('#newDlg').showModal(); $('#nName').focus(); };
$('#newForm').onsubmit = async (e) => {
  if (e.submitter && e.submitter.value === 'cancel') return;
  e.preventDefault(); $('#newErr').textContent = ''; $('#makeBtn').disabled = true;
  try {
    const j = await api('create', { name: $('#nName').value, email: $('#nEmail').value, source: $('#nSource').value, max_devices: $('#nDev').value, order_ref: $('#nRef').value, notes: $('#nNotes').value, count: $('#nCount').value });
    $('#newDlg').close();
    const ls = j.licences;
    $('#madeTitle').textContent = ls.length === 1 ? 'Key ready' : ls.length + ' keys ready';
    $('#madeMsg').textContent = ls.length === 1 ? buyerMessage(ls[0]) : ls.map((l) => l.key).join('\n');
    $('#madeDlg').showModal();
    L.page = 0; loadList(); loadStats(); if (ls.length === 1) openKey(ls[0].id);
  } catch (err) { $('#newErr').textContent = err.message; }
  finally { $('#makeBtn').disabled = false; }
};
$('#madeCopy').onclick = () => copy($('#madeMsg').textContent, 'Message');
$('#madeClose').onclick = () => $('#madeDlg').close();



/* ---------- gift a key / email a key ---------- */
let giftFor = null; // null: make a new gift key; otherwise the key being emailed
function openGift(l) {
  giftFor = l || null;
  $('#giftForm').reset(); $('#giftErr').textContent = '';
  $('#giftTitle').textContent = l ? 'Email this key' : 'Gift a Pro key';
  $('#giftLede').textContent = l ? 'Sends the key with the download links and how to activate it.' : 'Makes a free key and emails it with the download links.';
  $('#giftNew').classList.toggle('hidden', !!l); $('#giftDevWrap').classList.toggle('hidden', !!l);
  if (l) $('#gEmail').value = l.email || '';
  $('#giftNote').textContent = SETUP.mail ? 'Sent from your support Gmail.' : 'Automatic email isn\'t set up yet, so this opens a ready-made email in Gmail for you to send.';
  $('#giftDlg').showModal(); (l ? $('#gEmail') : $('#gName')).focus();
}
$('#giftBtn').onclick = () => openMail();
$('#giftForm').onsubmit = async (e) => {
  if (e.submitter && e.submitter.value === 'cancel') return;
  e.preventDefault(); $('#giftErr').textContent = '';
  const email = $('#gEmail').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) { $('#giftErr').textContent = 'Enter a valid email address.'; return; }
  $('#giftGo').disabled = true;
  try {
    let l = giftFor;
    if (!l) {
      const j = await api('create', { name: $('#gName').value, email, source: 'gift', max_devices: $('#gDev').value, notes: 'Gift', count: 1 });
      l = j.licences[0];
    }
    const r = await api('send_key', { id: l.id, email, name: l.name || $('#gName').value, message: $('#gMsg').value });
    $('#giftDlg').close();
    if (r.sent) toast('Key emailed to ' + email);
    else {
      const u = 'https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(r.compose.to) + '&su=' + encodeURIComponent(r.compose.subject) + '&body=' + encodeURIComponent(r.compose.text);
      const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; document.body.append(a); a.click(); a.remove();
      toast('Key made. Gmail opened with the email ready: press Send there.');
    }
    L.page = 0; loadList(); loadStats(); openKey(l.id);
  } catch (err) { $('#giftErr').textContent = err.message; }
  finally { $('#giftGo').disabled = false; }
};

/* ---------- Gumroad ---------- */
const money = (c) => '$' + (Number(c || 0) / 100).toFixed(2).replace(/\.00$/, '');
const GUM = { codes: null };
async function loadGumroad() {
  const body = $('#gumBody');
  if (!SETUP.gumroad) { try { SETUP = await api('setup'); } catch {} }
  if (!SETUP.gumroad) {
    body.innerHTML = `<div class="connect"><b>Connect Gumroad to manage it from here.</b> You'll be able to make and delete discount codes and see recent sales.
      <ol><li>In Gumroad, open <b>Settings → Advanced → Applications</b>, create an application (any name, redirect URI <code>https://localhost</code>), then click <b>Generate access token</b>.</li>
      <li>On your PC, run <code>license-tools\Connect services.cmd</code> and paste the token when it asks. It goes straight into Supabase as the <code>GUMROAD_TOKEN</code> secret.</li>
      <li>Come back here and click Refresh.</li></ol></div>`;
    return;
  }
  body.innerHTML = '<div class="placeholder">Loading…</div>';
  let j; try { j = await api('gum_overview'); } catch (err) { body.innerHTML = `<div class="connect">${esc(err.message)}</div>`; return; }
  GUM.codes = j.codes;
  const p = j.product || {};
  const link = (code) => (p.url || 'https://wagma.gumroad.com/l/brmip') + '/' + encodeURIComponent(code);
  body.innerHTML = `
    <div class="gcard">
      <div><h2>${esc(p.name || 'Folquill Pro')}</h2><div class="meta">${esc(p.price || '')} · ${p.published ? '<span class="tag ok">Published</span>' : '<span class="tag bad">Not published</span>'} · <a href="${esc(p.url || '#')}" target="_blank" rel="noopener noreferrer">${esc(p.url || '')}</a></div></div>
      <div class="figs"><div><b>${p.sales ?? 0}</b><span>sales</span></div><div><b>${money(p.revenue_cents)}</b><span>revenue</span></div></div>
    </div>
    <div class="gsect"><h3>Discount codes</h3>
      <form class="gumform" id="gumCodeForm" novalidate>
        <div><label for="gcCode">Code</label><input id="gcCode" placeholder="e.g. LAUNCH50" autocomplete="off" maxlength="40"></div>
        <div><label for="gcKind">Type</label><select id="gcKind"><option value="percent">Percent off</option><option value="cents">Dollars off</option></select></div>
        <div><label for="gcAmt">Amount</label><input id="gcAmt" type="number" min="1" step="1" placeholder="50"></div>
        <div><label for="gcMax">Uses <span class="opt">blank = no limit</span></label><input id="gcMax" type="number" min="1" step="1"></div>
        <button class="btn primary" id="gcGo" type="submit">${icon('plus')}Make code</button>
      </form>
      <div class="err" id="gumCodeErr" role="alert"></div>
      <div class="table gtable"><table><thead><tr><th>Code</th><th>Discount</th><th>Used</th><th></th></tr></thead><tbody>
      ${j.codes.length ? j.codes.map((c) => `<tr><td class="code">${esc(c.code)}</td><td>${c.kind === 'percent' ? esc(String(c.amount)) + '% off' : money(c.amount) + ' off'}</td><td>${c.used}${c.max ? ' of ' + c.max : ''}</td>
        <td style="text-align:right;white-space:nowrap"><button class="btn small" data-mailcode="${esc(c.code)}" type="button">${icon('send')}Email</button><button class="btn small" data-link="${esc(link(c.code))}" type="button">${icon('copy')}Copy link</button><button class="btn small danger" data-del="${esc(c.id)}" data-code="${esc(c.code)}" type="button">${icon('trash')}Delete</button></td></tr>`).join('')
        : '<tr><td colspan="4" style="color:var(--faint)">No discount codes yet.</td></tr>'}
      </tbody></table></div>
    </div>
    <div class="gsect"><h3>Recent sales</h3>
      <div class="table gtable"><table><thead><tr><th>When</th><th>Buyer</th><th>Paid</th><th>Code</th><th></th></tr></thead><tbody>
      ${j.sales.length ? j.sales.map((x) => `<tr><td style="white-space:nowrap">${fmtT(x.at)}</td><td>${esc(x.name || '')}<div class="sub" style="color:var(--faint)">${esc(x.email || '')}</div></td><td>${esc(String(x.price ?? ''))}</td><td>${x.code ? '<span class="code">' + esc(x.code) + '</span>' : ''}</td><td>${x.refunded ? '<span class="tag bad">Refunded</span>' : x.disputed ? '<span class="tag bad">Disputed</span>' : ''}</td></tr>`).join('')
        : '<tr><td colspan="5" style="color:var(--faint)">No sales yet.</td></tr>'}
      </tbody></table></div>
    </div>`;
  $('#gumCodeForm').onsubmit = async (e) => {
    e.preventDefault(); $('#gumCodeErr').textContent = '';
    const code = $('#gcCode').value.trim(), amt = Number($('#gcAmt').value), cents = $('#gcKind').value === 'cents';
    if (!/^[A-Za-z0-9_-]{3,40}$/.test(code)) { $('#gumCodeErr').textContent = 'Use 3 to 40 letters, numbers, - or _ for the code.'; return $('#gcCode').focus(); }
    if (!(amt > 0) || (!cents && amt > 100)) { $('#gumCodeErr').textContent = cents ? 'Enter how many dollars off.' : 'Enter a percentage from 1 to 100.'; return $('#gcAmt').focus(); }
    $('#gcGo').disabled = true;
    try {
      await api('gum_code_create', { code, kind: cents ? 'cents' : 'percent', amount: cents ? Math.round(amt * 100) : Math.round(amt), max: $('#gcMax').value });
      toast('Discount code ' + code + ' made'); loadGumroad();
    } catch (err) { $('#gumCodeErr').textContent = err.message; $('#gcGo').disabled = false; }
  };
  $('#gcKind').onchange = () => { const c = $('#gcKind').value === 'cents'; $('#gcAmt').placeholder = c ? '3' : '50'; $('#gcAmt').step = c ? '0.01' : '1'; };
  body.querySelectorAll('[data-mailcode]').forEach((b) => b.onclick = () => openMail({ code: b.dataset.mailcode }));
  body.querySelectorAll('[data-link]').forEach((b) => b.onclick = () => copy(b.dataset.link, 'Link'));
  body.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (!confirm('Delete the discount code ' + b.dataset.code + '? Links with it stop giving the discount.')) return;
    try { await api('gum_code_delete', { id: b.dataset.del, code: b.dataset.code }); toast('Code deleted'); loadGumroad(); } catch (err) { toast(err.message); }
  });
}

/* ---------- Emails hub: send Pro keys or discount codes to a list of people ---------- */
const EMAIL_OK = /^[^\s@<>,;"'\\]+@[^\s@<>,;"'\\]+\.[a-z]{2,}$/i;
const M = { page: 0, limits: { hour: 40, day: 150, batch: 25 } };
const mKind = () => document.querySelector('input[name=mk]:checked').value;
const dMode = () => document.querySelector('input[name=dm]:checked').value;
function mRecipients() { return [...new Set($('#mTo').value.toLowerCase().split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean))]; }
function mUpdate() {
  const list = mRecipients(), bad = list.filter((x) => !EMAIL_OK.test(x)), key = mKind() === 'key', fresh = dMode() === 'new';
  $('#mKeyOpts').classList.toggle('hidden', !key); $('#mDiscOpts').classList.toggle('hidden', key);
  $('#dmNew').classList.toggle('hidden', !fresh); $('#dmNewHint').classList.toggle('hidden', !fresh); $('#dmOld').classList.toggle('hidden', fresh);
  $('#mName').disabled = list.length > 1; if (list.length > 1) $('#mName').value = '';
  $('#dmNewHint').textContent = $('#mDn').value.trim() ? 'Everyone on the list gets this same code. It works once per person on the list.' : "Each person gets their own code that works once, so a forwarded email can't be reused.";
  $('#mCount').textContent = bad.length ? `Check ${bad.length === 1 ? 'this address' : 'these addresses'}: ${bad.slice(0, 3).join(', ')}` : list.length ? `${list.length} ${list.length === 1 ? 'person' : 'people'}. Up to ${M.limits.batch} at a time.` : `Up to ${M.limits.batch} people at a time.`;
  $('#mCount').style.color = bad.length ? 'var(--bad)' : '';
  const n = list.length - bad.length;
  let what = '';
  if (n) {
    if (key) what = n === 1 ? 'Makes 1 Pro key and emails it.' : `Makes ${n} Pro keys, one for each person.`;
    else if (fresh) { const a = Number($('#mDa').value), own = $('#mDn').value.trim(); const off = a > 0 ? ($('#mDk').value === 'cents' ? '$' + a : a + '%') + ' off' : 'a discount'; what = own ? `Makes the code ${own} for ${off}, usable ${n === 1 ? 'once' : n + ' times'}.` : n === 1 ? `Makes 1 single-use code for ${off}.` : `Makes ${n} single-use codes for ${off}, one for each person.`; }
    else what = $('#mDc').value ? `Sends ${$('#mDc').value} to ${n === 1 ? '1 person' : n + ' people'}.` : 'Pick a code.';
  }
  $('#mSummary').textContent = what;
  $('#mGo').querySelector('span').textContent = n > 1 ? `Send ${n} emails` : 'Send';
}
['input', 'change'].forEach((t) => $('#mailForm').addEventListener(t, mUpdate));
// templates: each kind keeps its own subject and message while you switch back and forth
const TPL_FALLBACK = { key: { subject: 'Your Folquill Pro key', message: "Here's your Folquill Pro key. It unlocks every Pro tool on up to {devices}." }, discount: { subject: '{discount} Folquill Pro, from Wagma Studios', message: "Here's {discount} Folquill Pro. Use the code {code} at checkout." } };
const DRAFT = { key: null, discount: null }; let draftKind = null;
const tpl = (k) => (SETUP.templates || TPL_FALLBACK)[k];
function loadDraft(k) {
  if (draftKind) DRAFT[draftKind] = { subject: $('#mSubj').value, message: $('#mMsg').value };
  const d = DRAFT[k] || tpl(k); $('#mSubj').value = d.subject; $('#mMsg').value = d.message; draftKind = k;
}
document.querySelectorAll('input[name=mk]').forEach((r) => r.addEventListener('change', () => loadDraft(mKind())));
$('#mReset').onclick = () => { const t = tpl(mKind()); $('#mSubj').value = t.subject; $('#mMsg').value = t.message; DRAFT[mKind()] = null; };
function mPayload() {
  const key = mKind() === 'key', fresh = dMode() === 'new', cents = $('#mDk').value === 'cents', amt = Number($('#mDa').value);
  return { kind: key ? 'key' : 'discount', recipients: mRecipients().join('\n'), max_devices: $('#mDev').value, name: $('#mName').value, subject: $('#mSubj').value, message: $('#mMsg').value, campaign: $('#mCamp').value,
    discount: key ? null : fresh ? { mode: 'new', kind: cents ? 'cents' : 'percent', amount: cents ? Math.round(amt * 100) : Math.round(amt), name: $('#mDn').value.trim() } : { mode: 'existing', code: $('#mDc').value } };
}
$('#mPrev2').onclick = async () => {
  const b = $('#mPrev2'); b.disabled = true;
  try {
    const j = await api('promo_preview', mPayload());
    $('#pvSubj').innerHTML = 'Subject: <b>' + esc(j.subject) + '</b>';
    $('#pvBody').innerHTML = j.html; // built and escaped by the server
    $('#pvBody').querySelectorAll('a').forEach((a) => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
    $('#previewDlg').showModal();
  } catch (err) { $('#mailErr').textContent = err.message; }
  finally { b.disabled = false; }
};
$('#pvClose').onclick = () => $('#previewDlg').close();
async function mLoadCodes(pick) {
  const sel = $('#mDc');
  try {
    if (!GUM.codes) { const j = await api('gum_overview'); GUM.codes = j.codes; }
    sel.innerHTML = '<option value="">Pick a code</option>' + GUM.codes.map((c) => `<option value="${esc(c.code)}" ${c.max && c.used >= c.max ? 'disabled' : ''}>${esc(c.code)}: ${c.kind === 'percent' ? c.amount + '%' : money(c.amount)} off${c.max ? `, ${Math.max(0, c.max - c.used)} uses left` : ''}</option>`).join('');
    if (pick) sel.value = pick;
  } catch (err) { sel.innerHTML = `<option value="">${esc(err.message)}</option>`; }
  mUpdate();
}
function openMail(pre) {
  showView('mail'); loadMailLog();
  if (pre && pre.code) {
    document.querySelector('input[name=mk][value=discount]').checked = true;
    document.querySelector('input[name=dm][value=existing]').checked = true;
    mLoadCodes(pre.code);
  } else if (!GUM.codes) mLoadCodes();
  if (!SETUP.templates) api('setup').then((j) => { SETUP = j; if (!DRAFT.key && !DRAFT.discount) { draftKind = null; loadDraft(mKind()); } }).catch(() => {});
  if (!draftKind || draftKind !== mKind()) loadDraft(mKind());
  mUpdate(); setTimeout(() => $('#mTo').focus(), 50);
}
$('#mailForm').onsubmit = async (e) => {
  e.preventDefault(); $('#mailErr').textContent = '';
  const list = mRecipients(), bad = list.filter((x) => !EMAIL_OK.test(x)), key = mKind() === 'key', fresh = dMode() === 'new';
  const err = (m, el) => { $('#mailErr').textContent = m; if (el) el.focus(); };
  if (!list.length) return err('Add at least one email address.', $('#mTo'));
  if (bad.length) return err('Fix the addresses that don\'t look right first.', $('#mTo'));
  if (list.length > M.limits.batch) return err(`Send to at most ${M.limits.batch} people at a time.`, $('#mTo'));
  const payload = mPayload(), discount = payload.discount;
  if (discount && discount.mode === 'new' && discount.name && !/^[A-Za-z0-9_-]{3,40}$/.test(discount.name)) return err('Use 3 to 40 letters, numbers, - or _ for the code name.', $('#mDn'));
  if (discount && discount.mode === 'new' && !(discount.amount > 0 && (discount.kind === 'cents' || discount.amount <= 100))) return err(discount.kind === 'cents' ? 'Enter how many dollars off.' : 'Enter a percentage from 1 to 100.', $('#mDa'));
  if (discount && discount.mode === 'existing' && !discount.code) return err('Pick a code.', $('#mDc'));
  const what = key ? (list.length === 1 ? 'a Pro key' : list.length + ' Pro keys') : (list.length === 1 ? 'a discount code' : list.length + ' discount codes');
  if (!confirm(`Email ${what} to ${list.length === 1 ? list[0] : list.length + ' people'}?`)) return;
  const go = $('#mGo'); go.disabled = true; const label = go.querySelector('span').textContent; go.querySelector('span').textContent = 'Sending…';
  try {
    const r = await api('promo_send', payload);
    $('#sentTitle').textContent = r.failed ? `${r.sent} sent, ${r.failed} failed` : r.sent === 1 ? 'Email sent' : `${r.sent} emails sent`;
    $('#sentLede').textContent = r.failed ? 'Failed sends are in the Sent list. Their keys and codes were still made: email a key again from its page in Keys, or a code from the Gumroad tab.' : key ? 'Each key is in the Keys list too.' : 'Each code is in the Gumroad tab too.';
    $('#sentList').innerHTML = r.results.map((x) => `<div><span class="pill ${x.ok ? 'active' : 'refunded'}">${x.ok ? 'Sent' : 'Failed'}</span><span class="to" title="${esc(x.error || '')}">${esc(x.to)}</span><span class="code">${esc(x.ref)}</span></div>`).join('');
    $('#sentDlg').showModal();
    if (!r.failed) { $('#mTo').value = ''; $('#mName').value = ''; }
    if (!key) GUM.codes = null;
    loadMailLog(); if (key) { loadList(); loadStats().catch(() => {}); }
  } catch (err2) { err(err2.message); }
  finally { go.disabled = false; go.querySelector('span').textContent = label; mUpdate(); }
};
$('#sentClose').onclick = () => $('#sentDlg').close();
async function loadMailLog() {
  try {
    const j = await api('email_log', { search: $('#mq').value, page: M.page });
    M.limits = j.limits;
    $('#mQuota').textContent = j.mail ? `Sent ${j.sent_hour} of ${j.limits.hour} this hour, ${j.sent_day} of ${j.limits.day} today` : 'Automatic email isn\'t set up';
    $('#mRows').innerHTML = j.rows.map((r) => `<tr>
      <td class="sub" style="white-space:nowrap;font-size:12.5px">${fmtT(r.at)}</td>
      <td><div>${esc(r.to_email)}</div>${r.campaign ? `<div class="sub">${esc(r.campaign)}</div>` : ''}</td>
      <td class="what2">${r.kind === 'discount' ? 'Discount' : 'Pro key'} <span class="code">${esc(r.ref || '')}</span></td>
      <td><span class="pill ${r.status === 'sent' ? 'active' : 'refunded'}" title="${esc(r.error || '')}">${r.status === 'sent' ? 'Sent' : 'Failed'}</span></td></tr>`).join('');
    $('#mEmpty').classList.toggle('hidden', j.rows.length > 0);
    const from = j.total ? j.page * j.size + 1 : 0, to = j.page * j.size + j.rows.length;
    $('#mCountAll').textContent = j.total ? `${from}–${to} of ${j.total}` : '';
    $('#mPrev').disabled = j.page === 0; $('#mNext').disabled = to >= j.total;
    mUpdate();
  } catch (err) { toast(err.message); }
}
let mqT; $('#mq').oninput = () => { clearTimeout(mqT); mqT = setTimeout(() => { M.page = 0; loadMailLog(); }, 250); };
$('#mPrev').onclick = () => { M.page = Math.max(0, M.page - 1); loadMailLog(); };
$('#mNext').onclick = () => { M.page++; loadMailLog(); };

if (S) start();
