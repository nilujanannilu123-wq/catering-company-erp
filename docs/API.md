# API reference

_Generated from the route files in `backend/src/routes/` – regenerate after changing routes (see the end of this file)._

## Conventions

- Base URL: `/api`. JSON in, JSON out. Authentication is an HTTP-only cookie `token` set by `POST /api/auth/login` (a `Authorization: Bearer <token>` header also works).
- Success: `{ "success": true, "data": ..., "meta": { "page", "limit", "total" } }` (`meta` only on paginated lists). Error: `{ "success": false, "message": "...", "errors": [{ "field", "message" }] }`.
- Status codes: 400 validation/business rule, 401 not signed in, 403 role not allowed, 404 not found, 409 duplicate or conflicting state, 429 too many login attempts.
- Lists accept `?page=&limit=` (limit max 100), `?q=` (search), `?sort=&dir=asc|desc` where listed, plus module filters (`status`, `from`, `to` …).
- Money is KWD with 3 decimals and is returned as strings (e.g. `"120.000"`). Dates are `YYYY-MM-DD`; times `HH:MM`; timestamps ISO 8601.
- **Admin can call every endpoint.** The Roles column lists who else can. "any user" = any signed-in user, "public" = no sign-in needed.

## Authentication

| Method | Endpoint | Roles | Body validator |
|---|---|---|---|
| POST | `/api/auth/login` | public | loginSchema |
| POST | `/api/auth/logout` | public |  |
| GET | `/api/auth/me` | any user |  |
| POST | `/api/auth/change-password` | any user | changePasswordSchema |

## HR: employees, attendance, payroll

| Method | Endpoint | Roles | Body validator |
|---|---|---|---|
| GET | `/api/employees` | HR, Manager, Accountant |  |
| GET | `/api/employees/:id` | HR, Manager, Accountant |  |
| POST | `/api/employees` | HR | employeeCreate |
| PUT | `/api/employees/:id` | HR | employeeUpdate |
| DELETE | `/api/employees/:id` | HR |  |
| GET | `/api/departments` | HR, Manager |  |
| POST | `/api/departments` | HR | departmentSchema |
| GET | `/api/attendance` | HR, Manager |  |
| POST | `/api/attendance` | HR, Manager | attendanceSchema |
| GET | `/api/payroll/runs` | HR, Accountant |  |
| GET | `/api/payroll/runs/:id` | HR, Accountant |  |
| POST | `/api/payroll/runs` | HR | payrollRunSchema |
| PATCH | `/api/payroll/items/:itemId` | HR | payrollItemSchema |
| POST | `/api/payroll/runs/:id/approve` | Accountant |  |
| POST | `/api/payroll/runs/:id/pay` | Accountant |  |

## Customers, menu, catering orders

| Method | Endpoint | Roles | Body validator |
|---|---|---|---|
| GET | `/api/customers` | Sales, Manager, Accountant |  |
| GET | `/api/customers/:id` | Sales, Manager, Accountant |  |
| POST | `/api/customers` | Sales, Manager | customerCreate |
| PUT | `/api/customers/:id` | Sales, Manager | customerUpdate |
| DELETE | `/api/customers/:id` | Manager |  |
| GET | `/api/menu/categories` | Sales, Manager, Kitchen, Accountant |  |
| POST | `/api/menu/categories` | Manager | categorySchema |
| GET | `/api/menu/items` | Sales, Manager, Kitchen, Accountant |  |
| GET | `/api/menu/items/:id` | Sales, Manager, Kitchen, Accountant |  |
| POST | `/api/menu/items` | Manager | menuItemCreate |
| PUT | `/api/menu/items/:id` | Manager | menuItemUpdate |
| DELETE | `/api/menu/items/:id` | Manager |  |
| GET | `/api/orders` | Sales, Manager, Kitchen, Accountant |  |
| GET | `/api/orders/:id` | Sales, Manager, Kitchen, Accountant |  |
| POST | `/api/orders` | Sales, Manager | orderCreate |
| PUT | `/api/orders/:id` | Sales, Manager | orderUpdate |
| POST | `/api/orders/:id/status` | Sales, Manager, Kitchen | statusSchema |

## Suppliers, inventory, purchasing

