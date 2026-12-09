const express = require('express');
const { loadDB, saveDB, genId, campus } = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(authenticate);

/* ---------- helpers ---------- */
const toRad = (d) => (d * Math.PI) / 180;
function km(a, b) { // haversine
  const R = 6371, dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function origin(q) {
  const lat = parseFloat(q.lat), lng = parseFloat(q.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng, fromUser: true };
  return { ...campus(), fromUser: false };
}
const clean = (d, o) => ({ ...d, distanceKm: +km(o, d).toFixed(2) });
const num = (v) => (v === '' || v == null ? NaN : Number(v));

/* ---------- GET /api/doctors ----------
   ?lat&lng            where the student is (defaults to the campus)
   ?availableOnly=1    only doctors marked available right now
   ?specialization=    exact match, case-insensitive
   ?radiusKm=          0/absent = no limit
   ?limit=             default 30
   Nearest first. */
router.get('/', (req, res) => {
  const db = loadDB(), o = origin(req.query);
  const spec = String(req.query.specialization || '').toLowerCase();
  const radius = parseFloat(req.query.radiusKm) || 0;
  const limit = Math.min(parseInt(req.query.limit, 10) || 30, 100);
  let list = db.doctors.map((d) => clean(d, o));
  if (req.query.availableOnly === '1' || req.query.availableOnly === 'true') list = list.filter((d) => d.available);
  if (spec) list = list.filter((d) => d.specialization.toLowerCase() === spec);
  if (radius) list = list.filter((d) => d.distanceKm <= radius);
  list.sort((a, b) => a.distanceKm - b.distanceKm);
  res.json({ origin: { lat: o.lat, lng: o.lng, usingYourLocation: o.fromUser }, count: list.length, doctors: list.slice(0, limit) });
});

router.get('/specializations', (req, res) => {
  const db = loadDB();
  res.json({ specializations: [...new Set(db.doctors.map((d) => d.specialization))].sort() });
});

/* ---------- GET /api/doctors/nearby-places ----------
   Real clinics, doctors and hospitals around a point, from OpenStreetMap (Overpass API - free, no key).
   ?lat&lng (required)  ?radius=metres (default 5000, max 20000) */
const placesCache = new Map(); // key -> { at, data }
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
router.get('/nearby-places', async (req, res) => {
  const lat = parseFloat(req.query.lat), lng = parseFloat(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return res.status(400).json({ error: 'lat and lng are required.' });
  const radius = Math.min(Math.max(parseInt(req.query.radius, 10) || 5000, 500), 20000);
  const key = `${lat.toFixed(2)},${lng.toFixed(2)},${radius}`; // ~1 km grid so nearby students share one lookup
  const hit = placesCache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60 * 1000) return res.json({ ...hit.data, cached: true });

  const query = `[out:json][timeout:12];(node["amenity"~"^(doctors|clinic|hospital)$"](around:${radius},${lat},${lng});way["amenity"~"^(doctors|clinic|hospital)$"](around:${radius},${lat},${lng}););out center 80;`;
  let json = null, lastErr = '';
  for (const url of OVERPASS) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
      const r = await fetch(url, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'HostelCare/1.0 (campus health app)' }, body: 'data=' + encodeURIComponent(query) });
      clearTimeout(t);
      if (!r.ok) { lastErr = `Overpass answered ${r.status}`; continue; }
      json = await r.json(); break;
    } catch (e) { lastErr = e.name === 'AbortError' ? 'timed out' : e.message; }
  }
  if (!json) return res.json({ source: 'openstreetmap', available: false, error: `Live clinic lookup is unavailable right now (${lastErr}).`, places: [] });

  const o = { lat, lng }, seen = new Set();
  const places = (json.elements || []).map((el) => {
    const t = el.tags || {}, p = { lat: el.lat ?? (el.center && el.center.lat), lng: el.lon ?? (el.center && el.center.lon) };
    if (!t.name || p.lat == null) return null;
    const addr = [t['addr:housenumber'], t['addr:street'], t['addr:suburb'] || t['addr:city']].filter(Boolean).join(' ');
    return {
      id: `osm_${el.type}_${el.id}`, name: t.name, kind: t.amenity, specialization: t['healthcare:speciality'] || t.speciality || '',
      phone: t.phone || t['contact:phone'] || '', openingHours: t.opening_hours || '', emergency: t.emergency === 'yes', address: addr, website: t.website || t['contact:website'] || '',
      lat: p.lat, lng: p.lng, distanceKm: +km(o, p).toFixed(2)
    };
  }).filter((p) => { if (!p || seen.has(p.name + p.kind)) return false; seen.add(p.name + p.kind); return true; })
    .sort((a, b) => a.distanceKm - b.distanceKm).slice(0, 25);

  const data = { source: 'openstreetmap', available: true, origin: o, radiusMeters: radius, count: places.length, places };
  placesCache.set(key, { at: Date.now(), data });
  res.json(data);
});

/* ---------- Doctor's own entry (availability toggle) ---------- */
router.get('/me', requireRole('doctor'), (req, res) => {
  const d = loadDB().doctors.find((x) => x.userId === req.user.id);
  if (!d) return res.status(404).json({ error: 'No doctor entry for this account.' });
  res.json({ doctor: d });
});

router.patch('/me', requireRole('doctor'), (req, res) => {
  const db = loadDB();
  const d = db.doctors.find((x) => x.userId === req.user.id);
  if (!d) return res.status(404).json({ error: 'No doctor entry for this account.' });
  applyEdit(d, req.body || {});
  const prof = db.profiles.find((p) => p.userId === req.user.id);
  if (prof && d.hospital) prof.hospital = d.hospital;
  saveDB(db);
  res.json({ doctor: d });
});

function applyEdit(d, b) {
  if (typeof b.available === 'boolean') d.available = b.available;
  ['name', 'specialization', 'hospital', 'phone', 'address', 'hours'].forEach((k) => { if (typeof b[k] === 'string') d[k] = b[k].trim().slice(0, 120); });
  const lat = num(b.lat), lng = num(b.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) { d.lat = lat; d.lng = lng; }
  d.updatedAt = new Date().toISOString();
}

/* ---------- Admin management of the directory ---------- */
router.post('/', requireRole('admin'), (req, res) => {
  const b = req.body || {};
  if (!b.name || !b.specialization) return res.status(400).json({ error: 'name and specialization are required.' });
  const c = campus(), db = loadDB();
  const d = { id: genId('doc'), userId: null, name: '', specialization: '', hospital: '', phone: '', address: '', lat: c.lat, lng: c.lng, available: true, hours: '9:00 am - 5:00 pm', source: 'network' };
  applyEdit(d, b);
  db.doctors.push(d); saveDB(db);
  res.status(201).json({ doctor: d });
});

router.patch('/:id', requireRole('admin'), (req, res) => {
  const db = loadDB(), d = db.doctors.find((x) => x.id === req.params.id);
  if (!d) return res.status(404).json({ error: 'Doctor not found.' });
  applyEdit(d, req.body || {}); saveDB(db);
  res.json({ doctor: d });
});

router.delete('/:id', requireRole('admin'), (req, res) => {
  const db = loadDB(), n = db.doctors.length;
  db.doctors = db.doctors.filter((x) => x.id !== req.params.id);
  if (db.doctors.length === n) return res.status(404).json({ error: 'Doctor not found.' });
  saveDB(db); res.json({ ok: true });
});

module.exports = router;
