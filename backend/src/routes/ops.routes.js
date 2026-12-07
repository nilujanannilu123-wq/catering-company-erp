const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const v = require('../validators/ops.validator');
const kit = require('../controllers/kitchen.controller');
const del = require('../controllers/delivery.controller');
const bill = require('../controllers/billing.controller');

router.use(authenticate);

// Kitchen
router.get('/kitchen/board', authorize('Kitchen', 'Manager', 'Sales'), kit.board);
router.get('/kitchen/recipes', authorize('Kitchen', 'Manager', 'Storekeeper'), kit.listRecipes);
router.get('/kitchen/recipes/:menuItemId', authorize('Kitchen', 'Manager', 'Storekeeper'), kit.getRecipe);
router.put('/kitchen/recipes/:menuItemId', authorize('Kitchen', 'Manager'), validate(v.recipeSchema), kit.saveRecipe);
router.get('/kitchen/orders/:id/requirements', authorize('Kitchen', 'Manager', 'Storekeeper'), kit.requirements);
router.post('/kitchen/orders/:id/start', authorize('Kitchen', 'Manager'), kit.startPreparation);

// Vehicles & deliveries
const delRead = authorize('Manager', 'Sales', 'Kitchen', 'Accountant');
const delWrite = authorize('Manager', 'Sales');
router.get('/vehicles', delRead, del.listVehicles);
router.post('/vehicles', authorize('Manager'), validate(v.vehicleCreate), del.createVehicle);
router.put('/vehicles/:id', authorize('Manager'), validate(v.vehicleUpdate), del.updateVehicle);
router.get('/deliveries', delRead, del.list);
router.get('/deliveries/:id', delRead, del.get);
router.post('/deliveries', delWrite, validate(v.deliverySchedule), del.schedule);
router.post('/deliveries/:id/dispatch', delWrite, del.dispatch);
router.post('/deliveries/:id/complete', delWrite, validate(v.deliveryNotes), del.complete);
router.post('/deliveries/:id/fail', delWrite, validate(v.deliveryNotes), del.fail);

// Invoices & payments
const billRead = authorize('Accountant', 'Manager', 'Sales');
router.get('/invoices', billRead, bill.list);
router.get('/invoices/:id', billRead, bill.get);
router.post('/invoices', authorize('Accountant', 'Manager'), validate(v.invoiceCreate), bill.create);
router.post('/invoices/:id/payments', authorize('Accountant'), validate(v.paymentSchema), bill.addPayment);
router.post('/invoices/:id/void', authorize('Accountant', 'Manager'), bill.voidInvoice);

module.exports = router;
