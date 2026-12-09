/* Shared pieces for staff dashboards (warden, teacher, doctor, admin). */
const EM_FLOW = ['reported', 'responder_assigned', 'on_the_way', 'reached_student', 'hospital_required', 'ambulance_dispatched', 'resolved'];
let _em = [];

function medBlock(m) {
  if (!m) return '<div class="med none">No medical card on file for this student.</div>';
  const bit = (k, v) => (v ? `<span><b>${k}</b>${esc(v)}</span>` : '');
  return `<div class="med">${bit('Blood', m.bloodGroup)}${bit('Allergies', m.allergies)}${bit('Conditions', m.conditions)}${bit('Medicines', m.medications)}</div>`;
}
function emCard(e, canAct) {
  const next = { reported: ['responder_assigned', 'Send responder'], responder_assigned: ['on_the_way', 'Mark on the way'], on_the_way: ['reached_student', 'Reached student'], reached_student: ['resolved', 'Mark resolved'], hospital_required: ['ambulance_dispatched', 'Dispatch ambulance'], ambulance_dispatched: ['resolved', 'Mark resolved'] }[e.status];
  const loc = e.location || {};
  return `<div class="card" ${e.status !== 'resolved' && e.priority === 'High' ? 'style="border-color:var(--sos)"' : ''}>
    <div class="card-h"><h2>${esc(e.studentName)} · ${esc(loc.hostelName || '')} ${esc(loc.roomNo || '')}</h2>${pill(e.priority)}${pill(e.status)}</div>
    <p style="margin:0 0 4px"><b>${esc(e.type)}</b>${e.description ? ' — ' + esc(e.description) : ''}</p><small style="color:var(--muted)">${ago(e.createdAt)} · ${esc(loc.floor || '')}</small>
    ${e.cancelledByStudent ? '<div class="safe-note">The student marked themselves safe.</div>' : ''}${e.status !== 'resolved' ? medBlock(e.medical) : ''}
    <div class="steps">${EM_FLOW.map((s, i) => `<i class="${i <= EM_FLOW.indexOf(e.status) ? 'on' : ''}"></i>`).join('')}</div>
    <div class="row" style="margin-top:12px">
      ${canAct && next ? `<button class="btn pri sm" onclick="emSet('${e.id}','${next[0]}')">${next[1]}</button>` : ''}
      ${canAct && !['resolved', 'hospital_required', 'ambulance_dispatched'].includes(e.status) ? `<button class="btn sm" onclick="emSet('${e.id}','hospital_required')">Hospital needed</button>` : ''}
      ${e.medical && e.medical.emergencyContactPhone && e.status !== 'resolved' ? `<a class="btn call sm" href="tel:${esc(telOf(e.medical.emergencyContactPhone))}">${icon('phone')}Call ${esc(e.medical.emergencyContactName || 'emergency contact')}</a>` : ''}
      <button class="btn sm" onclick="emTimeline('${e.id}')">Timeline</button>
      <button class="btn sm" onclick="emMap('${e.id}')">${icon('pin')}Locate</button></div></div>`;
}
async function emSet(id, status) { try { await patch('/emergency/' + id, { status }); toast(label(status), 'success'); Shell.refresh(); Shell.badges(); } catch (e) { toast(e.message, 'error'); } }
function emTimeline(id) { const e = _em.find((x) => x.id === id); modal(`${e.studentName} · timeline`, timeline(e.timeline)); }
function emMap(id) {
  const e = _em.find((x) => x.id === id), c = e.coordinates || { lat: 28.545, lng: 77.1926 };
  modal(`${e.studentName} · location`, `<div class="map" id="mm"></div><p style="color:var(--muted);margin:10px 0 0">${esc((e.location || {}).hostelName || '')}, room ${esc((e.location || {}).roomNo || '')} · ${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}</p>`);
  if (!window.L) return;
  const m = L.map('mm').setView([c.lat, c.lng], 17);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors' }).addTo(m);
  L.marker([c.lat, c.lng]).addTo(m); setTimeout(() => m.invalidateSize(), 50);
}
async function loadEm(status) { const r = await apiFetch('/emergency' + (status ? '?status=' + status : '')); _em = r.emergencies; return _em; }
const activeEm = () => _em.filter((e) => e.status !== 'resolved');

function wellbeingFeed(list, only) {
  const rows = only ? list.filter((c) => ['low', 'unwell'].includes(c.mood)) : list;
  return table([
    { h: 'Student', f: (c) => `<div class="cell-who">${avatar(c.studentName)}<div>${esc(c.studentName)}<span class="sub">${esc(c.hostelName || '')} ${esc(c.roomNo || '')}</span></div></div>` },
    { h: 'Mood', f: (c) => `${MOODS[c.mood]} ${pill(c.mood)}` }, { h: 'When', f: (c) => ago(c.at) }
  ], rows);
}
function noticeList(list) { return list.length ? list.map((n) => `<div class="notice ${n.urgent ? 'urgent' : ''}"><b>${esc(n.title)}</b><div>${esc(n.body)}</div><small>${esc(n.from)} (${esc(n.fromRole)}) · ${ago(n.at)}</small></div>`).join('') : empty('No notices yet', 'Send one to reach every student.'); }
