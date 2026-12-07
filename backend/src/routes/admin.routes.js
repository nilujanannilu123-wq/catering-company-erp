const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const v = require('../validators/admin.validator');
const branch = require('../controllers/branch.controller');
const user = require('../controllers/user.controller');
const settings = require('../controllers/settings.controller');
const notif = require('../controllers/notification.controller');
const acc = require('../controllers/accounting.controller');
const rep = require('../controllers/report.controller');
const dash = require('../controllers/dashboard.controller');

router.use(authenticate);

// Dashboard (sections filtered by role) & notifications (own only)
router.get('/dashboard', dash.get);
router.get('/notifications', notif.list);
router.get('/notifications/unread-count', notif.unreadCount);
router.post('/notifications/read-all', notif.markAllRead);
router.post('/notifications/:id/read', notif.markRead);

// Branches
router.get('/branches', branch.list);
router.get('/branches/:id', branch.get);
router.post('/branches', authorize('Manager'), validate(v.branchCreate), branch.create);
router.put('/branches/:id', authorize('Manager'), validate(v.branchUpdate), branch.update);
router.delete('/branches/:id', authorize('Manager'), branch.remove);

// Users & roles: Admin only (authorize() with no roles lets only Admin through)
router.get('/roles', authorize(), user.listRoles);
router.get('/users', authorize(), user.list);
router.get('/users/:id', authorize(), user.get);
router.post('/users', authorize(), validate(v.userCreate), user.create);
router.put('/users/:id', authorize(), validate(v.userUpdate), user.update);
router.post('/users/:id/reset-password', authorize(), validate(v.resetPassword), user.resetPassword);

// Settings
router.get('/settings', authorize('Manager'), settings.get);
router.put('/settings', authorize(), validate(v.settingsSchema), settings.update);

// Accounting
router.get('/accounting/categories', authorize('Accountant', 'Manager'), acc.listCategories);
router.post('/accounting/categories', authorize('Accountant'), validate(v.categorySchema), acc.createCategory);
router.get('/accounting/expenses', authorize('Accountant', 'Manager'), acc.list);
router.post('/accounting/expenses', authorize('Accountant'), validate(v.expenseCreate), acc.create);
router.put('/accounting/expenses/:id', authorize('Accountant'), validate(v.expenseUpdate), acc.update);
router.delete('/accounting/expenses/:id', authorize('Accountant'), acc.remove);

// Reports
const fin = authorize('Accountant', 'Manager');
router.get('/reports/profit-loss', fin, rep.profitLoss);
router.get('/reports/sales', fin, rep.sales);
router.get('/reports/receivables', fin, rep.receivables);
router.get('/reports/payables', fin, rep.payables);
router.get('/reports/inventory-valuation', authorize('Accountant', 'Manager', 'Storekeeper'), rep.inventoryValuation);

module.exports = router;
