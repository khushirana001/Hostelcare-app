/* HostelCare core: API client, session, UI helpers and the shared dashboard shell. */
const API_BASE = (location.port === '4000' || !['localhost', '127.0.0.1', ''].includes(location.hostname)) ? '/api' : 'http://localhost:4000/api';
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const getToken = () => localStorage.getItem('hc_token') || '';
const getCurrentUser = () => { try { return JSON.parse(localStorage.getItem('hc_user') || 'null'); } catch (e) { return null; } };
const getCurrentProfile = () => { try { return JSON.parse(localStorage.getItem('hc_profile') || 'null'); } catch (e) { return null; } };
function setSession(t, u, p) { localStorage.setItem('hc_token', t); localStorage.setItem('hc_user', JSON.stringify(u)); localStorage.setItem('hc_profile', JSON.stringify(p)); }
function clearSession() { ['hc_token', 'hc_user', 'hc_profile'].forEach((k) => localStorage.removeItem(k)); }
function logout() { clearSession(); location.href = '/pages/login.html'; }

async function apiFetch(endpoint, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (getToken()) headers.Authorization = `Bearer ${getToken()}`;
  const res = await fetch(API_BASE + endpoint, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && getToken()) { clearSession(); location.href = '/pages/login.html'; }
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}
const post = (u, b) => apiFetch(u, { method: 'POST', body: JSON.stringify(b) });
const patch = (u, b) => apiFetch(u, { method: 'PATCH', body: JSON.stringify(b) });

