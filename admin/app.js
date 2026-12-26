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
}
document.addEventListener('visibilitychange', liveRefresh);
setInterval(liveRefresh, 60_000);
const figs = (items) => items.map(([v, t, cls], i) => `<div class="fig ${i === 0 ? 'lead' : ''} ${cls || ''}"><b>${v ?? 0}</b><span>${t}</span></div>`).join('');

/* ---------- security log ---------- */
function showView(v) {
  for (const [name, view, tab] of [['keys', '#keysView', '#keysTab'], ['gum', '#gumView', '#gumTab'], ['sec', '#secView', '#secTab']]) {
    $(view).classList.toggle('hidden', v !== name);
    if (v === name) $(tab).setAttribute('aria-current', 'page'); else $(tab).removeAttribute('aria-current');
  }
}
$('#keysTab').onclick = () => showView('keys');
$('#gumTab').onclick = () => { showView('gum'); loadGumroad(); };
$('#gumReload').onclick = () => loadGumroad();
$('#secTab').onclick = () => { showView('sec'); loadSecurity(); };
$('#secReload').onclick = () => loadSecurity();
$('#outAll').onclick = async () => {
  if (!confirm('Sign out the admin account everywhere, including this browser? Use this if you think someone else got in.')) return;
  try { await api('signout_all'); } catch {}
  signOut('Signed out on all devices.');
};
const BAD = ['login_fail', 'mfa_fail', 'login_blocked', 'mfa_blocked', 'api_denied'];
const MID = ['login_password_ok', 'signout_all'];
function secText(e) {
  const x = e.detail || {};
  switch (e.kind) {
    case 'login_fail': return x.reason === 'not_admin' ? 'Sign-in refused: not the admin email' : 'Wrong password';
    case 'login_password_ok': return 'Password correct, asked for the 6-digit code';
    case 'login_blocked': return 'Locked out after too many failed tries';
    case 'mfa_ok': return 'Signed in';
    case 'mfa_enrolled': return 'Set up 2-step login and signed in';
    case 'mfa_fail': return x.reason === 'wrong_code' ? 'Wrong 6-digit code' : 'Code step refused (sign-in expired or faked)';
    case 'mfa_blocked': return 'Locked out after too many wrong codes';
    case 'signout_all': return 'Signed out all devices';
    case 'gum_code_created': return 'Made Gumroad discount code ' + (x.code || '');
    case 'gum_code_deleted': return 'Deleted Gumroad discount code ' + (x.code || '');
    case 'api_denied': return ({ no_login: 'Request without a login refused', bad_login: 'Request with a fake or expired login refused', not_admin: 'Request from a non-admin account refused', no_2step: 'Request that skipped the 6-digit code refused' })[x.reason] || 'Request refused';
    default: return e.kind;
  }
}
function browserOf(ua) {
  if (!ua) return 'Unknown';
  if (!/Mozilla/.test(ua)) return 'Script or tool (' + ua.split(/[\s/]/)[0].slice(0, 20) + ')';
  const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const o = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return b + (o ? ' on ' + o : '');
}
async function loadSecurity(quiet) {
  let j; try { j = await api('security'); } catch (err) { if (!quiet) toast(err.message); return; }
  const s = j.summary;
  const n = s.failed_since_previous;
  const since = s.previous_signin ? ' (' + fmtT(s.previous_signin) + ')' : '';
  $('#secBadge').textContent = n > 99 ? '99+' : n; $('#secBadge').classList.toggle('hidden', !n);
  const a = $('#secAlert'); a.classList.remove('hidden'); a.classList.toggle('calm', !n);
  a.innerHTML = n
    ? `<span class="dot">${icon('alert')}</span><div><b>${n} failed or refused attempt${n === 1 ? '' : 's'} since your previous sign-in${esc(since)}</b><p>If none of them were you, nobody got in: the server refused them all. If you see "Password correct" lines that weren't you, change your password in Supabase.</p></div>`
    : `<span class="dot">${icon('check')}</span><div><b>All clear</b><p>No failed attempts since your previous sign-in${esc(since)}.</p></div>`;
  if (quiet && n) toast(`${n} failed sign-in attempt${n === 1 ? '' : 's'} since your last visit: see Security`);
  $('#secStats').innerHTML = figs([[s.failed_24h, 'failed in 24 hours', s.failed_24h ? 'alarm' : ''], [s.failed_7d, 'failed in 7 days'], [s.lockouts_7d, 'lockouts in 7 days'], [s.networks_7d, 'IP addresses with failures (7 days)'], [s.signins_30d, 'your sign-ins (30 days)']]);
  $('#secRows').innerHTML = j.events.map((e) => `<tr class="${BAD.includes(e.kind) ? 'bad' : MID.includes(e.kind) ? 'mid' : ''}">
    <td style="white-space:nowrap">${fmtT(e.at)}</td><td><span class="what">${esc(secText(e))}</span></td><td>${esc(e.email || '')}</td>
    <td class="key">${esc(e.ip || 'unknown')}${e.country ? ' · ' + esc(e.country) : ''}</td>
    <td title="${esc(e.user_agent || '')}">${esc(browserOf(e.user_agent))}</td></tr>`).join('');
  $('#secEmpty').classList.toggle('hidden', j.events.length > 0);
}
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
  return `Hi${l.name ? ' ' + l.name : ''}, here is your Folquill Pro key:\n${l.key}\n\n1. Download Folquill for Windows (free, no admin password needed):\nInstaller: ${DL_SETUP}\nOr .zip: ${DL_ZIP}\n\n2. Open Folquill, click Pro in the top right, then "I have a key", and paste the key while you're online.\n\nQuestions? Email wagma.support@gmail.com`;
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

