const ROLES = {
  student: { label: 'Student', icon: 'home', sub: 'Your safety, health cover and hostel life in one place.', feats: ['One-press SOS that shares your room and live location', 'Daily check-ins and doctor appointments', 'Track insurance claims step by step'] },
  warden: { label: 'Warden', icon: 'alert', sub: 'See every alert and request in your hostel the moment it happens.', feats: ['Live emergency queue with dispatch and ambulance call', 'Approve escorts, medical leave and outpasses', 'Send notices to every student'] },
  teacher: { label: 'Teacher', icon: 'users', sub: 'Notice early when a student needs support.', feats: ['Wellbeing feed from student check-ins', 'Flag concerns to the warden or doctor', 'Share announcements with your block'] },
  doctor: { label: 'Doctor', icon: 'stetho', sub: 'Triage faster and keep every case on record.', feats: ['Emergency triage ordered by priority', 'Confirm or decline appointment requests', 'Move insurance claims through medical review'] },
  admin: { label: 'Admin', icon: 'chart', sub: 'The whole campus, readable at a glance.', feats: ['Full directory of students, wardens, teachers and doctors', 'Insurance, claims and hospital network control', 'Charts for incidents, moods and occupancy'] }
};
const FIELDS = {
  student: [['name', 'Full name'], ['course', 'Course'], ['rollNo', 'Roll no.'], ['section', 'Section'], ['hostelName', 'Hostel'], ['roomNo', 'Room no.'], ['floor', 'Floor']],
  warden: [['name', 'Full name'], ['hostelName', 'Hostel'], ['block', 'Block'], ['contact', 'Phone']],
  teacher: [['name', 'Full name'], ['department', 'Department'], ['designation', 'Designation'], ['assignedHostel', 'Block assigned']],
  doctor: [['name', 'Full name'], ['specialization', 'Specialization'], ['hospital', 'Clinic / hospital']],
  admin: [['name', 'Full name'], ['designation', 'Designation']]
};
let role = 'student', m = 'in';

$('#logoMark').innerHTML = icon('shield'); $('#themeBtn').innerHTML = icon('moon'); $('#eye').innerHTML = icon('eye');
$('#roles').innerHTML = Object.entries(ROLES).map(([id, r]) => `<button class="role" role="tab" data-r="${id}" onclick="pick('${id}')">${icon(r.icon)}${r.label}</button>`).join('');

function pick(id) {
  role = id; const r = ROLES[id];
  document.querySelectorAll('.role').forEach((b) => { b.classList.toggle('on', b.dataset.r === id); b.setAttribute('aria-selected', b.dataset.r === id); });
  $('#heroSub').textContent = r.sub;
  const f = $('#feat'); f.classList.remove('swap'); void f.offsetWidth; f.classList.add('swap');
  f.innerHTML = `<h2>What ${r.label === 'Admin' ? 'admins' : r.label.toLowerCase() + 's'} can do</h2><ul>${r.feats.map((x) => `<li>${icon('check')}<span>${esc(x)}</span></li>`).join('')}</ul>`;
  $('#badge').textContent = r.label + ' account';
  if (m === 'up') fields();
}
function fields() { $('#pf').innerHTML = FIELDS[role].map(([k, l]) => `<div class="field"><label for="p_${k}">${l}</label><input id="p_${k}" ${k === 'name' ? 'required' : ''}></div>`).join(''); }
function mode(x) {
  m = x; $('#tIn').classList.toggle('on', x === 'in'); $('#tUp').classList.toggle('on', x === 'up');
  $('#authTitle').textContent = x === 'in' ? 'Welcome back' : 'Create your account';
  $('#go').textContent = x === 'in' ? 'Sign in' : 'Create account';
  $('#extra').hidden = x === 'in'; $('#demoBtn').parentElement.hidden = x === 'up'; $('#meter').hidden = x === 'in'; $('#forgot').hidden = x === 'up';
  $('#pw').autocomplete = x === 'in' ? 'current-password' : 'new-password'; $('#err').classList.remove('show');
  if (x === 'up') { fields(); checkEmail(); } else $('#emHint').hidden = true;
}
function togglePw() { const i = $('#pw'); i.type = i.type === 'password' ? 'text' : 'password'; $('#eye').setAttribute('aria-label', i.type === 'password' ? 'Show password' : 'Hide password'); }
function demo() { $('#em').value = `${role}@hostelcare.edu`; $('#pw').value = 'password123'; $('#em').focus(); }
function fail(msg) { const e = $('#err'); e.textContent = msg; e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }

