const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireRole('student'));

router.get('/dashboard', (req, res) => {
  const nowIso = new Date().toISOString();

  const profile = db
    .prepare(
      `SELECT u.id, u.name, u.email, sp.intern_id, sp.internship_start, sp.internship_end,
              b.name AS batch_name, m.name AS mentor_name, m.email AS mentor_email
       FROM users u
       JOIN student_profiles sp ON sp.user_id = u.id
       LEFT JOIN batches b ON b.id = sp.batch_id
       LEFT JOIN users m ON m.id = sp.mentor_id
       WHERE u.id = ?`
    )
    .get(req.user.id);

  const assignments = db
    .prepare(
      `SELECT ta.status, ta.is_late, t.due_at
       FROM task_assignments ta
       JOIN tasks t ON t.id = ta.task_id
       WHERE ta.student_id = ?
         AND t.status = 'published'
         AND t.release_at <= ?`
    )
    .all(req.user.id, nowIso);

  let approved = 0;
  let submitted = 0;
  let needsChanges = 0;
  let pending = 0;
  let overdue = 0;

  for (const a of assignments) {
    const isOverdue = a.due_at < nowIso && (a.status === 'not_submitted' || a.status === 'needs_changes');
    if (isOverdue) overdue += 1;
    if (a.status === 'approved') approved += 1;
    else if (a.status === 'submitted') submitted += 1;
    else if (a.status === 'needs_changes') needsChanges += 1;
    else pending += 1;
  }

  res.json({
    profile,
    stats: {
      totalAssigned: assignments.length,
      approved,
      submitted,
      needsChanges,
      pending,
      overdue,
    },
  });
});

router.get('/tasks', (req, res) => {
  const nowIso = new Date().toISOString();

  const rows = db
    .prepare(
      `SELECT ta.id AS assignment_id, ta.status, ta.submitted_at, ta.approved_at, ta.is_late,
              t.id AS task_id, t.task_number, t.title, t.description, t.instructions,
              t.release_at, t.due_at, m.name AS mentor_name
       FROM task_assignments ta
       JOIN tasks t ON t.id = ta.task_id
       JOIN users m ON m.id = t.mentor_id
       WHERE ta.student_id = ?
         AND t.status = 'published'
         AND t.release_at <= ?
       ORDER BY t.task_number ASC`
    )
    .all(req.user.id, nowIso);

  const getSubs = db.prepare(
    `SELECT id, github_url, screenshot_urls, notes, attempt_number, submitted_at, mentor_feedback, reviewed_at
     FROM submissions
     WHERE assignment_id = ?
     ORDER BY attempt_number DESC`
  );

  const tasks = rows.map((r) => {
    const isOverdue =
      r.due_at < nowIso && (r.status === 'not_submitted' || r.status === 'needs_changes');
    const history = getSubs.all(r.assignment_id).map((s) => ({
      ...s,
      screenshot_urls: JSON.parse(s.screenshot_urls || '[]'),
    }));

    return {
      ...r,
      is_overdue: isOverdue,
      submissions: history,
    };
  });

  res.json({ tasks });
});

router.post('/tasks/:assignmentId/submit', (req, res) => {
  const assignmentId = Number(req.params.assignmentId);
  const { github_url, screenshot_urls, notes } = req.body || {};

  if (!github_url || !String(github_url).trim().startsWith('http')) {
    return res.status(400).json({ error: 'A valid GitHub repository URL (starting with http/https) is required' });
  }

  const assignment = db
    .prepare(
      `SELECT ta.id, ta.status, t.due_at, t.status AS task_status
       FROM task_assignments ta
       JOIN tasks t ON t.id = ta.task_id
       WHERE ta.id = ? AND ta.student_id = ?`
    )
    .get(assignmentId, req.user.id);

  if (!assignment || assignment.task_status !== 'published') {
    return res.status(404).json({ error: 'Task assignment not found' });
  }

  if (assignment.status === 'approved') {
    return res.status(400).json({ error: 'This task is already approved' });
  }

  const nowIso = new Date().toISOString();
  const isLate = nowIso > assignment.due_at ? 1 : 0;

  const prevAttempt = db
    .prepare('SELECT COALESCE(MAX(attempt_number), 0) AS max_att FROM submissions WHERE assignment_id = ?')
    .get(assignmentId).max_att;

  const cleanScreenshots = Array.isArray(screenshot_urls)
    ? screenshot_urls.map((u) => String(u).trim()).filter(Boolean).slice(0, 2)
    : [];

  db.prepare(
    `INSERT INTO submissions (assignment_id, github_url, screenshot_urls, notes, attempt_number, submitted_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    assignmentId,
    String(github_url).trim(),
    JSON.stringify(cleanScreenshots),
    String(notes || '').trim(),
    prevAttempt + 1,
    nowIso
  );

  db.prepare(
    `UPDATE task_assignments
     SET status = 'submitted', submitted_at = ?, is_late = ?
     WHERE id = ?`
  ).run(nowIso, isLate, assignmentId);

  res.status(201).json({
    message: isLate ? 'Work submitted (flagged as late)' : 'Work submitted successfully',
    is_late: Boolean(isLate),
    attempt_number: prevAttempt + 1,
  });
});

module.exports = router;
