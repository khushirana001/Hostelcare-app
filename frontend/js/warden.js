let _rq = [], _stu = [];
Shell.start({
  role: 'warden', subtitle: (p) => `${p.hostelName || 'Hostel'} · ${p.block || ''}`,
  nav: [
    { id: 'alerts', label: 'Emergencies', short: 'Alerts', icon: 'alert', title: 'Emergencies', sub: 'Updates live, with a sound for new SOS alerts', render: alerts, badge: async () => { await loadEm(); return activeEm().length; } },
    { id: 'requests', label: 'Requests', icon: 'clip', title: 'Student requests', render: reqs, badge: async () => (await apiFetch('/care/requests')).requests.filter((r) => r.status === 'pending').length },
    { id: 'students', label: 'Students', icon: 'users', title: 'Students in your hostel', render: students },
    { id: 'notices', label: 'Notices', icon: 'bell', title: 'Notices', render: notices }
  ]
});
async function alerts(root) {
  await loadEm(); const a = activeEm(), done = _em.filter((e) => e.status === 'resolved');
  const high = a.filter((e) => e.priority === 'High').length;
  root.innerHTML = `<div class="kpis"><div class="kpi ${a.length ? 'warn' : ''}"><b>${a.length}</b><span>Active alerts</span></div><div class="kpi ${high ? 'warn' : ''}"><b>${high}</b><span>High priority</span></div><div class="kpi"><b>${done.length}</b><span>Resolved</span></div></div>
  ${a.length ? a.map((e) => emCard(e, true)).join('') : `<div class="card">${empty('All clear', 'New SOS alerts appear here instantly.')}</div>`}
  ${done.length ? `<div class="card"><div class="card-h"><h2>Resolved</h2></div><div class="list">${done.slice(0, 8).map((e) => `<div><div class="grow"><b>${esc(e.studentName)}</b><small>${esc(e.type)} · ${ago(e.createdAt)}</small></div>${pill('resolved')}</div>`).join('')}</div></div>` : ''}`;
}
async function reqs(root) {
  _rq = (await apiFetch('/care/requests')).requests;
  root.innerHTML = `<div class="card">${table([
    { h: 'Student', f: (r) => `<div class="cell-who">${avatar(r.studentName)}<div>${esc(r.studentName)}<span class="sub">${esc(r.hostelName || '')} ${esc(r.roomNo || '')}</span></div></div>` },
    { h: 'Request', f: (r) => `<b>${esc(r.kind)}</b><span class="sub">${esc(r.details)}</span>` }, { h: 'Sent', f: (r) => ago(r.at) },
    { h: 'Decision', f: (r) => r.status === 'pending' ? `<div class="row"><button class="btn pri sm" onclick="decide('${r.id}','approved')">Approve</button><button class="btn sm" onclick="decide('${r.id}','declined')">Decline</button><button class="btn sm ghost" onclick="decide('${r.id}','forwarded')">Forward</button></div>` : pill(r.status) }
  ], _rq)}</div>`;
}
async function decide(id, status) { try { await patch('/care/requests/' + id, { status }); toast('Request ' + status, 'success'); Shell.refresh(); Shell.badges(); } catch (e) { toast(e.message, 'error'); } }
async function students(root) {
  const mine = Shell.profile.hostelName;
  _stu = (await apiFetch('/profile/directory?role=student')).profiles;
  const draw = (q, all) => {
    const rows = _stu.filter((s) => (all || !mine || s.hostelName === mine) && JSON.stringify(s).toLowerCase().includes(q.toLowerCase()));
    $('#tb').innerHTML = table([{ h: 'Student', f: (s) => `<div class="cell-who">${avatar(s.name)}<div>${esc(s.name)}<span class="sub">${esc(s.rollNo)}</span></div></div>` }, { h: 'Hostel', f: (s) => esc(s.hostelName) }, { h: 'Room', f: (s) => esc(s.roomNo) + ' · ' + esc(s.floor) }, { h: 'Course', f: (s) => esc(s.course) }], rows);
  };
  root.innerHTML = `<div class="card"><div class="card-h"><input class="search" id="q" placeholder="Search students" aria-label="Search students"><div class="seg" id="sc"><button class="on" data-a="0">${esc(mine || 'My hostel')}</button><button data-a="1">All hostels</button></div></div><div id="tb"></div></div>`;
  let all = false; draw('', all);
  $('#q').oninput = (e) => draw(e.target.value, all);
  $('#sc').onclick = (e) => { if (!e.target.dataset.a) return; all = e.target.dataset.a === '1'; [...$('#sc').children].forEach((b) => b.classList.toggle('on', b === e.target)); draw($('#q').value, all); };
}
async function notices(root) {
  const n = (await apiFetch('/care/notices')).notices;
  root.innerHTML = `<div class="card"><div class="card-h"><h2>Sent and received</h2><button class="btn pri sm" onclick="noticeForm(()=>Shell.refresh())">${icon('plus')}New notice</button></div>${noticeList(n)}</div>`;
}
