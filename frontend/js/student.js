const CLAIM_FLOW = ['submitted', 'documents_verified', 'pre_authorization', 'under_review', 'approved', 'settled'];
let sMap, dMap, dLayer, dLoc = null, _docs = [], dSeq = 0;
const dPlacesCache = {};
const fmtDist = (k) => (k < 1 ? Math.round(k * 1000) + ' m' : k.toFixed(1) + ' km');

Shell.start({
  role: 'student', subtitle: (p) => `${p.hostelName || 'Hostel'} · Room ${p.roomNo || '—'}`,
  nav: [
    { id: 'home', label: 'Home', icon: 'home', title: 'Home', render: home },
    { id: 'health', label: 'Health', icon: 'heart', title: 'Health & wellbeing', sub: 'Check-ins and doctor visits', render: health },
    { id: 'doctors', label: 'Doctors', icon: 'stetho', title: 'Doctors near you', sub: 'Nearest available doctors and clinics', render: doctorsPage },
    { id: 'requests', label: 'Requests', icon: 'clip', title: 'Requests to your warden', render: requests },
    { id: 'insurance', label: 'Insurance', short: 'Cover', icon: 'shield', title: 'Insurance & claims', render: insurance }
  ]
});

async function home(root) {
  const p = Shell.profile;
  const [ch, ap, nd, ct] = await Promise.all([apiFetch('/care/checkins'), apiFetch('/care/appointments'), apiFetch('/doctors?availableOnly=1&limit=1').catch(() => ({ doctors: [] })), apiFetch('/care/contacts').catch(() => null)]);
  if (ct) localStorage.setItem('hc_amb', ct.ambulance.phone); // remembered so the offline banner can still show it
  const near = nd.doctors[0];
  const active = localStorage.getItem('hc_active_sos') || null; // stored as the plain alert id
  let live = null;
  if (active) { try { live = (await apiFetch('/emergency/' + active)).emergency; if (live.status === 'resolved') { localStorage.removeItem('hc_active_sos'); live = null; } } catch (e) { localStorage.removeItem('hc_active_sos'); } }
  const today = ch.checkins.find((c) => new Date(c.at).toDateString() === new Date().toDateString());
  const nextApt = ap.appointments.find((a) => a.status === 'confirmed');
  root.innerHTML = `
    <div class="hello"><h2>Hi ${esc((p.name || '').split(' ')[0] || 'there')}</h2><p>${today ? 'You checked in today. Stay well.' : 'How are you feeling today?'}</p></div>
    <div class="sos-card"><div class="sos-wrap"><button class="sos-btn" id="sos" aria-label="Send SOS. Hold for one second.">SOS</button></div>
      <div><h2>Need help right now?</h2><p>Hold the button for one second. Your warden and doctor get your room, floor and live location.</p></div></div>
    ${live ? `<div class="card" style="border-color:var(--sos)"><div class="card-h"><h2>Your alert is active</h2>${pill(live.status)}</div>${timeline(live.timeline)}
      <p style="color:var(--muted);margin:0">Stay where you are if it is safe. Help is being arranged. This page updates by itself.</p>
      <div class="row" style="margin-top:14px">${ct && ct.warden && ct.warden.phone ? `<a class="btn call sm" href="tel:${esc(telOf(ct.warden.phone))}">${icon('phone')}Call warden</a>` : ''}<a class="btn call sm" href="tel:${esc(telOf(ct ? ct.ambulance.phone : '112'))}">${icon('phone')}Call ${esc(ct ? ct.ambulance.phone : '112')}</a><button class="btn sm" onclick="cancelSOS('${live.id}')">${icon('check')}I am safe, cancel alert</button></div></div>` : ''}
    ${callCard(ct)}
    <div class="grid g2" style="margin-top:18px">
      <div class="card"><div class="card-h"><h2>Daily check-in</h2></div>
        ${today ? `<p style="margin:0">${MOODS[today.mood]} You said <b>${esc(today.mood)}</b> ${ago(today.at)}.</p>` : `<div class="mood">${Object.entries(MOODS).map(([k, e]) => `<button onclick="checkin('${k}')"><span>${e}</span>${label(k)}</button>`).join('')}</div>`}</div>
      <div class="card"><div class="card-h"><h2>Next doctor visit</h2></div>
        ${nextApt ? `<p style="margin:0"><b>${esc(nextApt.slot || 'Time to be confirmed')}</b><br>${esc(nextApt.doctor || 'Campus doctor')} · ${esc(nextApt.reason)}</p>` : `<p style="margin:0 0 12px;color:var(--muted)">Nothing booked.</p><button class="btn" onclick="bookApt()">${icon('cal')}Book an appointment</button>`}</div>
    </div>
    ${near ? `<div class="card"><div class="card-h"><h2>Nearest available doctor</h2><button class="btn sm" onclick="Shell.go('doctors')">See all doctors</button></div>${docCard(near, true)}</div>` : ''}
    <div class="card"><div class="card-h"><h2>Where help comes from</h2><p>Your hostel and the nearest medical centre.</p></div><div class="map" id="map"></div></div>`;
  bindSOS();
  drawMap(p);
}

