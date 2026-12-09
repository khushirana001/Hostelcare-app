let _people = [], _view = [], _role = 'student', _dr = [], _dbName = 'users', _dbRows = [];
const ROLE_LABEL = { student: 'Students', warden: 'Wardens', teacher: 'Teachers', doctor: 'Doctors', admin: 'Admins' };
const DETAIL = {
  student: [['course', 'Course'], ['rollNo', 'Roll no.'], ['section', 'Section'], ['hostelName', 'Hostel'], ['roomNo', 'Room'], ['floor', 'Floor']],
  warden: [['hostelName', 'Hostel'], ['block', 'Block'], ['contact', 'Phone']],
  teacher: [['department', 'Department'], ['designation', 'Designation'], ['assignedHostel', 'Block assigned']],
  doctor: [['specialization', 'Specialization'], ['hospital', 'Clinic / hospital']],
  admin: [['designation', 'Designation']]
};

Shell.start({
  role: 'admin', subtitle: (p) => p.designation || 'College administrator',
  nav: [
    { id: 'overview', label: 'Overview', icon: 'chart', title: 'Campus overview', render: overview },
    { id: 'people', label: 'People', icon: 'users', title: 'People directory', sub: 'Students, wardens, teachers and doctors', render: people },
    { id: 'cases', label: 'Emergencies & claims', short: 'Cases', icon: 'alert', title: 'Emergencies and claims', render: cases },
    { id: 'insurance', label: 'Insurance network', short: 'Network', icon: 'hosp', title: 'Insurance and hospital network', render: network },
    { id: 'notices', label: 'Notices', icon: 'bell', title: 'Notices', render: notices },
    { id: 'doctors', label: 'Doctors', icon: 'stetho', title: 'Doctor directory', sub: 'Who students can find and book', render: doctorsAdmin },
    { id: 'database', label: 'Database', icon: 'inbox', title: 'Backend data', sub: 'Everything stored on the server', render: database }
  ]
});

function trend(days) {
  const max = Math.max(...days.map((d) => d.count), 1);
  return `<div class="trend" role="img" aria-label="SOS alerts per day for the last 14 days">${days.map((d) => `<div title="${esc(d.label)}: ${d.count}"><b>${d.count || ''}</b><i style="height:${d.count ? Math.max((d.count / max) * 100, 10) : 2}%"></i><small>${esc(d.label.split(' ')[0])}</small></div>`).join('')}</div>`;
}
async function overview(root) {
  const [pp, st, ov] = await Promise.all([apiFetch('/admin/people'), apiFetch('/admin/stats'), apiFetch('/insurance/overview')]);
  const c = pp.counts;
  root.innerHTML = `<div class="kpis">${['student', 'warden', 'teacher', 'doctor'].map((r) => `<div class="kpi" style="cursor:pointer" onclick="_role='${r}';Shell.go('people')"><b>${c[r] || 0}</b><span>${ROLE_LABEL[r]}</span></div>`).join('')}
    <div class="kpi ${ov.pendingClaims ? 'warn' : ''}"><b>${ov.pendingClaims}</b><span>Open claims</span></div><div class="kpi"><b>${ov.pendingEnrollment}</b><span>Not yet insured</span></div>
    <div class="kpi ${st.activeEmergencies ? 'warn' : ''}"><b>${st.activeEmergencies}</b><span>Active SOS</span></div>
    <div class="kpi" title="Average time from SOS to first responder action"><b>${st.avgResponseMinutes == null ? '—' : st.avgResponseMinutes < 1 ? '< 1 min' : st.avgResponseMinutes + ' min'}</b><span>Avg response</span></div></div>
  <div class="grid g2"><div class="card"><div class="card-h"><h2>Students per hostel</h2></div>${bars(st.studentsByHostel, (x) => x)}</div>
    <div class="card"><div class="card-h"><h2>Emergencies by type</h2></div>${donut(st.emergenciesByType, (x) => x)}</div>
    <div class="card"><div class="card-h"><h2>Student mood</h2><p>From daily check-ins</p></div>${donut(st.moods)}</div>
    <div class="card"><div class="card-h"><h2>Claims by stage</h2></div>${bars(st.claimsByStatus)}</div></div>
  <div class="grid g2"><div class="card"><div class="card-h"><h2>SOS alerts, last 14 days</h2><p>${st.emergenciesLast14.reduce((a, d) => a + d.count, 0)} total</p></div>${trend(st.emergenciesLast14)}</div>
    <div class="card"><div class="card-h"><h2>Recent activity</h2><button class="btn sm" onclick="_dbName='activity';Shell.go('database')">See all</button></div>${st.recentActivity.length ? `<div class="list">${st.recentActivity.map((a) => `<div><div class="grow"><b>${esc(a.action)}</b><small>${esc(a.actor)}${a.role ? ' · ' + esc(a.role) : ''}</small></div><span class="${a.ok ? '' : 'pill bad'}"><small>${ago(a.at)}</small></span></div>`).join('')}</div>` : empty('No activity yet', 'Changes made in the app are listed here.')}</div></div>
  <div class="card"><div class="card-h"><h2>Waiting on staff</h2></div><div class="row"><span class="pill warn">${st.openRequests} warden requests</span><span class="pill warn">${st.openAppointments} appointment requests</span><span class="pill ${(st.emergenciesByStatus.reported || 0) ? 'bad' : 'ok'}">${st.emergenciesByStatus.reported || 0} unanswered SOS</span></div></div>`;
}