if (S) start();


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
$('#giftBtn').onclick = () => openGift(null);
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
async function loadGumroad() {
  const body = $('#gumBody');
  if (!SETUP.gumroad) { try { SETUP = await api('setup'); } catch {} }
  if (!SETUP.gumroad) {
    body.innerHTML = `<div class="setup"><b>Connect Gumroad to manage it from here.</b> You'll be able to make and delete discount codes and see recent sales.
      <ol><li>In Gumroad, open <b>Settings → Advanced → Applications</b>, create an application (any name, redirect URI <code>https://localhost</code>), then click <b>Generate access token</b>.</li>
      <li>On your PC, run <code>license-tools\Connect services.cmd</code> and paste the token when it asks. It goes straight into Supabase as the <code>GUMROAD_TOKEN</code> secret.</li>
      <li>Come back here and click Refresh.</li></ol></div>`;
    return;
  }
  body.innerHTML = '<div class="placeholder">Loading…</div>';
  let j; try { j = await api('gum_overview'); } catch (err) { body.innerHTML = `<div class="setup">${esc(err.message)}</div>`; return; }
  const p = j.product || {};
  const link = (code) => (p.url || 'https://wagma.gumroad.com/l/brmip') + '/' + encodeURIComponent(code);
  body.innerHTML = `
    <div class="gcard">
      <div><h2>${esc(p.name || 'Folquill Pro')}</h2><div class="meta">${esc(p.price || '')} · ${p.published ? '<span class="tag ok">Published</span>' : '<span class="tag bad">Not published</span>'} · <a href="${esc(p.url || '#')}" target="_blank" rel="noopener noreferrer">${esc(p.url || '')}</a></div></div>
      <div class="figs"><div><b>${p.sales ?? 0}</b><span>sales</span></div><div><b>${money(p.revenue_cents)}</b><span>revenue</span></div></div>
    </div>
    <div class="gsect"><h3>Discount codes</h3>
      <form class="codeform" id="codeForm">
        <div><label for="cCode">Code</label><input id="cCode" placeholder="e.g. LAUNCH50" autocomplete="off" required></div>
        <div><label for="cKind">Type</label><select id="cKind"><option value="percent">% off</option><option value="cents">$ off</option></select></div>
        <div><label for="cAmt">Amount</label><input id="cAmt" type="number" min="1" step="1" placeholder="50" required></div>
        <div><label for="cMax">Uses (blank = no limit)</label><input id="cMax" type="number" min="1" step="1"></div>
        <button class="btn primary" id="cGo" type="submit">${icon('plus')}Make code</button>
      </form>
      <div class="err" id="codeErr" role="alert"></div>
      <div class="table gtable"><table><thead><tr><th>Code</th><th>Discount</th><th>Used</th><th></th></tr></thead><tbody>
      ${j.codes.length ? j.codes.map((c) => `<tr><td class="code">${esc(c.code)}</td><td>${c.kind === 'percent' ? esc(String(c.amount)) + '% off' : money(c.amount) + ' off'}</td><td>${c.used}${c.max ? ' of ' + c.max : ''}</td>
        <td style="text-align:right;white-space:nowrap"><button class="btn small" data-link="${esc(link(c.code))}" type="button">${icon('copy')}Copy link</button><button class="btn small danger" data-del="${esc(c.id)}" data-code="${esc(c.code)}" type="button">${icon('trash')}Delete</button></td></tr>`).join('')
        : '<tr><td colspan="4" style="color:var(--faint)">No discount codes yet.</td></tr>'}
      </tbody></table></div>
    </div>
    <div class="gsect"><h3>Recent sales</h3>
      <div class="table gtable"><table><thead><tr><th>When</th><th>Buyer</th><th>Paid</th><th>Code</th><th></th></tr></thead><tbody>
      ${j.sales.length ? j.sales.map((x) => `<tr><td style="white-space:nowrap">${fmtT(x.at)}</td><td>${esc(x.name || '')}<div class="sub" style="color:var(--faint)">${esc(x.email || '')}</div></td><td>${esc(String(x.price ?? ''))}</td><td>${x.code ? '<span class="code">' + esc(x.code) + '</span>' : ''}</td><td>${x.refunded ? '<span class="tag bad">Refunded</span>' : x.disputed ? '<span class="tag bad">Disputed</span>' : ''}</td></tr>`).join('')
        : '<tr><td colspan="5" style="color:var(--faint)">No sales yet.</td></tr>'}
      </tbody></table></div>
    </div>`;
  $('#codeForm').onsubmit = async (e) => {
    e.preventDefault(); $('#codeErr').textContent = ''; $('#cGo').disabled = true;
    try {
      await api('gum_code_create', { code: $('#cCode').value.trim(), kind: $('#cKind').value, amount: $('#cKind').value === 'cents' ? Math.round(Number($('#cAmt').value) * 100) : $('#cAmt').value, max: $('#cMax').value });
      toast('Discount code made'); loadGumroad();
    } catch (err) { $('#codeErr').textContent = err.message; $('#cGo').disabled = false; }
  };
  $('#cKind').onchange = () => { $('#cAmt').placeholder = $('#cKind').value === 'cents' ? '3 (dollars)' : '50'; $('#cAmt').step = $('#cKind').value === 'cents' ? '0.01' : '1'; };
  body.querySelectorAll('[data-link]').forEach((b) => b.onclick = () => copy(b.dataset.link, 'Link'));
  body.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (!confirm('Delete the discount code ' + b.dataset.code + '? Links with it stop giving the discount.')) return;
    try { await api('gum_code_delete', { id: b.dataset.del, code: b.dataset.code }); toast('Code deleted'); loadGumroad(); } catch (err) { toast(err.message); }
  });
}
