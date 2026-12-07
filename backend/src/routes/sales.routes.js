const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const v = require('../validators/sales.validator');
const cust = require('../controllers/customer.controller');
const menu = require('../controllers/menu.controller');
const ord = require('../controllers/order.controller');

router.use(authenticate);

// Customers
router.get('/customers', authorize('Sales', 'Manager', 'Accountant'), cust.list);
router.get('/customers/:id', authorize('Sales', 'Manager', 'Accountant'), cust.get);
router.post('/customers', authorize('Sales', 'Manager'), validate(v.customerCreate), cust.create);
router.put('/customers/:id', authorize('Sales', 'Manager'), validate(v.customerUpdate), cust.update);
router.delete('/customers/:id', authorize('Manager'), cust.remove);

// Menu
const menuRead = authorize('Sales', 'Manager', 'Kitchen', 'Accountant');
router.get('/menu/categories', menuRead, menu.listCategories);
router.post('/menu/categories', authorize('Manager'), validate(v.categorySchema), menu.createCategory);
router.get('/menu/items', menuRead, menu.list);
router.get('/menu/items/:id', menuRead, menu.get);
router.post('/menu/items', authorize('Manager'), validate(v.menuItemCreate), menu.create);
router.put('/menu/items/:id', authorize('Manager'), validate(v.menuItemUpdate), menu.update);
router.delete('/menu/items/:id', authorize('Manager'), menu.remove);

// Catering orders
const orderRead = authorize('Sales', 'Manager', 'Kitchen', 'Accountant');
router.get('/orders', orderRead, ord.list);
router.get('/orders/:id', orderRead, ord.get);
router.post('/orders', authorize('Sales', 'Manager'), validate(v.orderCreate), ord.create);
router.put('/orders/:id', authorize('Sales', 'Manager'), validate(v.orderUpdate), ord.update);
// Per-status role check happens inside the controller (Kitchen vs Sales)
router.post('/orders/:id/status', authorize('Sales', 'Manager', 'Kitchen'), validate(v.statusSchema), ord.changeStatus);

module.exports = router;