async function submitAuth(ev) {
  ev.preventDefault(); $('#err').classList.remove('show');
  const email = $('#em').value.trim(), password = $('#pw').value;
  if (!email || !password) return fail('Enter your email address and password.');
  if (m === 'up' && password.length < 6) return fail('Choose a password with at least 6 characters.');
  const b = $('#go'); b.disabled = true; const txt = b.textContent; b.textContent = 'Please wait…';
  try {
    let res;
    if (m === 'up') {
      const profile = {}; FIELDS[role].forEach(([k]) => { profile[k] = ($('#p_' + k) || {}).value || ''; });
      res = await post('/auth/register', { email, password, role, profile });
    } else {
      res = await post('/auth/login', { email, password });
      if (res.user.role !== role) toast(`This account is a ${res.user.role} account — opening that dashboard.`, 'info');
    }
    finish(res);
  } catch (e) {
    if (e.message && /^Did you mean /.test(e.message)) checkEmail();
    fail(e.message === 'Invalid email or password.' ? 'That email and password combination could not be verified. Check both and try again.' : (e instanceof TypeError ? 'Cannot reach the server. Start the backend with "npm start" in the backend folder.' : e.message));
    b.disabled = false; b.textContent = txt;
  }
}

// Already signed in? Go straight to the dashboard.
(function () { const u = getCurrentUser(); if (u && getToken()) location.replace(`/pages/${u.role}-dashboard.html`); })();
pick('student');
if (window.L) {
  const map = L.map('loginMap', { scrollWheelZoom: false }).setView([28.545, 77.1926], 15);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(map);
  L.marker([28.545, 77.1926]).addTo(map).bindPopup('<b>Campus</b><br>Hostels and medical centre').openPopup();
} else $('#loginMap').style.display = 'none';


/* ---------- Google sign-in ---------- */
let gId = '';
async function initGoogle() {
  try { gId = (await apiFetch('/auth/config')).googleClientId; } catch (e) {}
  if (!gId) return;
  const wait = setInterval(() => {
    if (!window.google || !google.accounts) return;
    clearInterval(wait);
    google.accounts.id.initialize({ client_id: gId, callback: onGoogle });
    google.accounts.id.renderButton($('#gBtn'), { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: 380 });
    $('#gFallback').hidden = true;
  }, 200);
}
function googleSetup() {
  modal('Set up Google sign-in', `<p>Google sign-in needs a free client ID from Google Cloud. It takes about five minutes:</p>
    <ol style="padding-left:20px;line-height:1.7"><li>Open <b>console.cloud.google.com</b> and create a project.</li><li>Go to <b>APIs &amp; Services → Credentials → Create credentials → OAuth client ID</b> (Web application).</li>
    <li>Under <b>Authorized JavaScript origins</b> add <code>http://localhost:4000</code>.</li><li>Paste the client ID into <code>backend/.env</code> as <code>GOOGLE_CLIENT_ID=…</code> and restart the server.</li></ol><button class="btn pri" onclick="closeModal()">Got it</button>`);
}
let gCred = '';
async function onGoogle(resp) {
  gCred = resp.credential;
  try {
    const res = await post('/auth/google', { credential: gCred });
    if (res.needsProfile) return googleProfile(res);
    finish(res);
  } catch (e) { fail(e.message); }
}
function googleProfile(g) {
  modal('One more step', `<p>Welcome${g.name ? ', ' + esc(g.name) : ''}. Tell us your role to finish creating your account for <b>${esc(g.email)}</b>.</p>
    <form onsubmit="gFinish(event,'${esc(g.name)}')"><div class="field"><label for="gr">I am a</label><select id="gr" onchange="gFields()">${Object.entries(ROLES).map(([k, r]) => `<option value="${k}">${r.label}</option>`).join('')}</select></div>
    <div class="two" id="gf"></div><button class="btn pri" type="submit">Create account</button></form>`);
  gFields();
}
function gFields() { const r = $('#gr').value; $('#gf').innerHTML = FIELDS[r].filter(([k]) => k !== 'name').map(([k, l]) => `<div class="field"><label for="g_${k}">${l}</label><input id="g_${k}"></div>`).join(''); }
async function gFinish(e, name) {
  e.preventDefault(); const role = $('#gr').value, profile = { name };
  FIELDS[role].forEach(([k]) => { const el = $('#g_' + k); if (el) profile[k] = el.value; });
  try { finish(await post('/auth/google', { credential: gCred, role, profile })); } catch (er) { toast(er.message, 'error'); }
}
function finish(res) { setSession(res.token, res.user, res.profile); location.href = `/pages/${res.user.role}-dashboard.html`; }

