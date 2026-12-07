const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const db = require('../config/db');
const HttpError = require('../utils/httpError');
const audit = require('../utils/audit');

const cookieOpts = () => ({
  httpOnly: true, sameSite: 'lax', secure: env.cookieSecure, maxAge: 8 * 3600 * 1000,
});

exports.login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const { rows } = await db.query(
      `SELECT u.id, u.name, u.email, u.password_hash, u.is_active, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.email = $1`, [email]);
    const user = rows[0];
    const ok = user && user.is_active && await bcrypt.compare(password, user.password_hash);
    if (!ok) throw new HttpError(401, 'Invalid email or password');

    const token = jwt.sign({ sub: user.id }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });
    await db.query('UPDATE users SET last_login = now() WHERE id = $1', [user.id]);
    req.user = { id: user.id };
    await audit(req, 'LOGIN', 'user', user.id);

    res.cookie('token', token, cookieOpts()).json({
      success: true,
      data: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (e) { next(e); }
};

exports.logout = (req, res) => {
  res.clearCookie('token').json({ success: true, message: 'Logged out' });
};

exports.me = (req, res) => res.json({ success: true, data: req.user });

exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const { rows } = await db.query('SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
    if (!(await bcrypt.compare(currentPassword, rows[0].password_hash)))
      throw new HttpError(400, 'Current password is incorrect');
    const hash = await bcrypt.hash(newPassword, 12);
    await db.query('UPDATE users SET password_hash=$1 WHERE id=$2', [hash, req.user.id]);
    await audit(req, 'CHANGE_PASSWORD', 'user', req.user.id);
    res.json({ success: true, message: 'Password updated' });
  } catch (e) { next(e); }
};
