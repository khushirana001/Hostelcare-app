let _ap = [], _cl = [];
Shell.start({
  role: 'doctor', subtitle: (p) => `${p.specialization || 'Doctor'} · ${p.hospital || ''}`,
  nav: [
    { id: 'triage', label: 'Triage', icon: 'pulse', title: 'Emergency triage', render: triage, badge: async () => { await loadEm(); return activeEm().length; } },
    { id: 'appointments', label: 'Appointments', short: 'Visits', icon: 'cal', title: 'Appointments', render: appts, badge: async () => (await apiFetch('/care/appointments')).appointments.filter((a) => a.status === 'requested').length },
    { id: 'claims', label: 'Claim reviews', short: 'Claims', icon: 'file', title: 'Insurance claim reviews', render: claims },
    { id: 'me', label: 'My availability', short: 'Me', icon: 'pin', title: 'My availability', sub: 'What students see under Doctors near you', render: myAvail },
    { id: 'wellbeing', label: 'Wellbeing', icon: 'heart', title: 'Student wellbeing', render: wellbeing }
  ]
});
async function triage(root) {
  await loadEm(); const a = activeEm().sort((x, y) => (y.priority === 'High') - (x.priority === 'High'));
  root.innerHTML = `<div class="kpis"><div class="kpi ${a.length ? 'warn' : ''}"><b>${a.length}</b><span>Open cases</span></div><div class="kpi"><b>${a.filter((e) => e.priority === 'High').length}</b><span>High priority</span></div></div>
  <p style="color:var(--muted)">Priority is a keyword flag only. It is never a diagnosis; review every case yourself.</p>
  ${a.length ? a.map((e) => emCard(e, true)).join('') : `<div class="card">${empty('No open cases')}</div>`}`;
}
async function appts(root) {
  _ap = (await apiFetch('/care/appointments')).appointments;
  root.innerHTML = `<div class="card">${table([
    { h: 'Student', f: (a) => `<div class="cell-who">${avatar(a.studentName)}<div>${esc(a.studentName)}<span class="sub">${esc(a.reason)}</span></div></div>` },
    { h: 'Wants', f: (a) => esc(a.preferredTime || '—') }, { h: 'Requested', f: (a) => ago(a.at) },
    { h: 'Status', f: (a) => a.status === 'requested' ? `<div class="row"><button class="btn pri sm" onclick="confirmApt('${a.id}')">Confirm</button><button class="btn sm" onclick="setApt('${a.id}','declined')">Decline</button></div>` : a.status === 'confirmed' ? `${pill('confirmed')} <span class="sub">${esc(a.slot)}</span><button class="btn sm" onclick="setApt('${a.id}','completed')">Mark done</button>` : pill(a.status) }
  ], _ap)}</div>`;
}
function confirmApt(id) { modal('Confirm appointment', `<form onsubmit="setApt('${id}','confirmed',event)"><div class="field"><label for="sl">Slot</label><input id="sl" required placeholder="Tomorrow, 10:30 am"></div><div class="field"><label for="dn">Note for the student (optional)</label><input id="dn"></div><button class="btn pri" type="submit">Confirm</button></form>`); }
async function setApt(id, status, ev) { if (ev) ev.preventDefault(); try { await patch('/care/appointments/' + id, { status, slot: $('#sl') ? $('#sl').value : '', note: $('#dn') ? $('#dn').value : '' }); closeModal(); toast('Appointment ' + status, 'success'); Shell.refresh(); Shell.badges(); } catch (e) { toast(e.message, 'error'); } }
async function claims(root) {
  _cl = (await apiFetch('/claims')).claims;
  const opts = ['documents_verified', 'pre_authorization', 'under_review', 'approved', 'rejected'];
  root.innerHTML = `<div class="card">${table([
    { h: 'Hospital', f: (c) => `<b>${esc(c.hospitalName)}</b><span class="sub">${esc(c.description)}</span>` }, { h: 'Documents', f: (c) => c.documents.filter((d) => d.uploaded).length + '/' + c.documents.length },
    { h: 'Status', f: (c) => pill(c.status) }, { h: 'Move to', f: (c) => `<select aria-label="Change status" onchange="setClaim('${c.id}',this.value)"><option value="">Choose…</option>${opts.map((o) => `<option value="${o}">${label(o)}</option>`).join('')}</select>` }
  ], _cl)}</div>`;
}
async function setClaim(id, status) { if (!status) return; try { await patch(`/claims/${id}/status`, { status }); toast('Claim ' + label(status).toLowerCase(), 'success'); Shell.refresh(); } catch (e) { toast(e.message, 'error'); } }
async function wellbeing(root) {
  const ch = (await apiFetch('/care/checkins')).checkins;
  root.innerHTML = `<div class="card"><div class="card-h"><h2>Low or unwell check-ins</h2></div>${wellbeingFeed(ch, true)}</div>`;
}

