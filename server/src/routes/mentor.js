const express = require('express');
const db = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireAuth, requireRole('mentor'));

router.get('/students', (req, res) => {
  const students = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.is_active,
              sp.intern_id, sp.batch_id, sp.internship_start, sp.internship_end,
              b.name AS batch_name
       FROM student_profiles sp
       JOIN users u ON u.id = sp.user_id
       LEFT JOIN batches b ON b.id = sp.batch_id
       WHERE sp.mentor_id = ?
       ORDER BY sp.intern_id ASC`
    )
    .all(req.user.id);

  res.json({ students });
});

router.get('/tasks', (req, res) => {
  const tasks = db
    .prepare(
      `SELECT t.*, b.name AS batch_name,
              (SELECT COUNT(*) FROM task_assignments ta WHERE ta.task_id = t.id) AS assigned_count,
              (SELECT COUNT(*) FROM task_assignments ta WHERE ta.task_id = t.id AND ta.status = 'approved') AS approved_count,
              (SELECT COUNT(*) FROM task_assignments ta WHERE ta.task_id = t.id AND ta.status = 'submitted') AS submitted_count
       FROM tasks t
       LEFT JOIN batches b ON b.id = t.batch_id
       WHERE t.mentor_id = ?
       ORDER BY t.task_number ASC, t.created_at DESC`
    )
    .all(req.user.id);

  res.json({ tasks });
});

router.post('/tasks', (req, res) => {
  const {
    task_number,
    title,
    description,
    instructions,
    release_at,
    due_at,
    status,
    target_mode,
    batch_id,
    student_ids,
  } = req.body || {};

  if (!task_number || !title || !description || !due_at) {
    return res.status(400).json({ error: 'task_number, title, description, and due_at are required' });
  }

  const taskStatus = status === 'draft' ? 'draft' : 'published';
  const releaseIso = release_at ? new Date(release_at).toISOString() : new Date().toISOString();
  const dueIso = new Date(due_at).toISOString();

  let targetStudents = [];
  if (target_mode === 'individual' && Array.isArray(student_ids) && student_ids.length > 0) {
    const placeholders = student_ids.map(() => '?').join(',');
    targetStudents = db
      .prepare(
        `SELECT sp.user_id
         FROM student_profiles sp
         WHERE sp.mentor_id = ? AND sp.user_id IN (${placeholders})`
      )
      .all(req.user.id, ...student_ids.map(Number));
  } else if (batch_id) {
    targetStudents = db
      .prepare('SELECT user_id FROM student_profiles WHERE mentor_id = ? AND batch_id = ?')
      .all(req.user.id, Number(batch_id));
  } else {
    targetStudents = db
      .prepare('SELECT user_id FROM student_profiles WHERE mentor_id = ?')
      .all(req.user.id);
  }

  if (targetStudents.length === 0) {
    return res.status(400).json({ error: 'No assigned students match the selected target' });
  }

  const taskResult = db
    .prepare(
      `INSERT INTO tasks (mentor_id, batch_id, task_number, title, description, instructions, release_at, due_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      req.user.id,
      batch_id || null,
      Number(task_number),
      String(title).trim(),
      String(description).trim(),
      String(instructions || '').trim(),
      releaseIso,
      dueIso,
      taskStatus
    );

  const taskId = taskResult.lastInsertRowid;
  const insertAssign = db.prepare('INSERT INTO task_assignments (task_id, student_id) VALUES (?, ?)');
  for (const s of targetStudents) {
    insertAssign.run(taskId, s.user_id);
  }

  res.status(201).json({
    task: db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId),
    assigned_count: targetStudents.length,
  });
});

router.patch('/tasks/:id/publish', (req, res) => {
  const taskId = Number(req.params.id);
  const task = db.prepare('SELECT id FROM tasks WHERE id = ? AND mentor_id = ?').get(taskId, req.user.id);
  if (!task) return res.status(404).json({ error: 'Task not found' });

  db.prepare("UPDATE tasks SET status = 'published' WHERE id = ?").run(taskId);
  res.json({ message: 'Task published' });
});

