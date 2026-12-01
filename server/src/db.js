const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');

const dbPath = path.resolve(__dirname, '..', process.env.DB_PATH || './data/spirex.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'mentor', 'student')),
      user_type TEXT NOT NULL DEFAULT 'intern',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login TEXT
    );

    CREATE TABLE IF NOT EXISTS batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS student_profiles (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      intern_id TEXT NOT NULL UNIQUE,
      batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
      mentor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      internship_start TEXT,
      internship_end TEXT
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mentor_id INTEGER NOT NULL REFERENCES users(id),
      batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
      task_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      instructions TEXT DEFAULT '',
      release_at TEXT NOT NULL,
      due_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft', 'published')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS task_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'not_submitted' CHECK(status IN ('not_submitted', 'submitted', 'approved', 'needs_changes')),
      submitted_at TEXT,
      approved_at TEXT,
      is_late INTEGER NOT NULL DEFAULT 0,
      UNIQUE(task_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assignment_id INTEGER NOT NULL REFERENCES task_assignments(id) ON DELETE CASCADE,
      github_url TEXT NOT NULL,
      screenshot_urls TEXT NOT NULL DEFAULT '[]',
      notes TEXT DEFAULT '',
      attempt_number INTEGER NOT NULL DEFAULT 1,
      submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
      mentor_feedback TEXT,
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id INTEGER REFERENCES batches(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      UNIQUE(batch_id, key)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      entity_id INTEGER,
      timestamp TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function seedIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM users').get();
  if (row.cnt > 0) return;

  const insertUser = db.prepare(
    'INSERT INTO users (name, email, password_hash, role, user_type) VALUES (?, ?, ?, ?, ?)'
  );

  const adminId = insertUser.run(
    'SpireX Admin',
    'admin@spirex.org',
    bcrypt.hashSync('Admin@123', 10),
    'admin',
    'staff'
  ).lastInsertRowid;

  const mentorId = insertUser.run(
    'Priya Sharma',
    'mentor@spirex.org',
    bcrypt.hashSync('Mentor@123', 10),
    'mentor',
    'staff'
  ).lastInsertRowid;

  const batchId = db
    .prepare('INSERT INTO batches (name, start_date, end_date) VALUES (?, ?, ?)')
    .run('2026-Winter-01', '2026-12-01', '2027-02-28').lastInsertRowid;

  // Default batch settings
  const defaultSettings = [
    ['required_task_completion_pct', '100'],
    ['count_late_approved_tasks', 'true'],
    ['allow_late_submissions', 'true'],
    ['minimum_attendance_pct', '75'],
    ['attendance_grace_minutes', '10'],
    ['late_attendance_weight', '1.0'],
    ['certificate_approval_mode', 'automatic'],
  ];
  const insertSetting = db.prepare('INSERT INTO settings (batch_id, key, value) VALUES (?, ?, ?)');
  for (const [k, v] of defaultSettings) {
    insertSetting.run(batchId, k, v);
  }

  const students = [
    { name: 'Aarav Patel', email: 'aarav@spirex.org', internId: 'SPX-2026-001' },
    { name: 'Diya Nair', email: 'diya@spirex.org', internId: 'SPX-2026-002' },
    { name: 'Rohan Verma', email: 'rohan@spirex.org', internId: 'SPX-2026-003' },
  ];

  const insertProfile = db.prepare(
    `INSERT INTO student_profiles (user_id, intern_id, batch_id, mentor_id, internship_start, internship_end)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  const studentIds = [];
  for (const s of students) {
    const uid = insertUser.run(
      s.name,
      s.email,
      bcrypt.hashSync('Student@123', 10),
      'student',
      'intern'
    ).lastInsertRowid;
    insertProfile.run(uid, s.internId, batchId, mentorId, '2026-12-01', '2027-02-28');
    studentIds.push(uid);
  }

  // Seed 3 sample tasks
  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const twoDaysAgo = new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
  const inThreeDays = new Date(now.getTime() + 72 * 60 * 60 * 1000).toISOString();

  const insertTask = db.prepare(
    `INSERT INTO tasks (mentor_id, batch_id, task_number, title, description, instructions, release_at, due_at, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published')`
  );
  const insertAssign = db.prepare(
    'INSERT INTO task_assignments (task_id, student_id, status, submitted_at, approved_at, is_late) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const insertSub = db.prepare(
    `INSERT INTO submissions (assignment_id, github_url, screenshot_urls, notes, attempt_number, submitted_at, mentor_feedback, reviewed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  // Task 1: past due, Aarav approved, Diya submitted, Rohan overdue
  const t1 = insertTask.run(
    mentorId,
    batchId,
    1,
    'Git & GitHub Workflow Setup',
    'Set up your local Git environment, SSH keys, and create your internship repository.',
    '1. Install Git and configure user.name & user.email.\n2. Create a public repo named spirex-internship.\n3. Push a README.md with your bio and goals.',
    twoDaysAgo,
    yesterday
  ).lastInsertRowid;

  const a1_1 = insertAssign.run(t1, studentIds[0], 'approved', twoDaysAgo, yesterday, 0).lastInsertRowid;
  insertSub.run(
    a1_1,
    'https://github.com/aarav-dev/spirex-internship',
    '["https://placehold.co/800x450?text=Git+Setup+Verified"]',
    'Configured SSH and pushed initial README.',
    1,
    twoDaysAgo,
    'Clean repository structure and clear README. Approved!',
    yesterday
  );

  const a1_2 = insertAssign.run(t1, studentIds[1], 'submitted', yesterday, null, 0).lastInsertRowid;
  insertSub.run(
    a1_2,
    'https://github.com/diya-nair/spirex-internship',
    '["https://placehold.co/800x450?text=Diya+Repo"]',
    'Completed setup and pushed README.',
    1,
    yesterday,
    null,
    null
  );

  // Rohan has not submitted Task 1 -> will show as Overdue!
  insertAssign.run(t1, studentIds[2], 'not_submitted', null, null, 0);

  // Task 2: due tomorrow, Aarav needs_changes, Diya & Rohan not_submitted
  const t2 = insertTask.run(
    mentorId,
    batchId,
    2,
    'Responsive Portfolio Landing Page',
    'Build a clean semantic HTML + Tailwind CSS landing page for your developer profile.',
    '1. Include Hero, Projects, and Contact sections.\n2. Ensure mobile and desktop responsiveness.\n3. Deploy or push source code to GitHub.',
    yesterday,
    tomorrow
  ).lastInsertRowid;

  const a2_1 = insertAssign.run(t2, studentIds[0], 'needs_changes', yesterday, null, 0).lastInsertRowid;
  insertSub.run(
    a2_1,
    'https://github.com/aarav-dev/portfolio-landing',
    '["https://placehold.co/800x450?text=Portfolio+v1"]',
    'First draft of portfolio page.',
    1,
    yesterday,
    'Good layout, but please fix mobile navbar alignment and add alt text to images.',
    now.toISOString()
  );
  insertAssign.run(t2, studentIds[1], 'not_submitted', null, null, 0);
  insertAssign.run(t2, studentIds[2], 'not_submitted', null, null, 0);

  // Task 3: due in 3 days, assigned to Aarav & Diya only (not Rohan, to demonstrate '-' dash)
  const t3 = insertTask.run(
    mentorId,
    batchId,
    3,
    'REST API Basics with Express',
    'Create a small Express.js CRUD API for a todo list with JSON responses.',
    '1. Initialize npm project.\n2. Implement GET, POST, PATCH, DELETE /todos.\n3. Test with curl or Postman and include screenshots.',
    now.toISOString(),
    inThreeDays
  ).lastInsertRowid;

  insertAssign.run(t3, studentIds[0], 'not_submitted', null, null, 0);
  insertAssign.run(t3, studentIds[1], 'not_submitted', null, null, 0);

  db.prepare('INSERT INTO audit_logs (actor_id, action, entity, entity_id) VALUES (?, ?, ?, ?)').run(
    adminId,
    'seed_database',
    'system',
    1
  );
}

initSchema();
seedIfEmpty();

module.exports = db;
