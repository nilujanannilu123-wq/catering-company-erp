const router = require('express').Router();

router.get('/health', (req, res) => res.json({ success: true, status: 'ok' }));
router.use('/auth', require('./auth.routes'));
router.use('/', require('./hr.routes')); // employees, departments, attendance, payroll
router.use('/', require('./sales.routes')); // customers, menu, catering orders
router.use('/', require('./inventory.routes')); // suppliers, inventory, purchase
router.use('/', require('./ops.routes')); // kitchen, vehicles, deliveries, invoices, payments
router.use('/', require('./admin.routes')); // dashboard, notifications, branches, users, settings, accounting, reports

module.exports = router;
