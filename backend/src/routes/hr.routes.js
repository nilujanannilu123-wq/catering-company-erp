const router = require('express').Router();
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const v = require('../validators/hr.validator');
const emp = require('../controllers/employee.controller');
const att = require('../controllers/attendance.controller');
const pay = require('../controllers/payroll.controller');

router.use(authenticate);

// Employees & departments
router.get('/employees', authorize('HR', 'Manager', 'Accountant'), emp.list);
router.get('/employees/:id', authorize('HR', 'Manager', 'Accountant'), emp.get);
router.post('/employees', authorize('HR'), validate(v.employeeCreate), emp.create);
router.put('/employees/:id', authorize('HR'), validate(v.employeeUpdate), emp.update);
router.delete('/employees/:id', authorize('HR'), emp.remove);
router.get('/departments', authorize('HR', 'Manager'), emp.listDepartments);
router.post('/departments', authorize('HR'), validate(v.departmentSchema), emp.createDepartment);

// Attendance
router.get('/attendance', authorize('HR', 'Manager'), att.list);
router.post('/attendance', authorize('HR', 'Manager'), validate(v.attendanceSchema), att.mark);

// Payroll
router.get('/payroll/runs', authorize('HR', 'Accountant'), pay.listRuns);
router.get('/payroll/runs/:id', authorize('HR', 'Accountant'), pay.getRun);
router.post('/payroll/runs', authorize('HR'), validate(v.payrollRunSchema), pay.generate);
router.patch('/payroll/items/:itemId', authorize('HR'), validate(v.payrollItemSchema), pay.updateItem);
router.post('/payroll/runs/:id/approve', authorize('Accountant'), pay.approve);
router.post('/payroll/runs/:id/pay', authorize('Accountant'), pay.markPaid);

module.exports = router;