function drawMap(p) {
  if (!window.L) return $('#map').outerHTML = empty('Map unavailable offline');
  const c = [28.545, 77.1926];
  if (sMap) sMap.remove();
  sMap = L.map('map', { scrollWheelZoom: false }).setView(c, 16);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(sMap);
  const me = L.marker(c).addTo(sMap).bindPopup(`<b>You</b><br>${esc(p.hostelName || '')}, Room ${esc(p.roomNo || '')}`).openPopup();
  L.marker([c[0] + .0012, c[1] + .0015]).addTo(sMap).bindPopup('<b>Warden post</b>');
  L.marker([c[0] - .0018, c[1] + .0022]).addTo(sMap).bindPopup('<b>Campus medical centre</b>');
  window.sGps = (lat, lng) => { me.setLatLng([lat, lng]); sMap.setView([lat, lng], 17, { animate: false }); };
}

function bindSOS() {
  const b = $('#sos'); let t;
  const start = (e) => { e.preventDefault(); b.classList.add('hold'); t = setTimeout(fire, 1000); };
  const stop = () => { clearTimeout(t); b.classList.remove('hold'); };
  ['mousedown', 'touchstart'].forEach((v) => b.addEventListener(v, start));
  ['mouseup', 'mouseleave', 'touchend', 'touchcancel'].forEach((v) => b.addEventListener(v, stop));
  b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); modal('Send SOS?', `<p>This alerts your warden and doctor immediately.</p><div class="row"><button class="btn dan" onclick="closeModal();fire()">Send SOS</button><button class="btn" onclick="closeModal()">Cancel</button></div>`); } });
}
async function fire() {
  $('#sos').classList.remove('hold');
  const send = async (coordinates) => {
    const noMed = !(Shell.profile.bloodGroup || Shell.profile.allergies || Shell.profile.emergencyContactPhone);
    modal('What is happening?', `<form onsubmit="sendSOS(event)"><div class="field"><label for="st">Type</label><select id="st"><option>Injury</option><option>Illness</option><option>Mental health</option><option>Fire or safety</option><option>Other</option></select></div>
      <div class="field"><label for="sd">Describe it (optional)</label><textarea id="sd" rows="3" placeholder="e.g. I fell and cannot stand"></textarea></div>
      <p style="margin:0 0 12px;font-size:.88rem;color:${coordinates ? 'var(--green)' : 'var(--muted)'}">${icon('pin')} ${coordinates ? 'Your live location will be sent.' : 'Location unavailable. Your hostel and room will be sent.'}</p>
      ${noMed ? `<p style="margin:0 0 12px;font-size:.85rem;color:var(--muted)">Tip: add your blood group and allergies in <a href="#account" onclick="closeModal()">Account</a> so responders see them.</p>` : ''}
      <div class="row"><button class="btn dan" type="submit">Send SOS now</button><a class="btn call" href="tel:${esc(telOf(localStorage.getItem('hc_amb') || '112'))}">${icon('phone')}Call ${esc(localStorage.getItem('hc_amb') || '112')}</a></div></form>`);
    window._coords = coordinates;
  };
  if (navigator.geolocation) navigator.geolocation.getCurrentPosition((g) => { const c = { lat: g.coords.latitude, lng: g.coords.longitude }; window.sGps && sGps(c.lat, c.lng); send(c); }, () => send(null), { timeout: 4000 });
  else send(null);
}
async function sendSOS(e) {
  e.preventDefault();
  try {
    const r = await post('/emergency', { type: $('#st').value, description: $('#sd').value, coordinates: window._coords });
    localStorage.setItem('hc_active_sos', r.emergency.id); closeModal(); toast('SOS sent. Help is on the way.', 'success'); Shell.refresh();
  } catch (er) { toast(er.message, 'error'); }
}
function callCard(ct) {
  if (!ct) return '';
  const row = (who, name, phone, sub) => `<div class="call-row"><div class="grow"><b>${esc(who)}</b><small>${esc([name, sub].filter(Boolean).join(' · '))}</small></div>${phone ? `<a class="btn call sm" href="tel:${esc(telOf(phone))}" aria-label="Call ${esc(who)}">${icon('phone')}Call</a>` : '<small>No number saved</small>'}</div>`;
  return `<div class="card"><div class="card-h"><h2>Who to call</h2><p>One tap to call</p></div>
    ${row('Ambulance and emergency', ct.ambulance.phone, ct.ambulance.phone)}
    ${ct.warden ? row('Your warden', ct.warden.name, ct.warden.phone, ct.warden.hostelName) : ''}
    ${ct.doctor ? row('Campus doctor', ct.doctor.name, ct.doctor.phone, ct.doctor.hospital) : ''}
    ${ct.personal ? row('My emergency contact', ct.personal.name, ct.personal.phone) : `<div class="call-row"><div class="grow"><b>My emergency contact</b><small>Not added yet</small></div><a class="btn sm" href="#account" onclick="Shell.go('account')">Add</a></div>`}</div>`;
}
function cancelSOS(id) {
  modal('Mark yourself safe?', `<p style="margin-top:0">Your warden and doctor will be told that you are okay and this alert will close.</p><div class="row"><button class="btn pri" onclick="doCancelSOS('${id}')">Yes, I am safe</button><button class="btn" onclick="closeModal()">Keep alert open</button></div>`);
}
async function doCancelSOS(id) { try { await post('/emergency/' + id + '/cancel', {}); localStorage.removeItem('hc_active_sos'); closeModal(); toast('Glad you are okay. Alert closed.', 'success'); Shell.refresh(); } catch (e) { toast(e.message, 'error'); } }
async function checkin(mood) { try { await post('/care/checkins', { mood }); toast('Check-in saved', 'success'); Shell.refresh(); } catch (e) { toast(e.message, 'error'); } }

