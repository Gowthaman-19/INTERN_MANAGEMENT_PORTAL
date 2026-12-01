const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = db
    .prepare('SELECT id, name, email, password_hash, role, user_type, is_active FROM users WHERE lower(email) = ?')
    .get(normalizedEmail);

  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  if (!user.is_active) {
    return res.status(403).json({ error: 'Your account has been deactivated. Contact Admin.' });
  }

  db.prepare("UPDATE users SET last_login = datetime('now') WHERE id = ?").run(user.id);

  let profile = null;
  if (user.role === 'student') {
    profile = db
      .prepare(
        `SELECT sp.intern_id, sp.batch_id, sp.mentor_id, sp.internship_start, sp.internship_end,
                b.name AS batch_name, m.name AS mentor_name
         FROM student_profiles sp
         LEFT JOIN batches b ON b.id = sp.batch_id
         LEFT JOIN users m ON m.id = sp.mentor_id
         WHERE sp.user_id = ?`
      )
      .get(user.id);
  }

  const token = signToken(user);
  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      user_type: user.user_type,
      profile,
    },
  });
});

router.get('/me', requireAuth, (req, res) => {
  let profile = null;
  if (req.user.role === 'student') {
    profile = db
      .prepare(
        `SELECT sp.intern_id, sp.batch_id, sp.mentor_id, sp.internship_start, sp.internship_end,
                b.name AS batch_name, m.name AS mentor_name
         FROM student_profiles sp
         LEFT JOIN batches b ON b.id = sp.batch_id
         LEFT JOIN users m ON m.id = sp.mentor_id
         WHERE sp.user_id = ?`
      )
      .get(req.user.id);
  }
  res.json({ user: { ...req.user, profile } });
});

router.post('/change-password', requireAuth, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword || String(newPassword).length < 6) {
    return res.status(400).json({ error: 'Current password and a new password (min 6 chars) are required' });
  }

  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(String(currentPassword), row.password_hash)) {
    return res.status(400).json({ error: 'Current password is incorrect' });
  }

  const newHash = bcrypt.hashSync(String(newPassword), 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, req.user.id);
  res.json({ message: 'Password updated successfully' });
});

module.exports = router;