async function myAvail(root) {
  const d = (await apiFetch('/doctors/me')).doctor;
  root.innerHTML = `<div class="card"><div class="card-h"><h2>Show me as available</h2></div>
    <div class="row" style="gap:16px;flex-wrap:nowrap"><label class="switch"><input type="checkbox" id="mAv" ${d.available ? 'checked' : ''} aria-label="Available now" onchange="setAvail(this.checked)"><i></i></label>
      <div><b id="mAvT">${d.available ? 'You are listed as available' : 'You are listed as not available'}</b><div style="color:var(--muted)">Students searching for a doctor see available doctors, nearest first, and can book you in the app.</div></div></div></div>
    <div class="card"><div class="card-h"><h2>Your listing</h2><p>Shown to students</p></div>
    <form onsubmit="saveMe(event)"><div class="grid g2">
      <div class="field"><label for="mH">Hours</label><input id="mH" value="${esc(d.hours || '')}" placeholder="9:00 am - 5:00 pm"></div>
      <div class="field"><label for="mP">Phone</label><input id="mP" value="${esc(d.phone || '')}" placeholder="+91 98765 43210"></div>
      <div class="field"><label for="mHo">Clinic / hospital</label><input id="mHo" value="${esc(d.hospital || '')}"></div>
      <div class="field"><label for="mA">Address</label><input id="mA" value="${esc(d.address || '')}"></div>
      <div class="field"><label for="mLa">Latitude</label><input id="mLa" type="number" step="any" value="${esc(d.lat)}"></div>
      <div class="field"><label for="mLn">Longitude</label><input id="mLn" type="number" step="any" value="${esc(d.lng)}"></div></div>
      <div class="row"><button class="btn pri" type="submit">Save listing</button><button class="btn" type="button" onclick="useHere()">${icon('pin')}Use my current location</button></div></form></div>`;
}
async function setAvail(on) {
  try { await patch('/doctors/me', { available: on }); $('#mAvT').textContent = on ? 'You are listed as available' : 'You are listed as not available'; toast(on ? 'You are now listed as available' : 'You are now listed as not available', 'success'); }
  catch (e) { $('#mAv').checked = !on; toast(e.message, 'error'); }
}
async function saveMe(e) {
  e.preventDefault();
  try { await patch('/doctors/me', { hours: $('#mH').value, phone: $('#mP').value, hospital: $('#mHo').value, address: $('#mA').value, lat: $('#mLa').value, lng: $('#mLn').value }); toast('Listing saved', 'success'); }
  catch (er) { toast(er.message, 'error'); }
}
function useHere() {
  if (!navigator.geolocation) return toast('This browser cannot share your location.', 'error');
  navigator.geolocation.getCurrentPosition((g) => { $('#mLa').value = g.coords.latitude.toFixed(5); $('#mLn').value = g.coords.longitude.toFixed(5); toast('Location filled in. Press Save listing.', 'info'); }, () => toast('Location was blocked.', 'error'), { timeout: 6000 });
}