router.get('/tracking', (req, res) => {
  const nowIso = new Date().toISOString();

  const students = db
    .prepare(
      `SELECT u.id, u.name, sp.intern_id, b.name AS batch_name
       FROM student_profiles sp
       JOIN users u ON u.id = sp.user_id
       LEFT JOIN batches b ON b.id = sp.batch_id
       WHERE sp.mentor_id = ?
       ORDER BY sp.intern_id ASC`
    )
    .all(req.user.id);

  const tasks = db
    .prepare(
      `SELECT id, task_number, title, due_at, release_at, status
       FROM tasks
       WHERE mentor_id = ? AND status = 'published'
       ORDER BY task_number ASC`
    )
    .all(req.user.id);

  const assignments = db
    .prepare(
      `SELECT ta.id, ta.task_id, ta.student_id, ta.status, ta.is_late, ta.submitted_at, ta.approved_at,
              t.due_at
       FROM task_assignments ta
       JOIN tasks t ON t.id = ta.task_id
       WHERE t.mentor_id = ? AND t.status = 'published'`
    )
    .all(req.user.id);

  const cellMap = {};
  const overdueList = [];
  const studentMap = Object.fromEntries(students.map((s) => [s.id, s]));
  const taskMap = Object.fromEntries(tasks.map((t) => [t.id, t]));

  for (const a of assignments) {
    const isOverdue =
      a.due_at < nowIso && (a.status === 'not_submitted' || a.status === 'needs_changes');
    const displayStatus = isOverdue ? 'overdue' : a.status;
    cellMap[`${a.student_id}_${a.task_id}`] = {
      assignment_id: a.id,
      status: displayStatus,
      raw_status: a.status,
      is_late: Boolean(a.is_late),
    };

    if (isOverdue && studentMap[a.student_id] && taskMap[a.task_id]) {
      const daysOverdue = Math.max(
        1,
        Math.ceil((Date.now() - new Date(a.due_at).getTime()) / (1000 * 60 * 60 * 24))
      );
      overdueList.push({
        assignment_id: a.id,
        student_id: a.student_id,
        student_name: studentMap[a.student_id].name,
        intern_id: studentMap[a.student_id].intern_id,
        task_number: taskMap[a.task_id].task_number,
        task_title: taskMap[a.task_id].title,
        due_at: a.due_at,
        days_overdue: daysOverdue,
      });
    }
  }

  res.json({ students, tasks, cellMap, overdueList });
});

router.get('/submissions', (req, res) => {
  const rows = db
    .prepare(
      `SELECT ta.id AS assignment_id, ta.status AS assignment_status, ta.is_late,
              t.id AS task_id, t.task_number, t.title AS task_title, t.due_at,
              u.id AS student_id, u.name AS student_name, sp.intern_id,
              s.id AS submission_id, s.github_url, s.screenshot_urls, s.notes,
              s.attempt_number, s.submitted_at, s.mentor_feedback, s.reviewed_at
       FROM task_assignments ta
       JOIN tasks t ON t.id = ta.task_id
       JOIN users u ON u.id = ta.student_id
       JOIN student_profiles sp ON sp.user_id = u.id
       JOIN submissions s ON s.assignment_id = ta.id
       WHERE t.mentor_id = ?
         AND s.id = (
           SELECT MAX(s2.id) FROM submissions s2 WHERE s2.assignment_id = ta.id
         )
       ORDER BY
         CASE WHEN ta.status = 'submitted' THEN 0 ELSE 1 END,
         s.submitted_at DESC`
    )
    .all(req.user.id);

  const submissions = rows.map((r) => ({
    ...r,
    screenshot_urls: JSON.parse(r.screenshot_urls || '[]'),
  }));

  res.json({ submissions });
});

router.post('/assignments/:assignmentId/review', (req, res) => {
  const assignmentId = Number(req.params.assignmentId);
  const { decision, feedback } = req.body || {};

  if (!['approved', 'needs_changes'].includes(decision)) {
    return res.status(400).json({ error: "Decision must be 'approved' or 'needs_changes'" });
  }

  const assignment = db
    .prepare(
      `SELECT ta.id
       FROM task_assignments ta
       JOIN tasks t ON t.id = ta.task_id
       WHERE ta.id = ? AND t.mentor_id = ?`
    )
    .get(assignmentId, req.user.id);

  if (!assignment) {
    return res.status(404).json({ error: 'Assignment not found or not authorized' });
  }

  const nowIso = new Date().toISOString();
  db.prepare(
    `UPDATE task_assignments
     SET status = ?, approved_at = ?
     WHERE id = ?`
  ).run(decision, decision === 'approved' ? nowIso : null, assignmentId);

  const latestSub = db
    .prepare('SELECT id FROM submissions WHERE assignment_id = ? ORDER BY attempt_number DESC LIMIT 1')
    .get(assignmentId);

  if (latestSub) {
    db.prepare('UPDATE submissions SET mentor_feedback = ?, reviewed_at = ? WHERE id = ?').run(
      String(feedback || '').trim(),
      nowIso,
      latestSub.id
    );
  }

  res.json({ message: `Submission marked as ${decision}` });
});

module.exports = router;
