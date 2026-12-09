/* HostelCare live layer. Loaded on every dashboard after api.js.
   - Live updates (Server-Sent Events) with sound, desktop notifications and a "Live" indicator
   - Account page for every role (details, medical card, password, preferences)
   - Quick jump (Ctrl+K), offline notice
   It wraps Shell.start so no role file needs to know about it. */
(function () {
  const pref = (k, d) => { const v = localStorage.getItem('hc_' + k); return v == null ? d : v === 'on'; };
  const setPref = (k, on) => localStorage.setItem('hc_' + k, on ? 'on' : 'off');
  const myId = () => (getCurrentUser() || {}).id;

  /* ---------- sound (Web Audio, no files) ---------- */
  const Sound = {
    ctx: null,
    unlock() { try { this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)(); if (this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) { /* no audio */ } },
    play(kind) {
      if (!pref('sound', true)) return;
      this.unlock(); if (!this.ctx) return;
      const seq = kind === 'alarm' ? [[988, .16], [740, .16], [988, .16], [740, .16], [988, .3]] : [[660, .12], [880, .2]];
      let t = this.ctx.currentTime + .02;
      seq.forEach(([f, d]) => {
        const o = this.ctx.createOscillator(), g = this.ctx.createGain();
        o.type = kind === 'alarm' ? 'square' : 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(kind === 'alarm' ? .09 : .14, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
        o.connect(g); g.connect(this.ctx.destination); o.start(t); o.stop(t + d + .02); t += d + .05;
      });
    }
  };
  // Browsers only allow sound after the person has touched the page once.
  ['pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, () => Sound.unlock(), { once: true, passive: true }));

  /* ---------- what each event says, and which pages should quietly redraw ---------- */
  const describe = (type, d) => {
    const me = d.by === myId(), mine = getCurrentUser().role === 'student';
    switch (type) {
      case 'sos_new': return me ? null : { msg: `🚨 SOS from ${d.studentName} (${[d.hostelName, d.roomNo].filter(Boolean).join(' ')}): ${d.type}`, kind: 'error', sound: 'alarm', hard: true };
      case 'sos_update':
        if (mine) return me ? null : { msg: d.status === 'resolved' ? 'Your alert is closed.' : `Help update: ${label(d.status)}`, kind: d.status === 'resolved' ? 'success' : 'info', sound: 'chime' };
        return me ? null : { msg: d.cancelled ? `${d.studentName} marked themselves safe.` : `${d.studentName}: ${label(d.status)}`, kind: 'info', sound: d.cancelled ? 'chime' : null };
      case 'notice_new': return me ? null : { msg: `${d.urgent ? '⚠ Urgent notice' : 'New notice'}: ${d.title}`, kind: d.urgent ? 'error' : 'info', sound: d.urgent ? 'alarm' : 'chime', hard: d.urgent };
      case 'appointment_new': return me ? null : { msg: `New appointment request from ${d.studentName}`, kind: 'info', sound: 'chime' };
      case 'appointment_update': return me ? null : { msg: `Your appointment was ${d.status}${d.doctor ? ' by ' + d.doctor : ''}`, kind: d.status === 'declined' ? 'error' : 'success', sound: 'chime' };
      case 'request_new': return me ? null : { msg: `${d.studentName} sent a ${String(d.kind).toLowerCase()} request`, kind: 'info', sound: 'chime' };
      case 'request_update': return me ? null : { msg: `Your ${String(d.kind).toLowerCase()} request was ${d.status}`, kind: d.status === 'declined' ? 'error' : 'success', sound: 'chime' };
    }
    return null;
  };
  const EVENTS = ['sos_new', 'sos_update', 'notice_new', 'appointment_new', 'appointment_update', 'request_new', 'request_update'];
  const REDRAW = {
    student: { home: ['sos_update', 'appointment_update', 'request_update'], health: ['appointment_update'], requests: ['request_update'] },
    warden: { alerts: ['sos_new', 'sos_update'], requests: ['request_new'] },
    doctor: { triage: ['sos_new', 'sos_update'], appointments: ['appointment_new'] },
    admin: { overview: ['sos_new', 'sos_update', 'request_new', 'appointment_new'], cases: ['sos_new', 'sos_update'] }
  };

  /* ---------- desktop notification + tab title ---------- */
  const baseTitle = document.title;
  function desktop(msg) {
    if (!document.hidden) return;
    document.title = '● ' + msg.slice(0, 40);
    if (pref('notify', false) && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('HostelCare', { body: msg, icon: '/icons/icon-192.png', tag: 'hc-live' }); } catch (e) { /* ignore */ }
    }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { document.title = baseTitle; Shell.badges(); } });

  /* ---------- live connection ---------- */
  let es = null, timer = null;
  function setLive(on) {
    const d = $('#liveDot'); if (!d) return;
    d.classList.toggle('on', on); d.querySelector('span').textContent = on ? 'Live' : 'Reconnecting…';
    d.title = on ? 'Live updates are on' : 'Trying to reconnect to the server';
  }
  async function connect(attempt = 0) {
    clearTimeout(timer);
    const retry = () => { setLive(false); timer = setTimeout(() => connect(attempt + 1), Math.min(30000, 1000 * 2 ** attempt)); };
    try {
      const { ticket } = await post('/events/ticket', {});
      if (es) es.close();
      es = new EventSource(API_BASE + '/events?ticket=' + ticket);
      es.addEventListener('hello', () => { setLive(true); if (attempt > 0) { Shell.badges(); Shell.softRefresh(); } attempt = 0; });
      EVENTS.forEach((t) => es.addEventListener(t, (e) => onEvent(t, JSON.parse(e.data))));
      es.onerror = () => { es.close(); retry(); }; // tickets are single use, so reconnect with a fresh one
    } catch (e) { retry(); }
  }
  function onEvent(type, d) {
    const say = describe(type, d);
    if (say) {
      toast(say.msg, say.kind);
      if (say.sound) Sound.play(say.sound);
      if (say.hard || document.hidden) desktop(say.msg);
    }
    if (type === 'notice_new') Shell.loadNotices();
    Shell.badges();
    const r = (REDRAW[Shell.role] || {})[Shell.cur];
    if (r && r.includes(type)) Shell.softRefresh();
  }

  /* Redraw the current page without the loading skeleton or scroll jump. Skipped while someone is typing in it. */
  let rd = null;
  Shell.softRefresh = function () {
    clearTimeout(rd);
    rd = setTimeout(async () => {
      const a = document.activeElement, root = $('#root'), n = this.nav.find((x) => x.id === this.cur);
      if (!root || !n || ($('#modal')) || (a && root.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
      const y = scrollY; root.classList.remove('enter');
      try { await n.render(root); root.insertAdjacentHTML('afterbegin', this.banner); scrollTo(0, y); } catch (e) { /* keep what is on screen */ }
    }, 350);
  };

  /* ---------- quick jump (Ctrl+K) ---------- */
  Shell.palette = function () {
    const items = [...this.nav.map((n) => ({ label: 'Go to ' + (n.title || n.label), run: () => this.go(n.id) })),
      { label: 'Open notices', run: () => this.notices() }, { label: 'Switch light / dark theme', run: toggleTheme }, { label: 'Log out', run: logout }];
    modal('Quick jump', `<input id="pq" class="search" style="width:100%" placeholder="Where do you want to go?" autocomplete="off" aria-label="Quick jump"><div id="pl" class="pal" role="listbox"></div><small style="color:var(--muted)">↑ ↓ to move · Enter to open · Esc to close</small>`);
    let sel = 0, shown = items;
    const draw = () => { $('#pl').innerHTML = shown.length ? shown.map((it, i) => `<button type="button" role="option" aria-selected="${i === sel}" class="${i === sel ? 'on' : ''}" data-i="${i}">${esc(it.label)}</button>`).join('') : empty('No match'); };
    const q = $('#pq');
    q.oninput = () => { const t = q.value.toLowerCase(); shown = items.filter((i) => i.label.toLowerCase().includes(t)); sel = 0; draw(); };
    q.onkeydown = (e) => {
      if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, shown.length - 1); draw(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
      else if (e.key === 'Enter' && shown[sel]) { const it = shown[sel]; closeModal(); it.run(); }
    };
    $('#pl').onclick = (e) => { const b = e.target.closest('button'); if (b) { const it = shown[+b.dataset.i]; closeModal(); it.run(); } };
    draw();
  };
  addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && getToken()) { e.preventDefault(); Shell.palette(); } });

  /* ---------- offline notice ---------- */
  function offline() {
    if ($('#offline')) return;
    const n = localStorage.getItem('hc_amb') || '112';
    document.body.insertAdjacentHTML('afterbegin', `<div id="offline" role="alert">You are offline, so changes cannot be saved. In an emergency call <a href="tel:${esc(telOf(n))}">${esc(n)}</a>.</div>`);
    setLive(false);
  }
  addEventListener('offline', offline);
  addEventListener('online', () => { const o = $('#offline'); if (o) o.remove(); toast('Back online', 'success'); connect(); Shell.badges(); Shell.softRefresh(); });

  /* ---------- Account page (all roles) ---------- */
  const ACC = {
    student: [['name', 'Full name'], ['course', 'Course'], ['rollNo', 'Roll number'], ['section', 'Section'], ['hostelName', 'Hostel'], ['roomNo', 'Room number'], ['floor', 'Floor']],
    warden: [['name', 'Full name'], ['hostelName', 'Hostel'], ['block', 'Block'], ['contact', 'Phone number']],
    teacher: [['name', 'Full name'], ['department', 'Department'], ['designation', 'Designation'], ['assignedHostel', 'Assigned hostel']],
    admin: [['name', 'Full name'], ['designation', 'Designation']],
    doctor: [['name', 'Full name'], ['specialization', 'Speciality'], ['hospital', 'Clinic / hospital']]
  };
  const BLOOD = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Not sure'];
  const MED = [['allergies', 'Allergies', 'e.g. Penicillin, peanuts'], ['conditions', 'Medical conditions', 'e.g. Asthma, diabetes'], ['medications', 'Regular medicines', 'e.g. Inhaler as needed'], ['emergencyContactName', 'Emergency contact name', 'e.g. Mum'], ['emergencyContactPhone', 'Emergency contact phone', '+91 98765 43210']];
  const PHONE = /^[+()\d\s-]{7,20}$/;

  async function saveFields(keys, okMsg) {
    const body = {}; keys.forEach((k) => { const el = $('#ac_' + k); if (el) body[k] = el.value.trim(); });
    if (keys.includes('name') && !body.name) return toast('Name cannot be empty.', 'error');
    for (const k of ['emergencyContactPhone', 'contact']) if (body[k] && !PHONE.test(body[k])) return toast('That phone number does not look right.', 'error');
    try {
      await apiFetch('/profile', { method: 'PUT', body: JSON.stringify(body) });
      const fresh = (await apiFetch('/profile')).profile;
      setSession(getToken(), getCurrentUser(), fresh); Shell.profile = fresh;
      const w = $('.who strong'); if (w) w.textContent = fresh.name || '';
      toast(okMsg, 'success');
    } catch (e) { toast(e.message, 'error'); }
  }
  window.saveDetails = (e) => { e.preventDefault(); saveFields(ACC[Shell.role].map((f) => f[0]), 'Details saved'); };
  window.saveMedical = (e) => { e.preventDefault(); saveFields(['bloodGroup', ...MED.map((f) => f[0])], 'Medical card saved'); };
  window.savePassword = async (e) => {
    e.preventDefault();
    const cur = $('#pw_cur').value, nw = $('#pw_new').value;
    if (nw !== $('#pw_new2').value) return toast('The two new passwords do not match.', 'error');
    try { await post('/auth/change-password', { currentPassword: cur, newPassword: nw }); e.target.reset(); toast('Password changed', 'success'); } catch (er) { toast(er.message, 'error'); }
  };
  window.togglePref = async (k, el) => {
    if (k === 'notify' && el.checked) {
      if (!('Notification' in window)) { el.checked = false; return toast('This browser does not support desktop notifications.', 'error'); }
      const r = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (r !== 'granted') { el.checked = false; setPref('notify', false); return toast('Notifications are blocked. Allow them in your browser\'s site settings.', 'error'); }
    }
    if (k === 'dark') { toggleTheme(); return; }
    setPref(k, el.checked);
    if (k === 'sound' && el.checked) Sound.play('chime');
  };
  window.installApp = async () => { const e = window._installEvt; if (!e) return; e.prompt(); await e.userChoice; window._installEvt = null; Shell.softRefresh(); };
  window.testSound = () => Sound.play('alarm');

  const sw = (id, on, title, desc, extra = '') => `<div class="pref"><div class="grow"><b>${title}</b><small>${desc}</small></div>${extra}<label class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} aria-label="${esc(title)}" onchange="togglePref('${id.replace('pf_', '')}',this)"><i></i></label></div>`;

  async function accountPage(root) {
    const u = getCurrentUser(), p = (await apiFetch('/profile')).profile || {}, role = Shell.role;
    const f = (k, l, ph = '', t = 'text') => `<div class="field"><label for="ac_${k}">${l}</label><input id="ac_${k}" type="${t}" value="${esc(p[k] || '')}" placeholder="${esc(ph)}" maxlength="300"></div>`;
    const medical = role !== 'student' ? '' : `<div class="card"><div class="card-h"><h2>Medical card</h2><p>Optional, but it can save time in an emergency</p></div>
      <p style="margin-top:0;color:var(--muted)">When you send an SOS, your warden and the doctor see this card with the alert. Nobody else sees it.</p>
      <form onsubmit="saveMedical(event)"><div class="grid g2"><div class="field"><label for="ac_bloodGroup">Blood group</label><select id="ac_bloodGroup">${BLOOD.map((b) => `<option value="${b}" ${p.bloodGroup === b ? 'selected' : ''}>${b || 'Select'}</option>`).join('')}</select></div>
      ${MED.map(([k, l, ph]) => f(k, l, ph, k.endsWith('Phone') ? 'tel' : 'text')).join('')}</div><button class="btn pri" type="submit">Save medical card</button></form></div>`;
    root.innerHTML = `<div class="card"><div class="row" style="gap:16px;flex-wrap:nowrap">${avatar(p.name || u.email)}<div style="min-width:0"><b style="font-size:1.1rem">${esc(p.name || u.email)}</b><div style="color:var(--muted)">${esc(u.email)}</div></div><span class="pill info" style="margin-left:auto">${esc(label(role))}</span></div></div>
    <div class="card"><div class="card-h"><h2>Your details</h2></div><form onsubmit="saveDetails(event)"><div class="grid g2">${ACC[role].map(([k, l]) => f(k, l, '', k === 'contact' ? 'tel' : 'text')).join('')}</div><button class="btn pri" type="submit">Save details</button></form></div>
    ${medical}
    <div class="card"><div class="card-h"><h2>Preferences</h2></div>
      ${sw('pf_sound', pref('sound', true), 'Alert sounds', 'Plays a tone when something needs your attention. Tap anywhere on the page once after opening it so the browser allows sound.', '<button class="btn sm" type="button" onclick="testSound()">Test</button>')}
      ${sw('pf_notify', pref('notify', false) && 'Notification' in window && Notification.permission === 'granted', 'Desktop notifications', 'Get a pop-up when this tab is in the background.')}
      ${sw('pf_dark', document.documentElement.dataset.theme === 'dark', 'Dark mode', 'Easier on the eyes at night.')}
      <div class="pref"><div class="grow"><b>Install on this device</b><small>${window._installEvt ? 'Add HostelCare to your home screen or desktop and open it like an app.' : 'In your browser menu choose "Install app" or "Add to Home screen".'}</small></div>${window._installEvt ? '<button class="btn sm pri" type="button" onclick="installApp()">Install</button>' : ''}</div></div>
    <div class="card"><div class="card-h"><h2>Change password</h2></div><form onsubmit="savePassword(event)" autocomplete="off"><div class="grid g2">
      <div class="field"><label for="pw_cur">Current password</label><input id="pw_cur" type="password" autocomplete="current-password"></div><span></span>
      <div class="field"><label for="pw_new">New password</label><input id="pw_new" type="password" minlength="6" required autocomplete="new-password"></div>
      <div class="field"><label for="pw_new2">Repeat new password</label><input id="pw_new2" type="password" minlength="6" required autocomplete="new-password"></div></div>
      <button class="btn pri" type="submit">Change password</button></form></div>
    <div class="card"><div class="row"><button class="btn" type="button" onclick="logout()">${icon('out')}Log out</button><small style="color:var(--muted)">Tip: press Ctrl + K anywhere to jump to any page.</small></div></div>`;
  }

  /* ---------- hook into Shell.start ---------- */
  const start = Shell.start.bind(Shell);
  Shell.start = async function (cfg) {
    cfg.nav = [...cfg.nav, { id: 'account', label: 'Account', short: 'Account', icon: 'user', title: 'Account and settings', sub: 'Your details, medical card and preferences', render: accountPage }];
    await start(cfg);
    const top = $('.top'); if (!top) return; // not signed in: Shell.start redirected
    const bell = top.querySelector('[aria-label="Notices"]');
    bell.insertAdjacentHTML('beforebegin', `<span class="live" id="liveDot" role="status" title="Connecting…"><i></i><span>Connecting…</span></span><button class="icon-btn" aria-label="Quick jump (Ctrl+K)" title="Quick jump (Ctrl+K)" onclick="Shell.palette()">${icon('search')}</button>`);
    const who = $('.who'); who.tabIndex = 0; who.setAttribute('role', 'button'); who.setAttribute('aria-label', 'Open your account'); who.style.cursor = 'pointer';
    who.onclick = () => this.go('account'); who.onkeydown = (e) => { if (e.key === 'Enter') this.go('account'); };
    if (!navigator.onLine) offline();
    connect();
  };
})();
