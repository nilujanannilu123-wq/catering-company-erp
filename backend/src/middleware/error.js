const { ZodError } = require('zod');

function notFound(req, res) {
  res.status(404).json({ success: false, message: 'Route not found' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false, message: 'Validation failed',
      errors: err.errors.map(e => ({ field: e.path.join('.'), message: e.message })),
    });
  }
  if (err.code === '23505') return res.status(409).json({ success: false, message: 'Duplicate record' });
  if (err.code === '23503') return res.status(409).json({ success: false, message: 'Related record not found or in use' });

  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    success: false,
    message: status === 500 ? 'Internal server error' : err.message,
  });
}
module.exports = { notFound, errorHandler };