async function people(root) {
  const r = await apiFetch('/admin/people'); _people = r.people;
  root.innerHTML = `<div class="card"><div class="card-h">
    <div class="seg" id="rs">${Object.keys(ROLE_LABEL).map((k) => `<button data-r="${k}" class="${k === _role ? 'on' : ''}">${ROLE_LABEL[k]} <small>${r.counts[k] || 0}</small></button>`).join('')}</div>
    <input class="search" id="q" placeholder="Search name, email, room…" aria-label="Search people" style="margin-left:auto"></div><div id="tb"></div></div>`;
  const draw = () => {
    const q = $('#q').value.toLowerCase();
    _view = _people.filter((p) => p.role === _role && JSON.stringify(p).toLowerCase().includes(q));
    const cols = [{ h: 'Name', f: (p) => `<div class="cell-who">${avatar(p.name)}<div>${esc(p.name)}<span class="sub">${esc(p.email)}</span></div></div>` }];
    if (_role === 'student') cols.push({ h: 'Course', f: (p) => esc(p.course) + '<span class="sub">' + esc(p.rollNo) + '</span>' }, { h: 'Hostel / room', f: (p) => esc(p.hostelName) + ' · ' + esc(p.roomNo) }, { h: 'Insurance', f: (p) => pill(p.insurance) }, { h: 'Mood', f: (p) => p.lastMood ? MOODS[p.lastMood] + ' ' + label(p.lastMood) : '—' });
    else cols.push(...DETAIL[_role].map(([k, h]) => ({ h, f: (p) => esc(p[k] || '—') })));
    cols.push({ h: 'Joined', f: (p) => (p.joined ? ago(p.joined) : '—') });
    $('#tb').innerHTML = table(cols, _view, { onclick: 'person' });
  };
  $('#q').oninput = draw;
  $('#rs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; _role = b.dataset.r; [...$('#rs').children].forEach((x) => x.classList.toggle('on', x === b)); draw(); };
  draw();
}
function person(i) {
  const p = _view[i], me = getCurrentUser().id === p.id;
  const rows = [['Email', p.email], ['Role', label(p.role)], ...DETAIL[p.role].map(([k, l]) => [l, p[k]]), ['Joined', p.joined ? new Date(p.joined).toLocaleDateString() : 'Before tracking began']];
  if (p.role === 'student') rows.push(['Insurance', label(p.insurance)], ['Claims filed', p.claims], ['Emergencies', p.emergencies], ['Latest mood', p.lastMood ? label(p.lastMood) : 'No check-ins']);
  modal(p.name, `<div class="cell-who" style="margin-bottom:14px">${avatar(p.name)}<div><b>${esc(p.name)}</b><span class="sub">${esc(label(p.role))}</span></div></div>
    <dl class="detail">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v || '—')}</dd>`).join('')}</dl>
    <div class="row" style="margin-top:18px">${p.role === 'student' ? `<button class="btn pri" onclick="enroll('${p.id}')">${icon('shield')}${p.insurance === 'active' ? 'Renew policy' : 'Enroll in insurance'}</button>` : ''}${me ? '' : `<button class="btn" style="color:var(--sos)" onclick="removeP('${p.id}','${esc(p.name)}')">Remove account</button>`}</div>`);
}
function enroll(id) {
  const y = new Date().getFullYear();
  modal('Enroll in insurance', `<form onsubmit="saveEnroll(event,'${id}')"><div class="field"><label for="pv">Provider</label><input id="pv" required value="CampusCare TPA"></div><div class="field"><label for="pm">Member ID</label><input id="pm" required placeholder="HC123456"></div>
    <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div class="field"><label for="pf">Valid from</label><input id="pf" type="date" value="${y}-08-01"></div><div class="field"><label for="pu">Valid until</label><input id="pu" type="date" value="${y + 1}-07-31"></div></div><button class="btn pri" type="submit">Save policy</button></form>`);
}
async function saveEnroll(e, id) { e.preventDefault(); try { await post('/insurance/policy', { studentId: id, provider: $('#pv').value, memberId: $('#pm').value, validFrom: $('#pf').value, validUntil: $('#pu').value }); closeModal(); toast('Policy saved', 'success'); Shell.refresh(); } catch (er) { toast(er.message, 'error'); } }
function removeP(id, name) { modal('Remove account?', `<p>${esc(name)} will no longer be able to sign in. This cannot be undone.</p><div class="row"><button class="btn dan" onclick="doRemove('${id}')">Remove account</button><button class="btn" onclick="closeModal()">Keep</button></div>`); }
async function doRemove(id) { try { await apiFetch('/admin/people/' + id, { method: 'DELETE' }); closeModal(); toast('Account removed', 'success'); Shell.refresh(); } catch (e) { toast(e.message, 'error'); } }

async function cases(root) {
  const [em, cl] = await Promise.all([loadEm(), apiFetch('/claims')]);
  root.innerHTML = `<div class="card"><div class="card-h"><h2>Emergencies</h2></div>${table([
    { h: 'Student', f: (e) => `${esc(e.studentName)}<span class="sub">${esc((e.location || {}).hostelName)} ${esc((e.location || {}).roomNo)}</span>` }, { h: 'Type', f: (e) => esc(e.type) + (e.description ? `<span class="sub">${esc(e.description)}</span>` : '') },
    { h: 'Priority', f: (e) => pill(e.priority) }, { h: 'Status', f: (e) => pill(e.status) }, { h: 'Reported', f: (e) => ago(e.createdAt) }], em, { onclick: 'emDetail' })}</div>
  <div class="card"><div class="card-h"><h2>Insurance claims</h2></div>${table([
    { h: 'Hospital', f: (c) => `<b>${esc(c.hospitalName)}</b><span class="sub">${esc(c.description)}</span>` }, { h: 'Documents', f: (c) => c.documents.filter((d) => d.uploaded).length + '/' + c.documents.length }, { h: 'Status', f: (c) => pill(c.status) },
    { h: 'Move to', f: (c) => `<select aria-label="Change status" onchange="setClaim('${c.id}',this.value)"><option value="">Choose…</option>${['documents_verified', 'pre_authorization', 'under_review', 'approved', 'rejected', 'settled', 'closed'].map((o) => `<option value="${o}">${label(o)}</option>`).join('')}</select>` }], cl.claims)}</div>`;
}
function emDetail(i) { emTimeline(_em[i].id); }
async function setClaim(id, status) { if (!status) return; try { await patch(`/claims/${id}/status`, { status }); toast('Claim moved to ' + label(status).toLowerCase(), 'success'); Shell.refresh(); } catch (e) { toast(e.message, 'error'); } }

async function network(root) {
  const [h, ov] = await Promise.all([apiFetch('/insurance/hospitals'), apiFetch('/insurance/overview')]);
  root.innerHTML = `<div class="kpis"><div class="kpi"><b>${ov.studentsCovered}</b><span>Students</span></div><div class="kpi"><b>${ov.activePolicies}</b><span>Active policies</span></div><div class="kpi ${ov.pendingEnrollment ? 'warn' : ''}"><b>${ov.pendingEnrollment}</b><span>Pending enrollment</span></div><div class="kpi"><b>${ov.settledClaims}</b><span>Claims settled</span></div></div>
  <div class="card"><div class="card-h"><h2>Network hospitals</h2><button class="btn pri sm" onclick="addHos()">${icon('plus')}Add hospital</button></div>${table([{ h: 'Hospital', f: (x) => `<b>${esc(x.name)}</b>` }, { h: 'Distance', f: (x) => (x.distanceKm ?? '—') + ' km' }, { h: 'Emergency', f: (x) => (x.emergencyService ? pill('active').replace('Active', '24×7') : '—') }, { h: 'Network', f: (x) => (x.network ? pill('active').replace('Active', 'In network') : '<span class="pill warn">Out of network</span>') }], h.hospitals)}</div>`;
}
function addHos() { modal('Add hospital', `<form onsubmit="saveHos(event)"><div class="field"><label for="hn">Name</label><input id="hn" required></div><div class="field"><label for="hd">Distance from campus (km)</label><input id="hd" type="number" step="0.1" min="0" required></div><div class="field"><label for="hw">Network</label><select id="hw"><option value="1">In network</option><option value="0">Out of network</option></select></div><button class="btn pri" type="submit">Save hospital</button></form>`); }
async function saveHos(e) { e.preventDefault(); try { await post('/insurance/hospitals', { name: $('#hn').value, distanceKm: +$('#hd').value, network: $('#hw').value === '1', emergencyService: true }); closeModal(); toast('Hospital added', 'success'); Shell.refresh(); } catch (er) { toast(er.message, 'error'); } }
async function notices(root) {
  const n = (await apiFetch('/care/notices')).notices;
  root.innerHTML = `<div class="card"><div class="card-h"><h2>Campus notices</h2><button class="btn pri sm" onclick="noticeForm(()=>Shell.refresh())">${icon('plus')}New notice</button></div>${noticeList(n)}</div>`;
}


/* ---------- Doctor directory ---------- */
async function doctorsAdmin(root) {
  _dr = (await apiFetch('/doctors?limit=100')).doctors;
  const on = _dr.filter((d) => d.available).length;
  root.innerHTML = `<div class="kpis"><div class="kpi"><b>${_dr.length}</b><span>Doctors listed</span></div><div class="kpi"><b>${on}</b><span>Available now</span></div><div class="kpi"><b>${_dr.filter((d) => d.userId).length}</b><span>With app login</span></div></div>
  <div class="card"><div class="card-h"><h2>All doctors</h2><button class="btn pri sm" onclick="docForm()">${icon('plus')}Add doctor</button></div>${table([
    { h: 'Doctor', f: (d) => `<div class="cell-who">${avatar(d.name)}<div>${esc(d.name)}<span class="sub">${esc(d.specialization)}</span></div></div>` },
    { h: 'Hospital', f: (d) => esc(d.hospital || '—') + `<span class="sub">${esc(d.phone || '')}</span>` },
    { h: 'From campus', f: (d) => d.distanceKm.toFixed(1) + ' km' },
    { h: 'Account', f: (d) => (d.userId ? '<span class="pill ok">Has login</span>' : '<span class="pill info">Directory only</span>') },
    { h: 'Available', f: (d) => `<label class="switch" style="display:block"><input type="checkbox" ${d.available ? 'checked' : ''} aria-label="Available" onchange="toggleDoc('${d.id}',this.checked)"><i></i></label>` },
    { h: '', f: (d) => `<div class="row"><button class="btn sm" onclick="docForm('${d.id}')">Edit</button><button class="btn sm" style="color:var(--sos)" onclick="delDoc('${d.id}','${esc(d.name)}')">Remove</button></div>` }
  ], _dr)}</div>`;
}
async function toggleDoc(id, on) { try { await patch('/doctors/' + id, { available: on }); toast(on ? 'Marked available' : 'Marked not available', 'success'); } catch (e) { toast(e.message, 'error'); Shell.refresh(); } }
function docForm(id) {
  const d = _dr.find((x) => x.id === id) || { hours: '9:00 am - 5:00 pm' };
  const f = (k, l, t = 'text', req = false) => `<div class="field"><label for="d_${k}">${l}</label><input id="d_${k}" type="${t}" ${t === 'number' ? 'step="any"' : ''} value="${esc(d[k] ?? '')}" ${req ? 'required' : ''}></div>`;
  modal(id ? 'Edit doctor' : 'Add doctor', `<form onsubmit="saveDoc(event,'${id || ''}')"><div class="grid g2">${f('name', 'Name', 'text', true)}${f('specialization', 'Speciality', 'text', true)}${f('hospital', 'Clinic / hospital')}${f('phone', 'Phone')}${f('address', 'Address')}${f('hours', 'Hours')}${f('lat', 'Latitude', 'number')}${f('lng', 'Longitude', 'number')}</div>
    <p style="color:var(--muted);margin-top:0">Leave latitude and longitude empty to place the doctor at the campus. A doctor with an app login edits their own availability.</p><button class="btn pri" type="submit">Save doctor</button></form>`);
}
async function saveDoc(e, id) {
  e.preventDefault();
  const b = {}; ['name', 'specialization', 'hospital', 'phone', 'address', 'hours', 'lat', 'lng'].forEach((k) => { b[k] = $('#d_' + k).value; });
  if (!id) { if (b.lat === '' ) delete b.lat; if (b.lng === '') delete b.lng; }
  try { id ? await patch('/doctors/' + id, b) : await post('/doctors', b); closeModal(); toast('Doctor saved', 'success'); Shell.refresh(); } catch (er) { toast(er.message, 'error'); }
}
function delDoc(id, name) { modal('Remove doctor?', `<p>${esc(name)} will no longer appear in Doctors near you. Their login account (if any) is not deleted.</p><div class="row"><button class="btn dan" onclick="doDelDoc('${id}')">Remove</button><button class="btn" onclick="closeModal()">Keep</button></div>`); }
async function doDelDoc(id) { try { await apiFetch('/doctors/' + id, { method: 'DELETE' }); closeModal(); toast('Doctor removed', 'success'); Shell.refresh(); } catch (e) { toast(e.message, 'error'); } }

/* ---------- Database viewer ---------- */
async function database(root) {
  const meta = await apiFetch('/admin/data'), sys = meta.system;
  if (!meta.collections.some((c) => c.name === _dbName)) _dbName = meta.collections[0].name;
  root.innerHTML = `<div class="card"><div class="card-h"><h2>Server status</h2><button class="btn sm" onclick="Shell.refresh()">Refresh</button></div><div class="statgrid">
    <div><small>Storage file</small>${meta.file ? esc(meta.file.path) + ' · ' + meta.file.sizeKb + ' KB' : '—'}</div>
    <div><small>Last written</small>${meta.file ? esc(new Date(meta.file.modified).toLocaleString()) : '—'}</div>
    <div><small>Email validation</small>${esc(sys.emailValidation)}${sys.emailStrict ? ' · strict' : ''}</div>
    <div><small>Email sending</small>${esc(sys.smtp)}</div>
    <div><small>Recent emails</small>${sys.emailsSent} sent · ${sys.emailsFailed} failed</div>
    <div><small>Live connections</small>${sys.liveConnections} open tab${sys.liveConnections === 1 ? '' : 's'}</div>
    <div><small>Server</small>Node ${esc(sys.node)} · up ${sys.uptimeMinutes} min</div></div></div>
  <div class="card"><div class="card-h"><h2>Collections</h2><p>Click a row to see the full record</p></div>
    <div class="chips" id="dbc">${meta.collections.map((c) => `<button data-n="${esc(c.name)}" class="${c.name === _dbName ? 'on' : ''}">${esc(c.name)}<small>${c.count}</small></button>`).join('')}</div>
    <div class="row" style="margin:14px 0"><input class="search" id="dbq" placeholder="Search this collection…" aria-label="Search"><span style="flex:1"></span>
      <button class="btn sm" onclick="dbExport('csv')">Export CSV</button><button class="btn sm" onclick="dbExport('json')">Export JSON</button></div>
    <div id="dbt"></div></div>`;
  $('#dbc').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; _dbName = b.dataset.n; [...$('#dbc').children].forEach((x) => x.classList.toggle('on', x === b)); $('#dbq').value = ''; dbLoad(); };
  let t; $('#dbq').oninput = () => { clearTimeout(t); t = setTimeout(dbLoad, 250); };
  dbLoad();
}
async function dbLoad() {
  const box = $('#dbt'); if (!box) return;
  try {
    const r = await apiFetch(`/admin/data/${encodeURIComponent(_dbName)}?limit=300&q=${encodeURIComponent($('#dbq').value)}`);
    _dbRows = r.rows;
    const cols = [...r.rows.reduce((set, x) => { Object.keys(x).forEach((k) => set.add(k)); return set; }, new Set())].sort((a, b) => (b === 'id') - (a === 'id'));
    const cell = (v) => { const t = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return `<span class="cell" title="${esc(t)}">${esc(t) || '—'}</span>`; };
    box.innerHTML = (r.total > r.rows.length ? `<p style="color:var(--muted);margin-top:0">Showing first ${r.rows.length} of ${r.total} rows. Export to get all of them.</p>` : `<p style="color:var(--muted);margin-top:0">${r.total} row${r.total === 1 ? '' : 's'}</p>`)
      + table(cols.map((k) => ({ h: k, f: (x) => cell(x[k]) })), r.rows, { onclick: 'dbRow' });
  } catch (e) { box.innerHTML = empty('Could not load data', e.message); }
}
function dbRow(i) { modal(_dbName + ' record', `<div class="code">${esc(JSON.stringify(_dbRows[i], null, 2))}</div>`); }
async function dbExport(fmt) {
  try {
    const res = await fetch(`${API_BASE}/admin/data/${encodeURIComponent(_dbName)}/export?format=${fmt}`, { headers: { Authorization: 'Bearer ' + getToken() } });
    if (!res.ok) throw new Error('Export failed.');
    const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = `${_dbName}.${fmt}`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (e) { toast(e.message, 'error'); }
}
