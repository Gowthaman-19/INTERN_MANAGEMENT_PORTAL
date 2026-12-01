const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireRole('admin'));

function generateInternId() {
  const year = new Date().getFullYear();
  const prefix = `SPX-${year}-`;
  const row = db
    .prepare('SELECT intern_id FROM student_profiles WHERE intern_id LIKE ? ORDER BY intern_id DESC LIMIT 1')
    .get(`${prefix}%`);

  let nextNum = 1;
  if (row && row.intern_id) {
    const parts = row.intern_id.split('-');
    const parsed = parseInt(parts[2], 10);
    if (!Number.isNaN(parsed)) nextNum = parsed + 1;
  }
  return `${prefix}${String(nextNum).padStart(3, '0')}`;
}

router.get('/overview', (req, res) => {
  const totalStudents = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'student'").get().c;
  const totalMentors = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'mentor'").get().c;
  const totalBatches = db.prepare('SELECT COUNT(*) AS c FROM batches').get().c;
  const totalTasks = db.prepare("SELECT COUNT(*) AS c FROM tasks WHERE status = 'published'").get().c;

  const nowIso = new Date().toISOString();
  const overdueCount = db
    .prepare(
      `SELECT COUNT(*) AS c
       FROM task_assignments ta
       JOIN tasks t ON t.id = ta.task_id
       WHERE t.status = 'published'
         AND t.due_at < ?
         AND ta.status IN ('not_submitted', 'needs_changes')`
    )
    .get(nowIso).c;

  const pendingReviews = db
    .prepare("SELECT COUNT(*) AS c FROM task_assignments WHERE status = 'submitted'")
    .get().c;

  res.json({
    totalStudents,
    totalMentors,
    totalBatches,
    totalTasks,
    overdueCount,
    pendingReviews,
  });
});

router.get('/batches', (req, res) => {
  const batches = db
    .prepare(
      `SELECT b.*,
              (SELECT COUNT(*) FROM student_profiles sp WHERE sp.batch_id = b.id) AS student_count
       FROM batches b
       ORDER BY b.created_at DESC`
    )
    .all();
  res.json({ batches });
});

router.post('/batches', (req, res) => {
  const { name, start_date, end_date } = req.body || {};
  if (!name || !start_date || !end_date) {
    return res.status(400).json({ error: 'Batch name, start_date, and end_date are required' });
  }

  try {
    const result = db
      .prepare('INSERT INTO batches (name, start_date, end_date) VALUES (?, ?, ?)')
      .run(String(name).trim(), start_date, end_date);

    const batchId = result.lastInsertRowid;
    // Snapshot default settings for the new batch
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

    const batch = db.prepare('SELECT * FROM batches WHERE id = ?').get(batchId);
    res.status(201).json({ batch });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'A batch with this name already exists' });
    }
    throw err;
  }
});

router.get('/users', (req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.user_type, u.is_active, u.created_at, u.last_login,
              sp.intern_id, sp.batch_id, sp.mentor_id, sp.internship_start, sp.internship_end,
              b.name AS batch_name,
              m.name AS mentor_name
       FROM users u
       LEFT JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN batches b ON b.id = sp.batch_id
       LEFT JOIN users m ON m.id = sp.mentor_id
       ORDER BY u.role ASC, u.created_at DESC`
    )
    .all();

  res.json({ users });
});

router.post('/users', (req, res) => {
  const { name, email, password, role, batch_id, mentor_id } = req.body || {};
  if (!name || !email || !password || !['mentor', 'student', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Valid name, email, password, and role are required' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  const passwordHash = bcrypt.hashSync(String(password), 10);
  const userType = role === 'student' ? 'intern' : 'staff';

  const result = db
    .prepare('INSERT INTO users (name, email, password_hash, role, user_type) VALUES (?, ?, ?, ?, ?)')
    .run(String(name).trim(), normalizedEmail, passwordHash, role, userType);

  const userId = result.lastInsertRowid;

  let internId = null;
  if (role === 'student') {
    internId = generateInternId();
    let start = null;
    let end = null;
    if (batch_id) {
      const b = db.prepare('SELECT start_date, end_date FROM batches WHERE id = ?').get(batch_id);
      if (b) {
        start = b.start_date;
        end = b.end_date;
      }
    }
    db.prepare(
      `INSERT INTO student_profiles (user_id, intern_id, batch_id, mentor_id, internship_start, internship_end)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(userId, internId, batch_id || null, mentor_id || null, start, end);
  }

  db.prepare('INSERT INTO audit_logs (actor_id, action, entity, entity_id) VALUES (?, ?, ?, ?)').run(
    req.user.id,
    `create_${role}`,
    'users',
    userId
  );

  res.status(201).json({
    user: {
      id: userId,
      name: String(name).trim(),
      email: normalizedEmail,
      role,
      intern_id: internId,
    },
  });
});

