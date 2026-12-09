const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const DB_PATH = path.join(__dirname, 'data', 'db.json');

const EMPTY_DB = {
  users: [],       // { id, email, passwordHash, role }
  profiles: [],     // { userId, role, ...role-specific fields }
  emergencies: [],  // { id, studentId, type, description, priority, status, location, timeline: [], createdAt }
  hospitals: [],    // { id, name, distanceKm, network, emergencyService }
  policies: [],     // { id, studentId, provider, memberId, validFrom, validUntil, status }
  checkins: [], notices: [], appointments: [], requests: [],
  doctors: [],      // { id, userId|null, name, specialization, hospital, phone, address, lat, lng, available, hours, source }
  emailLog: [],     // { id, to, subject, kind, status, at }
  activity: [],     // { id, at, action, actor, role, method, path, status, ok, ip }
  claims: []        // { id, studentId, hospitalId, incidentId, status, documents: [], timeline: [], createdAt }
};

let idCounter = Date.now();
function genId(prefix) {
  idCounter += 1;
  return `${prefix}_${idCounter.toString(36)}`;
}

function seed(db) {
  const hash = bcrypt.hashSync('password123', 10);

  const demoAccounts = [
    {
      user: { id: 'usr_student1', email: 'student@hostelcare.edu', passwordHash: hash, role: 'student' },
      profile: { userId: 'usr_student1', role: 'student', name: 'Aditi Sharma', course: 'B.Tech CSE', rollNo: '2026-CS-104', section: 'Sec B', hostelName: 'Hostel B', roomNo: '214', floor: '2nd Floor' }
    },
    {
      user: { id: 'usr_warden1', email: 'warden@hostelcare.edu', passwordHash: hash, role: 'warden' },
      profile: { userId: 'usr_warden1', role: 'warden', name: 'Ramesh Iyer', hostelName: 'Hostel B', block: 'Block B', contact: '+91 9876543210' }
    },
    {
      user: { id: 'usr_teacher1', email: 'teacher@hostelcare.edu', passwordHash: hash, role: 'teacher' },
      profile: { userId: 'usr_teacher1', role: 'teacher', name: 'Prof. Kabir Rao', department: 'Computer Science', designation: 'Associate Professor', assignedHostel: 'Block B' }
    },
    {
      user: { id: 'usr_doctor1', email: 'doctor@hostelcare.edu', passwordHash: hash, role: 'doctor' },
      profile: { userId: 'usr_doctor1', role: 'doctor', name: 'Dr. Meera Joshi', specialization: 'General Physician', hospital: 'Campus Wellness Centre' }
    },
    {
      user: { id: 'usr_admin1', email: 'admin@hostelcare.edu', passwordHash: hash, role: 'admin' },
      profile: { userId: 'usr_admin1', role: 'admin', name: 'Priya Nair', designation: 'College Administrator' }
    }
  ];

  demoAccounts.forEach(acc => {
    db.users.push(acc.user);
    db.profiles.push(acc.profile);
  });

  db.hospitals.push(
    { id: genId('hos'), name: 'City General Hospital', distanceKm: 1.2, network: true, emergencyService: true },
    { id: genId('hos'), name: "St. Mary's Care", distanceKm: 3.8, network: false, emergencyService: true },
    { id: genId('hos'), name: 'Apollo Wellness Centre', distanceKm: 2.4, network: true, emergencyService: false }
  );

  return db;
}

function loadDB() {
  if (!fs.existsSync(DB_PATH)) {
    const fresh = seed(structuredClone(EMPTY_DB));
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(fresh, null, 2));
    return fresh;
  }
  const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  let changed = false;
  ['checkins', 'notices', 'appointments', 'requests', 'doctors', 'emailLog', 'activity'].forEach((k) => { if (!db[k]) { db[k] = []; changed = true; } });
  if (ensureDemoPeople(db)) changed = true;
  if (ensureDoctors(db)) changed = true;
  if (changed) fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
  return db;
}

// Adds extra demo people once, so the admin directory has real rows to show. Never touches existing accounts.
function ensureDemoPeople(db) {
  if (db.users.some((u) => u.id === 'usr_demo_s1')) return false;
  const hash = bcrypt.hashSync('password123', 10);
  const now = Date.now();
  const people = [
    ['s1', 'student', 'rohit@hostelcare.edu', { name: 'Rohit Kumar', course: 'B.Tech ECE', rollNo: '2026-EC-108', section: 'Sec A', hostelName: 'Hostel A', roomNo: '108', floor: '1st Floor' }],
    ['s2', 'student', 'sneha@hostelcare.edu', { name: 'Sneha Gupta', course: 'BBA', rollNo: '2026-BB-302', section: 'Sec C', hostelName: 'Hostel C', roomNo: '302', floor: '3rd Floor' }],
    ['s3', 'student', 'arjun@hostelcare.edu', { name: 'Arjun Mehta', course: 'B.Sc Physics', rollNo: '2026-PH-221', section: 'Sec B', hostelName: 'Hostel A', roomNo: '221', floor: '2nd Floor' }],
    ['s4', 'student', 'nisha@hostelcare.edu', { name: 'Nisha Verma', course: 'B.Tech CSE', rollNo: '2026-CS-117', section: 'Sec B', hostelName: 'Hostel B', roomNo: '117', floor: '1st Floor' }],
    ['w1', 'warden', 'warden.a@hostelcare.edu', { name: 'Sunita Rawat', hostelName: 'Hostel A', block: 'Block A', contact: '+91 9811122233' }],
    ['t1', 'teacher', 'teacher2@hostelcare.edu', { name: 'Dr. Anita Desai', department: 'Management', designation: 'Professor', assignedHostel: 'Block C' }],
    ['d1', 'doctor', 'doctor2@hostelcare.edu', { name: 'Dr. Vikram Sethi', specialization: 'Psychiatrist', hospital: 'Campus Wellness Centre' }]
  ];
  people.forEach(([k, role, email, profile], i) => {
    const id = 'usr_demo_' + k;
    db.users.push({ id, email, passwordHash: hash, role, createdAt: new Date(now - (i + 2) * 86400000 * 9).toISOString() });
    db.profiles.push({ userId: id, role, ...profile });
  });
  return true;
}