async function health(root) {
  const [ch, ap] = await Promise.all([apiFetch('/care/checkins'), apiFetch('/care/appointments')]);
  const moods = {}; ch.checkins.forEach((c) => { moods[c.mood] = (moods[c.mood] || 0) + 1; });
  root.innerHTML = `<div class="grid g2">
    <div class="card"><div class="card-h"><h2>Your mood so far</h2><p>${ch.checkins.length} check-ins</p></div>${donut(moods)}</div>
    <div class="card"><div class="card-h"><h2>Recent check-ins</h2></div><div class="list">${ch.checkins.slice(0, 6).map((c) => `<div><span style="font-size:1.4rem">${MOODS[c.mood]}</span><div class="grow">${label(c.mood)}</div><small>${ago(c.at)}</small></div>`).join('') || empty('No check-ins yet', 'Check in from Home to start your record.')}</div></div></div>
    <div class="card"><div class="card-h"><h2>Doctor appointments</h2><button class="btn pri sm" onclick="bookApt()">${icon('plus')}Book</button></div>
    ${table([{ h: 'Reason', f: (a) => esc(a.reason) }, { h: 'Requested', f: (a) => ago(a.at) }, { h: 'Slot', f: (a) => esc(a.slot || '—') }, { h: 'Status', f: (a) => pill(a.status) }], ap.appointments)}</div>`;
}
function bookApt() {
  modal('Book a doctor visit', `<form onsubmit="saveApt(event)"><div class="field"><label for="ar">Reason</label><textarea id="ar" rows="3" required placeholder="Fever since last night"></textarea></div>
    <div class="field"><label for="at">Preferred time</label><input id="at" placeholder="Tomorrow morning"></div><button class="btn pri" type="submit">Request appointment</button></form>`);
}
async function saveApt(e) { e.preventDefault(); try { await post('/care/appointments', { reason: $('#ar').value, preferredTime: $('#at').value }); closeModal(); toast('Request sent to the doctor', 'success'); Shell.refresh(); } catch (er) { toast(er.message, 'error'); } }

