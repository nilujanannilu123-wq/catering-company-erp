const db = require('../config/db');
const HttpError = require('../utils/httpError');
const { pageParams } = require('../utils/pagination');

exports.list = async (req, res, next) => {
  try {
    const { page, limit, offset } = pageParams(req.query, [], 'created_at');
    const unread = req.query.unread === 'true' ? ' AND is_read = false' : '';
    const total = (await db.query(
      `SELECT COUNT(*)::int n FROM notifications WHERE user_id=$1${unread}`, [req.user.id])).rows[0].n;
    const { rows } = await db.query(
      `SELECT * FROM notifications WHERE user_id=$1${unread}
       ORDER BY created_at DESC, id DESC LIMIT ${limit} OFFSET ${offset}`, [req.user.id]);
    res.json({ success: true, data: rows, meta: { page, limit, total } });
  } catch (e) { next(e); }
};

exports.unreadCount = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'SELECT COUNT(*)::int n FROM notifications WHERE user_id=$1 AND is_read=false', [req.user.id]);
    res.json({ success: true, data: { unread: rows[0].n } });
  } catch (e) { next(e); }
};

// Users can only touch their own notifications.
exports.markRead = async (req, res, next) => {
  try {
    const { rows } = await db.query(
      'UPDATE notifications SET is_read=true WHERE id=$1 AND user_id=$2 RETURNING id', [req.params.id, req.user.id]);
    if (!rows[0]) throw new HttpError(404, 'Notification not found');
    res.json({ success: true, message: 'Marked as read' });
  } catch (e) { next(e); }
};

exports.markAllRead = async (req, res, next) => {
  try {
    const r = await db.query('UPDATE notifications SET is_read=true WHERE user_id=$1 AND is_read=false', [req.user.id]);
    res.json({ success: true, message: `${r.rowCount} notification(s) marked as read` });
  } catch (e) { next(e); }
};