router.patch('/students/:id/assign', (req, res) => {
  const studentId = Number(req.params.id);
  const { batch_id, mentor_id } = req.body || {};

  const student = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'student'").get(studentId);
  if (!student) {
    return res.status(404).json({ error: 'Student not found' });
  }

  let start = null;
  let end = null;
  if (batch_id) {
    const b = db.prepare('SELECT start_date, end_date FROM batches WHERE id = ?').get(batch_id);
    if (!b) return res.status(404).json({ error: 'Batch not found' });
    start = b.start_date;
    end = b.end_date;
  }

  if (mentor_id) {
    const m = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'mentor'").get(mentor_id);
    if (!m) return res.status(404).json({ error: 'Mentor not found' });
  }

  db.prepare(
    `UPDATE student_profiles
     SET batch_id = ?, mentor_id = ?,
         internship_start = COALESCE(?, internship_start),
         internship_end = COALESCE(?, internship_end)
     WHERE user_id = ?`
  ).run(batch_id || null, mentor_id || null, start, end, studentId);

  res.json({ message: 'Student assignment updated' });
});

router.patch('/users/:id/status', (req, res) => {
  const targetId = Number(req.params.id);
  const { is_active } = req.body || {};
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'You cannot deactivate your own account' });
  }
  db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(is_active ? 1 : 0, targetId);
  res.json({ message: 'User status updated' });
});

router.get('/tasks', (req, res) => {
  const nowIso = new Date().toISOString();
  const tasks = db
    .prepare(
      `SELECT t.*, m.name AS mentor_name, b.name AS batch_name,
              (SELECT COUNT(*) FROM task_assignments ta WHERE ta.task_id = t.id) AS assigned_count,
              (SELECT COUNT(*) FROM task_assignments ta WHERE ta.task_id = t.id AND ta.status = 'approved') AS approved_count,
              (SELECT COUNT(*) FROM task_assignments ta WHERE ta.task_id = t.id AND ta.status = 'submitted') AS submitted_count,
              (SELECT COUNT(*) FROM task_assignments ta WHERE ta.task_id = t.id AND t.due_at < ? AND ta.status IN ('not_submitted', 'needs_changes')) AS overdue_count
       FROM tasks t
       JOIN users m ON m.id = t.mentor_id
       LEFT JOIN batches b ON b.id = t.batch_id
       ORDER BY t.task_number DESC, t.created_at DESC`
    )
    .all(nowIso);

  const overdueList = db
    .prepare(
      `SELECT ta.id AS assignment_id, u.name AS student_name, sp.intern_id,
              t.task_number, t.title AS task_title, t.due_at, ta.status,
              m.name AS mentor_name
       FROM task_assignments ta
       JOIN tasks t ON t.id = ta.task_id
       JOIN users u ON u.id = ta.student_id
       JOIN student_profiles sp ON sp.user_id = u.id
       JOIN users m ON m.id = t.mentor_id
       WHERE t.status = 'published'
         AND t.due_at < ?
         AND ta.status IN ('not_submitted', 'needs_changes')
       ORDER BY t.due_at ASC`
    )
    .all(nowIso);

  res.json({ tasks, overdueList });
});

module.exports = router;