async function requests(root) {
  const r = await apiFetch('/care/requests');
  root.innerHTML = `<div class="card"><div class="card-h"><h2>Ask your warden</h2><p>Escorts, medical leave and late-night outpasses.</p></div>
    <div class="row">${['Hospital escort', 'Medical leave', 'Late-night outpass'].map((k) => `<button class="btn" onclick="newReq('${k}')">${icon('plus')}${k}</button>`).join('')}</div></div>
    <div class="card"><div class="card-h"><h2>Your requests</h2></div>${table([{ h: 'Type', f: (x) => `<b>${esc(x.kind)}</b><span class="sub">${esc(x.details)}</span>` }, { h: 'Sent', f: (x) => ago(x.at) }, { h: 'Decision', f: (x) => pill(x.status) + (x.decidedBy ? `<span class="sub">${esc(x.decidedBy)}</span>` : '') }], r.requests)}</div>`;
}
function newReq(kind) {
  window._k = kind;
  modal(kind, `<form onsubmit="saveReq(event)"><div class="field"><label for="rd">Details</label><textarea id="rd" rows="3" required placeholder="${kind === 'Medical leave' ? 'Dates and reason' : kind === 'Hospital escort' ? 'Which hospital and when' : 'Where you are going and return time'}"></textarea></div><button class="btn pri" type="submit">Send request</button></form>`);
}
async function saveReq(e) { e.preventDefault(); try { await post('/care/requests', { kind: window._k, details: $('#rd').value }); closeModal(); toast('Request sent', 'success'); Shell.refresh(); } catch (er) { toast(er.message, 'error'); } }

async function insurance(root) {
  const [pol, hos, cl] = await Promise.all([apiFetch('/insurance/policy').catch(() => null), apiFetch('/insurance/hospitals'), apiFetch('/claims')]);
  window._hos = hos.hospitals;
  const p = Shell.profile;
  root.innerHTML = `<div class="grid g2">
    <div>${pol ? `<div class="policy-card"><div class="row" style="justify-content:space-between"><b>${esc(pol.policy.provider)}</b>${pill(pol.policy.status)}</div><div><small>Member ID</small><br><b>${esc(pol.policy.memberId)}</b></div><small>${esc(p.name)} · valid until ${esc(pol.policy.validUntil || '—')}</small></div>`
      : `<div class="card">${empty('Not enrolled yet', 'The college administrator adds your policy. Ask the admin office if this takes long.')}</div>`}</div>
    <div class="card"><div class="card-h"><h2>Network hospitals</h2></div><div class="list">${hos.hospitals.map((h) => `<div><div class="grow"><b>${esc(h.name)}</b><small>${h.distanceKm} km from campus</small></div>${h.network ? pill('active').replace('Active', 'In network') : '<span class="pill warn">Out of network</span>'}</div>`).join('')}</div></div></div>
    <div class="card"><div class="card-h"><h2>Your claims</h2><button class="btn pri sm" onclick="newClaim()">${icon('plus')}New claim</button></div>
    ${cl.claims.length ? cl.claims.map(claimCard).join('') : empty('No claims', 'Start a claim after a hospital visit and upload your documents here.')}</div>`;
}
function claimCard(c) {
  const idx = Math.max(CLAIM_FLOW.indexOf(c.status), 0), up = c.documents.filter((d) => d.uploaded).length;
  return `<div style="padding:14px 0;border-bottom:1px solid var(--line)"><div class="row"><b style="flex:1">${esc(c.hospitalName)}</b>${pill(c.status)}</div><small style="color:var(--muted)">${esc(c.description || '')}</small>
    <div class="steps" aria-label="Progress">${CLAIM_FLOW.map((_, i) => `<i class="${i <= idx ? 'on' : ''}"></i>`).join('')}</div>
    <div class="row" style="margin-top:8px">${c.documents.map((d) => d.uploaded ? `<span class="pill ok">${icon('check')} ${esc(d.type)}</span>` : `<button class="btn sm" onclick="upDoc('${c.id}','${esc(d.type)}')">Upload ${esc(d.type)}</button>`).join('')}</div><small style="color:var(--muted)">${up} of ${c.documents.length} documents</small></div>`;
}
async function upDoc(id, type) { try { await post(`/claims/${id}/documents`, { type }); toast(type + ' uploaded', 'success'); Shell.refresh(); } catch (e) { toast(e.message, 'error'); } }
function newClaim() {
  modal('Start a claim', `<form onsubmit="saveClaim(event)"><div class="field"><label for="ch">Hospital</label><select id="ch">${(window._hos || []).map((h) => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join('')}</select></div>
    <div class="field"><label for="cd">What happened?</label><textarea id="cd" rows="3" required></textarea></div><button class="btn pri" type="submit">Submit claim</button></form>`);
}
async function saveClaim(e) { e.preventDefault(); try { await post('/claims', { hospitalId: $('#ch').value, description: $('#cd').value }); closeModal(); toast('Claim submitted', 'success'); Shell.refresh(); } catch (er) { toast(er.message, 'error'); } }