/* ---------- theme ---------- */
(function () { const t = localStorage.getItem('hc_theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); document.documentElement.dataset.theme = t; })();
function toggleTheme() { const n = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = n; localStorage.setItem('hc_theme', n); }

/* ---------- icons ---------- */
const ICONS = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>', heart: '<path d="M20.8 5.6a5 5 0 00-7.1 0L12 7.3l-1.7-1.7a5 5 0 00-7.1 7.1L12 21.5l8.8-8.8a5 5 0 000-7.1z"/>',
  shield: '<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z"/>', file: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  alert: '<path d="M12 3L2 20h20L12 3z"/><path d="M12 10v4M12 17h.01"/>', users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-3.5 3-6 7-6s7 2.5 7 6"/><path d="M16 4.5a3.5 3.5 0 010 7M22 21c0-3-2-5-5-5.7"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  bell: '<path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 004 0"/>', moon: '<path d="M21 13A9 9 0 1111 3a7 7 0 0010 10z"/>',
  out: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>', pulse: '<path d="M3 12h4l2-6 4 12 2-6h4"/>',
  chat: '<path d="M21 12a8 8 0 01-11.5 7.2L3 21l1.8-6A8 8 0 1121 12z"/>', hosp: '<path d="M4 21V7l8-4 8 4v14M9 21v-6h6v6M12 8v4M10 10h4"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5h13L22 12v7a2 2 0 01-2 2H4a2 2 0 01-2-2v-7z"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>', check: '<path d="M20 6L9 17l-5-5"/>', pin: '<path d="M12 22s7-6.5 7-12a7 7 0 00-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  eye: '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>', arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>',
  phone: '<path d="M22 16.9v3a2 2 0 01-2.2 2 19.8 19.8 0 01-8.6-3.1 19.5 19.5 0 01-6-6A19.8 19.8 0 012.1 4.2 2 2 0 014.1 2h3a2 2 0 012 1.7c.1 1 .4 2 .7 2.9a2 2 0 01-.5 2.1L8.1 9.9a16 16 0 006 6l1.2-1.2a2 2 0 012.1-.4c.9.3 1.9.6 2.9.7a2 2 0 011.7 2z"/>',
  stetho: '<path d="M6 3v6a5 5 0 0010 0V3M11 14v2a4 4 0 008 0v-2"/><circle cx="19" cy="12" r="2"/>', clip: '<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4h6v3H9zM9 12h6M9 16h4"/>'
};
const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ---------- helpers ---------- */
function toast(msg, type = 'info') {
  let c = $('#toasts'); if (!c) { c = document.createElement('div'); c.id = 'toasts'; c.setAttribute('role', 'status'); document.body.appendChild(c); }
  const t = document.createElement('div'); t.className = 'toast ' + type; t.textContent = msg; c.appendChild(t);
  setTimeout(() => { t.style.opacity = 0; setTimeout(() => t.remove(), 250); }, 3400);
}
const showToast = toast;
function modal(title, html) {
  closeModal();
  const o = document.createElement('div'); o.className = 'ov'; o.id = 'modal';
  o.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="modal-h"><h3>${esc(title)}</h3><button class="icon-btn" aria-label="Close" onclick="closeModal()">${icon('x')}</button></div>${html}</div>`;
  o.addEventListener('mousedown', (e) => { if (e.target === o) closeModal(); });
  document.body.appendChild(o);
  const f = o.querySelector('input,select,textarea'); if (f) f.focus();
}
const closeModal = () => { const m = $('#modal'); if (m) m.remove(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

const initials = (n) => String(n || '?').replace(/^(Dr|Prof)\.?\s+/i, '').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const avatar = (n) => `<span class="avatar">${esc(initials(n))}</span>`;
function ago(iso) {
  if (!iso) return '—'; const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}
const label = (s) => String(s || '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const TONE = { resolved: 'ok', approved: 'ok', settled: 'ok', closed: 'ok', confirmed: 'ok', completed: 'ok', active: 'ok', great: 'ok', High: 'bad', reported: 'bad', declined: 'bad', rejected: 'bad', unwell: 'bad', low: 'warn', pending: 'warn', requested: 'warn', submitted: 'warn', under_review: 'warn', 'not enrolled': 'warn', Medium: 'warn', okay: 'info' };
const pill = (s) => `<span class="pill ${TONE[s] || 'info'}">${esc(label(s))}</span>`;
const MOODS = { great: '😄', okay: '🙂', low: '😔', unwell: '🤒' };
const empty = (t, d = '') => `<div class="empty"><b>${esc(t)}</b>${esc(d)}</div>`;

const PALETTE = ['#0A6F73', '#2A73C4', '#C98512', '#E5483A', '#7B5BC4', '#17794D'];
function bars(obj, fmt = label) {
  const e = Object.entries(obj || {}); if (!e.length) return empty('No data yet');
  const max = Math.max(...e.map((x) => x[1]), 1);
  return `<div class="bars">${e.map(([k, v]) => `<div class="bar"><span>${esc(fmt(k))}</span><i><u style="width:${(v / max) * 100}%"></u></i><b>${v}</b></div>`).join('')}</div>`;
}
function donut(obj, fmt = label) {
  const e = Object.entries(obj || {}).filter((x) => x[1] > 0), tot = e.reduce((a, x) => a + x[1], 0);
  if (!tot) return empty('No data yet');
  let off = 0; const R = 15.9;
  const segs = e.map(([k, v], i) => { const len = (v / tot) * 100; const s = `<circle cx="18" cy="18" r="${R}" fill="none" stroke="${PALETTE[i % 6]}" stroke-width="5" stroke-dasharray="${len} ${100 - len}" stroke-dashoffset="${-off}"/>`; off += len; return s; }).join('');
  return `<div class="donut"><svg viewBox="0 0 36 36" role="img" aria-label="Chart">${segs}</svg><div class="legend">${e.map(([k, v], i) => `<span style="--c:${PALETTE[i % 6]}">${esc(fmt(k))} <b>${v}</b></span>`).join('')}</div></div>`;
}
function table(cols, rows, { onclick } = {}) {
  if (!rows.length) return empty('Nothing here yet');
  return `<div class="tbl-wrap"><table><thead><tr>${cols.map((c) => `<th>${esc(c.h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr class="${onclick ? 'click' : ''}" ${onclick ? `onclick="${onclick}(${i})" tabindex="0" onkeydown="if(event.key==='Enter')${onclick}(${i})"` : ''}>${cols.map((c) => `<td>${c.f(r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const timeline = (items) => `<ul class="tl">${items.map((t, i) => `<li class="${i === items.length - 1 ? 'now' : 'done'}"><b>${esc(label(t.status))}</b><small>${esc(new Date(t.at).toLocaleString())}${t.by ? ' · ' + esc(t.by) : ''}${t.note ? ' · ' + esc(t.note) : ''}</small></li>`).join('')}</ul>`;

function checkAuth(role) {
  const u = getCurrentUser();
  if (!getToken() || !u) { location.href = '/pages/login.html'; return false; }
  if (role && u.role !== role) { location.href = `/pages/${u.role}-dashboard.html`; return false; }
  return true;
}

/* ---------- Shell ----------
   Shell.start({ role, title, nav:[{id,label,icon,badge?:()=>n,render:async(root)=>{}}] })  */
const Shell = {
  nav: [], cur: null,
  async start({ role, subtitle, nav }) {
    if (!checkAuth(role)) return;
    const u = getCurrentUser(), p = getCurrentProfile() || {};
    this.nav = nav; this.profile = p; this.role = role;
    document.body.innerHTML = `
    <div class="app">
      <aside class="side"><a class="brand" href="/"><span class="mark">${icon('shield')}</span>HostelCare</a>
        <nav aria-label="Main">${nav.map((n) => `<button class="nav-btn" data-id="${n.id}" onclick="Shell.go('${n.id}')">${icon(n.icon)}${esc(n.label)}<span class="dot" hidden></span></button>`).join('')}</nav>
        <div class="who">${avatar(p.name || u.email)}<div style="min-width:0"><strong>${esc(p.name || u.email)}</strong><small>${esc(subtitle(p))}</small></div></div>
      </aside>
      <div class="main">
        <header class="top"><h1><span id="pt"></span><span class="sub" id="ps"></span></h1>
          <button class="icon-btn" aria-label="Notices" onclick="Shell.notices()">${icon('bell')}<span class="dot" id="nBadge" hidden></span></button>
          <button class="icon-btn" aria-label="Switch theme" onclick="toggleTheme()">${icon('moon')}</button>
          <button class="icon-btn" aria-label="Log out" onclick="logout()">${icon('out')}</button></header>
        <main class="page" id="root"></main>
      </div>
      <nav class="tabbar" aria-label="Main">${nav.map((n) => `<button data-id="${n.id}" onclick="Shell.go('${n.id}')">${icon(n.icon)}${esc(n.short || n.label)}</button>`).join('')}</nav>
    </div>`;
    const first = location.hash.slice(1);
    this.go(nav.find((n) => n.id === first) ? first : nav[0].id);
    addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h !== this.cur && nav.find((n) => n.id === h)) this.go(h); });
    this.loadNotices();
    this.badges();
    setInterval(() => this.badges(), 20000);
  },
  async go(id) {
    this.cur = id; const n = this.nav.find((x) => x.id === id); location.hash = id;
    document.querySelectorAll('[data-id]').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
    $('#pt').textContent = n.title || n.label; $('#ps').textContent = n.sub || '';
    const root = $('#root'); root.classList.remove('enter'); root.innerHTML = '<div class="skel"></div><div class="skel" style="margin-top:14px"></div>';
    const hr = new Date().getHours(), first = String((this.profile || {}).name || '').replace(/^(Dr|Prof)\.?\s+/i, '').split(' ')[0];
    this.banner = `<section class="banner"><div><h2>${n === this.nav[0] ? (hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + (first ? ', ' + esc(first) : '') : esc(n.title || n.label)}</h2><p>${esc(n.sub || ({ student: 'Your safety and health, one tap away.', warden: 'Keep every student in your hostel safe.', teacher: 'Notice early when a student needs support.', doctor: 'Care for students, case by case.', admin: 'The whole campus at a glance.' }[this.role]))}</p></div><span class="chip">${new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span></section>`;
    scrollTo(0, 0);
    try { await n.render(root); root.insertAdjacentHTML('afterbegin', this.banner); root.classList.add('enter'); } catch (e) { root.innerHTML = `<div class="card">${empty('Could not load this page', e.message)}</div>`; }
  },
  refresh() { return this.go(this.cur); },
  async badges() {
    for (const n of this.nav) if (n.badge) { try { const c = await n.badge(); const d = $(`.nav-btn[data-id="${n.id}"] .dot`); if (d) { d.hidden = !c; d.textContent = c; } } catch (e) {} }
  },
  async loadNotices() { try { const r = await apiFetch('/care/notices'); this.notes = r.notices; const seen = +localStorage.getItem('hc_seen_notice') || 0; const fresh = r.notices.filter((n) => +new Date(n.at) > seen).length; const b = $('#nBadge'); b.hidden = !fresh; b.textContent = fresh; } catch (e) { this.notes = []; } },
  notices() {
    const list = (this.notes || []).map((n) => `<div class="notice ${n.urgent ? 'urgent' : ''}"><b>${esc(n.title)}</b><div>${esc(n.body)}</div><small>${esc(n.from)} (${esc(n.fromRole)}) · ${ago(n.at)}</small></div>`).join('');
    modal('Notices', list || empty('No notices yet', 'Announcements from your hostel and campus staff show up here.'));
    localStorage.setItem('hc_seen_notice', Date.now()); $('#nBadge').hidden = true;
  }
};

function noticeForm(onDone) {
  window._nd = onDone;
  modal('Send a notice', `<form onsubmit="sendNotice(event)">
    <div class="field"><label for="nt">Title</label><input id="nt" required maxlength="120" placeholder="Water supply off 2–4 pm"></div>
    <div class="field"><label for="nb">Message</label><textarea id="nb" rows="3" maxlength="600" placeholder="What should people know or do?"></textarea></div>
    <label class="row" style="margin-bottom:14px"><input type="checkbox" id="nu"> Mark as urgent</label>
    <div class="row"><button class="btn pri" type="submit">Send notice</button><button type="button" class="btn" onclick="closeModal()">Cancel</button></div></form>`);
}
async function sendNotice(e) {
  e.preventDefault();
  try { await post('/care/notices', { title: $('#nt').value, body: $('#nb').value, urgent: $('#nu').checked }); toast('Notice sent', 'success'); closeModal(); Shell.loadNotices(); if (window._nd) window._nd(); } catch (er) { toast(er.message, 'error'); }
}


/* ---------- installable app (PWA) ---------- */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window._installEvt = e; });
const telOf = (n) => String(n || '').replace(/[^+\d]/g, '');
