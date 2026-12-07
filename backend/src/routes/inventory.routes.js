const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const v = require('../validators/inventory.validator');
const sup = require('../controllers/supplier.controller');
const inv = require('../controllers/inventory.controller');
const pur = require('../controllers/purchase.controller');

router.use(authenticate);

// Suppliers
router.get('/suppliers', authorize('Storekeeper', 'Manager', 'Accountant'), sup.list);
router.get('/suppliers/:id', authorize('Storekeeper', 'Manager', 'Accountant'), sup.get);
router.post('/suppliers', authorize('Storekeeper', 'Manager'), validate(v.supplierCreate), sup.create);
router.put('/suppliers/:id', authorize('Storekeeper', 'Manager'), validate(v.supplierUpdate), sup.update);
router.delete('/suppliers/:id', authorize('Manager'), sup.remove);

// Inventory
const invRead = authorize('Storekeeper', 'Kitchen', 'Manager', 'Accountant');
router.get('/inventory/items', invRead, inv.listItems);
router.get('/inventory/items/:id', invRead, inv.getItem);
router.post('/inventory/items', authorize('Storekeeper', 'Manager'), validate(v.itemCreate), inv.createItem);
router.put('/inventory/items/:id', authorize('Storekeeper', 'Manager'), validate(v.itemUpdate), inv.updateItem);
router.get('/inventory/movements', invRead, inv.listMovements);
router.post('/inventory/movements', authorize('Storekeeper', 'Kitchen', 'Manager'), validate(v.movementSchema), inv.addMovement);

// Purchase requests -> approval
router.get('/purchase/requests', authorize('Storekeeper', 'Kitchen', 'Manager', 'Accountant'), pur.listRequests);
router.get('/purchase/requests/:id', authorize('Storekeeper', 'Kitchen', 'Manager', 'Accountant'), pur.getRequest);
router.post('/purchase/requests', authorize('Storekeeper', 'Kitchen', 'Manager'), validate(v.requestSchema), pur.createRequest);
router.post('/purchase/requests/:id/approve', authorize('Manager'), pur.approveRequest);
router.post('/purchase/requests/:id/reject', authorize('Manager'), pur.rejectRequest);

// Purchase orders & goods received
const poRead = authorize('Storekeeper', 'Manager', 'Accountant');
router.get('/purchase/orders', poRead, pur.listOrders);
router.get('/purchase/orders/:id', poRead, pur.getOrder);
router.post('/purchase/orders', authorize('Storekeeper', 'Manager'), validate(v.poSchema), pur.createOrder);
router.post('/purchase/orders/:id/cancel', authorize('Manager'), pur.cancelOrder);
router.post('/purchase/orders/:id/receive', authorize('Storekeeper'), validate(v.receiptSchema), pur.receiveGoods);

// Supplier invoices
router.get('/purchase/invoices', authorize('Accountant', 'Manager'), pur.listInvoices);
router.post('/purchase/invoices', authorize('Accountant'), validate(v.invoiceSchema), pur.createInvoice);
router.post('/purchase/invoices/:id/pay', authorize('Accountant'), pur.payInvoice);

module.exports = router;