/* ---------- Doctors near you ---------- */
function docCard(d, compact) {
  const tel = d.phone ? `<a class="btn sm" href="tel:${esc(String(d.phone).replace(/[^+\d]/g, ''))}">Call</a>` : '';
  const dir = `<a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${d.lat},${d.lng}">${icon('pin')}Directions</a>`;
  const book = d.userId && d.available ? `<button class="btn pri sm" onclick="bookDoc('${esc(d.id)}')">Book visit</button>` : '';
  return `<div class="doc-card">${avatar(d.name)}<div class="grow"><b>${esc(d.name)}</b> ${d.available ? pill('active').replace('Active', 'Available') : '<span class="pill warn">Not available</span>'}
    <div class="meta">${esc(d.specialization)} · ${esc(d.hospital || '')}</div>${compact ? '' : `<div class="meta">${esc(d.address || '')}${d.hours ? ' · Hours ' + esc(d.hours) : ''}</div>`}
    <div class="acts">${book}${tel}${dir}</div></div><div class="dist">${fmtDist(d.distanceKm)}<small>away</small></div></div>`;
}

async function doctorsPage(root) {
  if (dMap) { dMap.remove(); dMap = null; dLayer = null; }
  const sp = (await apiFetch('/doctors/specializations')).specializations;
  root.innerHTML = `<div class="card"><div class="card-h"><h2>Find a doctor</h2><p id="dWhere"></p></div>
    <div class="filters"><button class="btn sm" id="dLocBtn" type="button">${icon('pin')}Use my location</button>
      <select id="dSpec" aria-label="Speciality"><option value="">All specialities</option>${sp.map((x) => `<option>${esc(x)}</option>`).join('')}</select>
      <label class="chk"><input type="checkbox" id="dAvail" checked> Available now</label></div>
    <div class="map" id="dmap"></div></div>
    <div class="card"><div class="card-h"><h2>Campus and network doctors</h2><p>Nearest first</p></div><div id="dList"><div class="skel"></div></div></div>
    <div class="card"><div class="card-h"><h2>Clinics and hospitals around you</h2><p>Live from OpenStreetMap</p></div><div id="dPlaces"><div class="skel"></div></div></div>`;
  $('#dLocBtn').onclick = locate;
  $('#dSpec').onchange = $('#dAvail').onchange = loadDoctors;
  if (!dLoc && navigator.permissions) navigator.permissions.query({ name: 'geolocation' }).then((r) => { if (r.state === 'granted') locate(); }).catch(() => {});
  loadDoctors();
}

function locate() {
  if (!navigator.geolocation) return toast('This browser cannot share your location.', 'error');
  const b = $('#dLocBtn'); if (b) b.disabled = true;
  navigator.geolocation.getCurrentPosition(
    (g) => { dLoc = { lat: g.coords.latitude, lng: g.coords.longitude }; if (b) b.disabled = false; loadDoctors(); },
    () => { if (b) b.disabled = false; toast('Location was blocked. Showing distances from campus.', 'info'); }, { timeout: 6000 });
}

async function loadDoctors() {
  if (!$('#dList')) return;
  const seq = ++dSeq, q = new URLSearchParams();
  if (dLoc) { q.set('lat', dLoc.lat); q.set('lng', dLoc.lng); }
  if ($('#dSpec').value) q.set('specialization', $('#dSpec').value);
  if ($('#dAvail').checked) q.set('availableOnly', '1');
  let r;
  try { r = await apiFetch('/doctors?' + q); } catch (e) { if (seq === dSeq && $('#dList')) $('#dList').innerHTML = empty('Could not load doctors', e.message); return; }
  if (seq !== dSeq || !$('#dList')) return; // a newer filter change (or another page) took over
  _docs = r.doctors;
  $('#dWhere').textContent = r.origin.usingYourLocation ? 'Distances are from your current location.' : 'Distances are from campus. Tap "Use my location" for exact distances.';
  $('#dList').innerHTML = _docs.length ? _docs.map((d) => docCard(d)).join('') : empty('No doctors match', $('#dAvail').checked ? 'Nobody is marked available right now. Untick "Available now" to see everyone.' : 'Try another speciality.');
  drawDocMap(r.origin);
  loadPlaces(r.origin, seq);
}