| Method | Endpoint | Roles | Body validator |
|---|---|---|---|
| GET | `/api/suppliers` | Storekeeper, Manager, Accountant |  |
| GET | `/api/suppliers/:id` | Storekeeper, Manager, Accountant |  |
| POST | `/api/suppliers` | Storekeeper, Manager | supplierCreate |
| PUT | `/api/suppliers/:id` | Storekeeper, Manager | supplierUpdate |
| DELETE | `/api/suppliers/:id` | Manager |  |
| GET | `/api/inventory/items` | Storekeeper, Kitchen, Manager, Accountant |  |
| GET | `/api/inventory/items/:id` | Storekeeper, Kitchen, Manager, Accountant |  |
| POST | `/api/inventory/items` | Storekeeper, Manager | itemCreate |
| PUT | `/api/inventory/items/:id` | Storekeeper, Manager | itemUpdate |
| GET | `/api/inventory/movements` | Storekeeper, Kitchen, Manager, Accountant |  |
| POST | `/api/inventory/movements` | Storekeeper, Kitchen, Manager | movementSchema |
| GET | `/api/purchase/requests` | Storekeeper, Kitchen, Manager, Accountant |  |
| GET | `/api/purchase/requests/:id` | Storekeeper, Kitchen, Manager, Accountant |  |
| POST | `/api/purchase/requests` | Storekeeper, Kitchen, Manager | requestSchema |
| POST | `/api/purchase/requests/:id/approve` | Manager |  |
| POST | `/api/purchase/requests/:id/reject` | Manager |  |
| GET | `/api/purchase/orders` | Storekeeper, Manager, Accountant |  |
| GET | `/api/purchase/orders/:id` | Storekeeper, Manager, Accountant |  |
| POST | `/api/purchase/orders` | Storekeeper, Manager | poSchema |
| POST | `/api/purchase/orders/:id/cancel` | Manager |  |
| POST | `/api/purchase/orders/:id/receive` | Storekeeper | receiptSchema |
| GET | `/api/purchase/invoices` | Accountant, Manager |  |
| POST | `/api/purchase/invoices` | Accountant | invoiceSchema |
| POST | `/api/purchase/invoices/:id/pay` | Accountant |  |

## Kitchen, vehicles, deliveries, invoices

| Method | Endpoint | Roles | Body validator |
|---|---|---|---|
| GET | `/api/kitchen/board` | Kitchen, Manager, Sales |  |
| GET | `/api/kitchen/recipes` | Kitchen, Manager, Storekeeper |  |
| GET | `/api/kitchen/recipes/:menuItemId` | Kitchen, Manager, Storekeeper |  |
| PUT | `/api/kitchen/recipes/:menuItemId` | Kitchen, Manager | recipeSchema |
| GET | `/api/kitchen/orders/:id/requirements` | Kitchen, Manager, Storekeeper |  |
| POST | `/api/kitchen/orders/:id/start` | Kitchen, Manager |  |
| GET | `/api/vehicles` | Manager, Sales, Kitchen, Accountant |  |
| POST | `/api/vehicles` | Manager | vehicleCreate |
| PUT | `/api/vehicles/:id` | Manager | vehicleUpdate |
| GET | `/api/deliveries` | Manager, Sales, Kitchen, Accountant |  |
| GET | `/api/deliveries/:id` | Manager, Sales, Kitchen, Accountant |  |
| POST | `/api/deliveries` | Manager, Sales | deliverySchedule |
| POST | `/api/deliveries/:id/dispatch` | Manager, Sales |  |
| POST | `/api/deliveries/:id/complete` | Manager, Sales | deliveryNotes |
| POST | `/api/deliveries/:id/fail` | Manager, Sales | deliveryNotes |
| GET | `/api/invoices` | Accountant, Manager, Sales |  |
| GET | `/api/invoices/:id` | Accountant, Manager, Sales |  |
| POST | `/api/invoices` | Accountant, Manager | invoiceCreate |
| POST | `/api/invoices/:id/payments` | Accountant | paymentSchema |
| POST | `/api/invoices/:id/void` | Accountant, Manager |  |

## Dashboard, notifications, branches, users, settings, accounting, reports

| Method | Endpoint | Roles | Body validator |
|---|---|---|---|
| GET | `/api/dashboard` | any user |  |
| GET | `/api/notifications` | any user |  |
| GET | `/api/notifications/unread-count` | any user |  |
| POST | `/api/notifications/read-all` | any user |  |
| POST | `/api/notifications/:id/read` | any user |  |
| GET | `/api/branches` | any user |  |
| GET | `/api/branches/:id` | any user |  |
| POST | `/api/branches` | Manager | branchCreate |
| PUT | `/api/branches/:id` | Manager | branchUpdate |
| DELETE | `/api/branches/:id` | Manager |  |
| GET | `/api/roles` | Admin only |  |
| GET | `/api/users` | Admin only |  |
| GET | `/api/users/:id` | Admin only |  |
| POST | `/api/users` | Admin only | userCreate |
| PUT | `/api/users/:id` | Admin only | userUpdate |
| POST | `/api/users/:id/reset-password` | Admin only | resetPassword |
| GET | `/api/settings` | Manager |  |
| PUT | `/api/settings` | Admin only | settingsSchema |
| GET | `/api/accounting/categories` | Accountant, Manager |  |
| POST | `/api/accounting/categories` | Accountant | categorySchema |
| GET | `/api/accounting/expenses` | Accountant, Manager |  |
| POST | `/api/accounting/expenses` | Accountant | expenseCreate |
| PUT | `/api/accounting/expenses/:id` | Accountant | expenseUpdate |
| DELETE | `/api/accounting/expenses/:id` | Accountant |  |
| GET | `/api/reports/profit-loss` | Accountant, Manager |  |
| GET | `/api/reports/sales` | Accountant, Manager |  |
| GET | `/api/reports/receivables` | Accountant, Manager |  |
| GET | `/api/reports/payables` | Accountant, Manager |  |
| GET | `/api/reports/inventory-valuation` | Accountant, Manager, Storekeeper |  |

## Regenerating this file

The tables are produced by a small script that reads `backend/src/routes/*.js`. Validator names refer to zod schemas in `backend/src/validators/`, which define the exact request fields.
