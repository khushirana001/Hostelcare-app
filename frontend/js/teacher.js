Shell.start({
  role: 'teacher', subtitle: (p) => `${p.designation || 'Teacher'} · ${p.department || ''}`,
  nav: [
    { id: 'wellbeing', label: 'Wellbeing', icon: 'heart', title: 'Student wellbeing', sub: 'From daily check-ins', render: wellbeing },
    { id: 'students', label: 'Students', icon: 'users', title: 'Students', render: students },
    { id: 'notices', label: 'Notices', icon: 'bell', title: 'Notices', render: notices }
  ]
});
async function wellbeing(root) {
  const ch = (await apiFetch('/care/checkins')).checkins, moods = {};
  ch.forEach((c) => { moods[c.mood] = (moods[c.mood] || 0) + 1; });
  const concern = ch.filter((c) => ['low', 'unwell'].includes(c.mood));
  root.innerHTML = `<div class="kpis"><div class="kpi"><b>${ch.length}</b><span>Check-ins</span></div><div class="kpi ${concern.length ? 'warn' : ''}"><b>${concern.length}</b><span>Need a closer look</span></div></div>
  <div class="grid g23"><div class="card"><div class="card-h"><h2>Students who feel low or unwell</h2><button class="btn sm" onclick="flag()">${icon('alert')}Raise a concern</button></div>${concern.length ? wellbeingFeed(concern) : empty('No concerns right now', 'Check-ins that report low or unwell appear here.')}</div>
  <div class="card"><div class="card-h"><h2>Class mood</h2></div>${donut(moods)}</div></div>`;
}
async function students(root) {
  const s = (await apiFetch('/profile/directory?role=student')).profiles;
  root.innerHTML = `<div class="card">${table([{ h: 'Student', f: (x) => `<div class="cell-who">${avatar(x.name)}<div>${esc(x.name)}<span class="sub">${esc(x.rollNo)}</span></div></div>` }, { h: 'Course', f: (x) => esc(x.course) + ' · ' + esc(x.section) }, { h: 'Hostel', f: (x) => esc(x.hostelName) + ' ' + esc(x.roomNo) }, { h: '', f: (x) => `<button class="btn sm" onclick="flag('${esc(x.name)}')">Raise a concern</button>` }], s)}</div>`;
}
function flag(name = '') {
  modal('Raise a concern', `<form onsubmit="sendFlag(event)"><div class="field"><label for="cn">Student</label><input id="cn" required value="${esc(name)}"></div><div class="field"><label for="cw">What have you noticed?</label><textarea id="cw" rows="3" required></textarea></div><p style="color:var(--muted);margin-top:0">Wardens and doctors see this as an urgent notice.</p><button class="btn pri" type="submit">Send to wardens and doctors</button></form>`);
}
async function sendFlag(e) { e.preventDefault(); try { await post('/care/notices', { title: 'Concern: ' + $('#cn').value, body: $('#cw').value, urgent: true, audience: 'staff' }); closeModal(); toast('Concern sent', 'success'); } catch (er) { toast(er.message, 'error'); } }
async function notices(root) {
  const n = (await apiFetch('/care/notices')).notices;
  root.innerHTML = `<div class="card"><div class="card-h"><h2>Notices</h2><button class="btn pri sm" onclick="noticeForm(()=>Shell.refresh())">${icon('plus')}New notice</button></div>${noticeList(n)}</div>`;
}