// The map is built once per visit; filter changes only swap the markers (rebuilding mid-animation crashes Leaflet).
function drawDocMap(o) {
  if (!window.L || !$('#dmap')) return;
  if (!dMap || dMap.getContainer() !== $('#dmap')) {
    dMap = L.map('dmap', { scrollWheelZoom: false }).setView([o.lat, o.lng], 14);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(dMap);
    dLayer = L.layerGroup().addTo(dMap);
  }
  dLayer.clearLayers();
  L.circleMarker([o.lat, o.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#E5483A', fillOpacity: 1 }).addTo(dLayer).bindPopup(o.usingYourLocation ? '<b>You are here</b>' : '<b>Campus</b>');
  const pts = [[o.lat, o.lng]];
  _docs.forEach((d) => { L.circleMarker([d.lat, d.lng], { radius: 8, color: '#fff', weight: 2, fillColor: d.available ? '#17794D' : '#8a94a6', fillOpacity: 1 }).addTo(dLayer).bindPopup(`<b>${esc(d.name)}</b><br>${esc(d.specialization)}<br>${fmtDist(d.distanceKm)} · ${d.available ? 'Available' : 'Not available'}`); pts.push([d.lat, d.lng]); });
  dMap.invalidateSize();
  dMap.fitBounds(pts.slice(0, 4), { padding: [30, 30], maxZoom: 16, animate: false });
}

async function loadPlaces(o, seq) {
  const box = $('#dPlaces'); if (!box) return;
  const key = o.lat.toFixed(3) + ',' + o.lng.toFixed(3);
  let r = dPlacesCache[key];
  if (!r) {
    try { r = await apiFetch(`/doctors/nearby-places?lat=${o.lat}&lng=${o.lng}&radius=5000`); } catch (e) { if (seq === dSeq && $('#dPlaces')) $('#dPlaces').innerHTML = empty('Could not load nearby clinics', e.message); return; }
    if (r.available) dPlacesCache[key] = r; // don't cache a failed lookup, so the next filter change retries
  }
  if (seq !== dSeq || !$('#dPlaces')) return;
  if (!r.available) { $('#dPlaces').innerHTML = empty('Live clinic lookup is unavailable', r.error || 'Try again in a moment.'); return; }
  if (!r.places.length) { $('#dPlaces').innerHTML = empty('No clinics found within 5 km', 'OpenStreetMap has no listed clinics here. Use the campus doctors above.'); return; }
  if (dMap && dLayer) r.places.forEach((p) => L.circleMarker([p.lat, p.lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#2A73C4', fillOpacity: 1 }).addTo(dLayer).bindPopup(`<b>${esc(p.name)}</b><br>${esc(label(p.kind))} · ${fmtDist(p.distanceKm)}`));
  $('#dPlaces').innerHTML = r.places.map((p) => `<div class="doc-card">${avatar(p.name)}<div class="grow"><b>${esc(p.name)}</b> <span class="pill info">${esc(label(p.kind))}</span>${p.emergency ? ' <span class="pill bad">Emergency</span>' : ''}
    <div class="meta">${esc(p.specialization ? label(p.specialization.split(';')[0]) + ' · ' : '')}${esc(p.address || 'Address not listed')}${p.openingHours ? ' · ' + esc(p.openingHours) : ''}</div>
    <div class="acts">${p.phone ? `<a class="btn sm" href="tel:${esc(String(p.phone).split(';')[0].replace(/[^+\d]/g, ''))}">Call</a>` : ''}<a class="btn sm" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}">${icon('pin')}Directions</a></div></div><div class="dist">${fmtDist(p.distanceKm)}<small>away</small></div></div>`).join('');
}

function bookDoc(id) {
  const d = _docs.find((x) => x.id === id); if (!d) return;
  window._bookDoc = id;
  modal('Book ' + d.name, `<form onsubmit="saveDocApt(event)"><p style="margin-top:0;color:var(--muted)">${esc(d.specialization)} · ${esc(d.hospital || '')}</p><div class="field"><label for="ar">Reason</label><textarea id="ar" rows="3" required placeholder="Fever since last night"></textarea></div>
    <div class="field"><label for="at">Preferred time</label><input id="at" placeholder="Tomorrow morning"></div><button class="btn pri" type="submit">Request appointment</button></form>`);
}
async function saveDocApt(e) { e.preventDefault(); try { await post('/care/appointments', { reason: $('#ar').value, preferredTime: $('#at').value, doctorId: window._bookDoc }); closeModal(); toast('Request sent to the doctor', 'success'); Shell.go('health'); } catch (er) { toast(er.message, 'error'); } }