/* ---------- Forgot password ---------- */
function forgot(ev) {
  ev.preventDefault();
  modal('Reset your password', `<form onsubmit="sendCode(event)"><p style="margin-top:0">Enter your account email. We generate a 6-digit code that is valid for 10 minutes.</p>
    <div class="field"><label for="fe">Email address</label><input id="fe" type="email" required value="${esc($('#em').value)}"></div><button class="btn pri" type="submit">Send reset code</button></form>`);
}
async function sendCode(e) {
  e.preventDefault(); const email = $('#fe').value.trim();
  let sent;
  try { sent = await post('/auth/forgot', { email }); } catch (er) { return toast(er.message, 'error'); }
  const where = sent.delivery === 'console' ? 'The code is shown in the server terminal (the window running <code>npm start</code>) because no email service is connected yet.' : sent.delivery === 'failed' ? 'We could not send the email right now. Ask an administrator, or try again in a minute.' : `If <b>${esc(email)}</b> has an account, a 6-digit code is on its way. Check your inbox and spam folder.`;
  modal('Enter your code', `<form onsubmit="doReset(event,'${esc(email)}')"><p style="margin-top:0">${where}</p>
    <div class="field"><label for="rc">6-digit code</label><input id="rc" inputmode="numeric" maxlength="6" required></div><div class="field"><label for="rp">New password</label><input id="rp" type="password" minlength="6" required autocomplete="new-password"></div><button class="btn pri" type="submit">Set new password</button></form>`);
}
async function doReset(e, email) {
  e.preventDefault();
  try { await post('/auth/reset', { email, code: $('#rc').value, password: $('#rp').value }); closeModal(); $('#em').value = email; $('#pw').value = ''; toast('Password updated. Sign in with the new one.', 'success'); $('#pw').focus(); } catch (er) { toast(er.message, 'error'); }
}

/* ---------- Caps Lock + password strength ---------- */
$('#pw').addEventListener('keyup', (e) => { $('#caps').hidden = !(e.getModifierState && e.getModifierState('CapsLock')); });
$('#pw').addEventListener('input', () => {
  const v = $('#pw').value; let n = 0;
  if (v.length >= 8) n++; if (/[a-z]/.test(v) && /[A-Z]/.test(v)) n++; if (/\d/.test(v)) n++; if (/[^A-Za-z0-9]/.test(v)) n++;
  const cols = ['#F0524B', '#F0524B', '#E9A23B', '#7BC26B', '#17794D'], names = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];
  document.querySelectorAll('#meter i').forEach((b, i) => { b.style.background = i < n ? cols[n] : ''; });
  $('#meterTxt').textContent = v ? names[n] : ''; $('#meterTxt').style.color = cols[n];
});
initGoogle();


/* ---------- Live email check (sign-up only) ---------- */
let emTimer, emSeq = 0;
function showHint(text, tone, suggestion) {
  const h = $('#emHint'); h.hidden = false; h.className = 'hint ' + tone;
  h.innerHTML = esc(text) + (suggestion ? ` <button type="button" onclick="useEmail('${esc(suggestion)}')">Use ${esc(suggestion)}</button>` : '');
}
function useEmail(v) { $('#em').value = v; checkEmail(); $('#pw').focus(); }
async function checkEmail() {
  const h = $('#emHint'), v = $('#em').value.trim();
  if (m !== 'up' || !v) { h.hidden = true; return; }
  if (!v.includes('@')) { h.hidden = true; return; } // don't nag while they are still typing the name
  const my = ++emSeq; showHint('Checking this email…', 'wait');
  try {
    const r = await post('/email/validate', { email: v });
    if (my !== emSeq) return;
    if (r.valid) showHint(r.warning ? 'Email format looks right. ' + r.warning : 'This email looks good.', r.warning ? 'wait' : 'ok');
    else showHint(r.message, 'bad', r.suggestion);
  } catch (e) { if (my === emSeq) h.hidden = true; } // server unreachable: stay quiet, submit shows the real error
}
$('#em').addEventListener('input', () => { clearTimeout(emTimer); emTimer = setTimeout(checkEmail, 600); });
$('#em').addEventListener('blur', checkEmail);