// Campus position. Doctors are seeded around it; change CAMPUS_LAT / CAMPUS_LNG in .env to move everything.
const campus = () => ({ lat: Number(process.env.CAMPUS_LAT) || 28.545, lng: Number(process.env.CAMPUS_LNG) || 77.1926 });

// Builds the doctor directory the first time, and gives every doctor *account* a directory entry
// (so a newly registered doctor shows up for students automatically). Never overwrites existing entries.
function ensureDoctors(db) {
  let changed = false;
  const c = campus();
  const at = (dLat, dLng) => ({ lat: +(c.lat + dLat).toFixed(5), lng: +(c.lng + dLng).toFixed(5) });
  if (!db.doctors.length) {
    const seedDocs = [
      { userId: 'usr_doctor1', name: 'Dr. Meera Joshi', specialization: 'General Physician', hospital: 'Campus Wellness Centre', phone: '+91 90000 10001', address: 'Inside campus, near Hostel B', ...at(-0.0018, 0.0022), available: true, hours: '9:00 am - 6:00 pm', source: 'campus' },
      { userId: 'usr_demo_d1', name: 'Dr. Vikram Sethi', specialization: 'Psychiatrist', hospital: 'Campus Wellness Centre', phone: '+91 90000 10002', address: 'Inside campus, near Hostel B', ...at(-0.0018, 0.0022), available: false, hours: '11:00 am - 4:00 pm', source: 'campus' },
      { userId: null, name: 'Dr. Anil Kapoor', specialization: 'Cardiologist', hospital: 'City General Hospital', phone: '+91 90000 10003', address: 'Main Road, 1.2 km from campus', ...at(0.0090, 0.0070), available: true, hours: '10:00 am - 8:00 pm', source: 'network' },
      { userId: null, name: 'Dr. Farah Khan', specialization: 'Dermatologist', hospital: 'Apollo Wellness Centre', phone: '+91 90000 10004', address: 'Sector 5, 2.4 km from campus', ...at(-0.0070, -0.0090), available: true, hours: '10:00 am - 5:00 pm', source: 'network' },
      { userId: null, name: 'Dr. Rajiv Menon', specialization: 'Orthopedic', hospital: "St. Mary's Care", phone: '+91 90000 10005', address: 'Church Road, 3.8 km from campus', ...at(0.0160, 0.0150), available: true, hours: '9:00 am - 3:00 pm', source: 'network' },
      { userId: null, name: 'Dr. Sana Iqbal', specialization: 'Dentist', hospital: 'SmileCare Clinic', phone: '+91 90000 10006', address: 'Market Square, 0.6 km from campus', ...at(0.0020, -0.0050), available: true, hours: '10:00 am - 7:00 pm', source: 'network' },
      { userId: null, name: 'Dr. Pooja Bhatt', specialization: 'ENT Specialist', hospital: 'City General Hospital', phone: '+91 90000 10007', address: 'Main Road, 1.2 km from campus', ...at(0.0092, 0.0068), available: false, hours: '2:00 pm - 8:00 pm', source: 'network' }
    ];
    seedDocs.forEach((d) => db.doctors.push({ id: genId('doc'), updatedAt: new Date().toISOString(), ...d }));
    changed = true;
  }
  db.users.filter((u) => u.role === 'doctor').forEach((u) => {
    if (db.doctors.some((d) => d.userId === u.id)) return;
    const p = db.profiles.find((x) => x.userId === u.id) || {};
    db.doctors.push({ id: genId('doc'), userId: u.id, name: p.name || u.email, specialization: p.specialization || 'General Physician', hospital: p.hospital || 'Campus Wellness Centre', phone: '', address: '', ...at(-0.0018, 0.0022), available: true, hours: '9:00 am - 5:00 pm', source: 'campus', updatedAt: new Date().toISOString() });
    changed = true;
  });
  return changed;
}

function saveDB(db) {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

module.exports = { loadDB, saveDB, genId, seed, campus, ensureDoctors };
