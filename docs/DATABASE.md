# Database

PostgreSQL. The schema lives in `backend/migrations/*.sql` and is applied in order by `npm run migrate` (each file runs in a transaction and is recorded in `schema_migrations`). Never edit an applied migration; add a new numbered file instead.

Money columns are `NUMERIC(12,3)` (KWD fils). Dates are `DATE`, event/audit times `TIMESTAMPTZ`. Business documents (orders, invoices, payroll items, purchase lines) store **snapshots** of names and prices so later master-data changes do not rewrite history.

## 001_core.sql

- **roles**: id, name, description
- **branches**: id, code, name, address, phone, is_active, created_at
- **users**: id, name, email, password_hash, role_id, branch_id, is_active, last_login, created_at
- **audit_logs**: id, user_id, action, entity, entity_id, details, ip, created_at

## 002_hr.sql

- **departments**: id, name
- **employees**: id, emp_code, name, email, phone, department_id, designation, branch_id, hire_date, basic_salary, allowances, status, user_id, created_at, updated_at
- **attendance**: id, employee_id, work_date, check_in, check_out, status, hours_worked, notes
- **payroll_runs**: id, month, year, status, created_by, created_at
- **payroll_items**: id, run_id, employee_id, working_days, present_days, absent_days, basic, allowances, overtime_hours, overtime_pay, absence_deduction, other_deductions, net_pay

## 003_sales.sql

- **customers**: id, code, name, type, email, phone, address, notes, is_active, created_at, updated_at
- **menu_categories**: id, name
- **menu_items**: id, category_id, name, description, unit, unit_price, cost_price, is_available, created_at
- **orders**: id, order_no, customer_id, branch_id, event_date, event_time, venue, guests, status, subtotal, discount, total, notes, created_by, created_at, updated_at
- **order_items**: id, order_id, menu_item_id, item_name, quantity, unit_price, line_total

## 004_inventory_purchase.sql

- **suppliers**: id, code, name, contact_person, email, phone, address, payment_terms_days, is_active, created_at
- **inventory_items**: id, sku, name, category, unit, reorder_level, avg_cost, quantity_on_hand, is_active, created_at
- **stock_movements**: id, item_id, type, quantity, unit_cost, ref_type, ref_id, notes, created_by, created_at
- **purchase_requests**: id, pr_no, requested_by, status, notes, decided_by, decided_at, created_at
- **purchase_request_items**: id, request_id, item_id, quantity
- **purchase_orders**: id, po_no, request_id, supplier_id, status, expected_date, total, notes, created_by, created_at
- **purchase_order_items**: id, po_id, item_id, quantity_ordered, quantity_received, unit_cost
- **goods_receipts**: id, grn_no, po_id, notes, created_by, created_at
- **goods_receipt_items**: id, receipt_id, po_item_id, quantity
- **supplier_invoices**: id, po_id, supplier_id, invoice_no, invoice_date, due_date, amount, status, paid_date, created_by, created_at

## 005_kitchen_delivery_billing.sql

- **recipes**: id, menu_item_id, yield_portions, notes, updated_at
- **recipe_items**: id, recipe_id, inventory_item_id, quantity
- **vehicles**: id, plate_no, type, model, status, is_active, created_at
- **deliveries**: id, delivery_no, order_id, vehicle_id, driver_id, scheduled_at, status, dispatched_at, delivered_at, notes, created_by, created_at
- **invoices**: id, invoice_no, order_id, customer_id, issue_date, due_date, subtotal, discount, total, amount_paid, status, notes, created_by, created_at
- **invoice_items**: id, invoice_id, description, quantity, unit_price, line_total
- **payments**: id, invoice_id, amount, method, paid_at, reference, notes, created_by, created_at

## 006_accounting_admin.sql

- **expense_categories**: id, name
- **expenses**: id, category_id, expense_date, amount, description, payee, payment_method, reference, branch_id, created_by, created_at
- **settings**: key, value, updated_by, updated_at
- **notifications**: id, user_id, title, message, link, is_read, created_at
- _alter_ payroll_runs + paid_at

## Key relationships

- customers → orders → order_items → (menu_items); orders → deliveries (vehicles, employees); orders → invoices → invoice_items, payments
- menu_items → recipes → recipe_items → inventory_items; kitchen start writes stock_movements (usage)
- purchase_requests → purchase_orders → goods_receipts → stock_movements (receipt) + inventory_items (quantity, average cost); purchase_orders → supplier_invoices
- employees → attendance → payroll_items → payroll_runs
- users → roles (+ branches); audit_logs and notifications reference users

## Backups

See `docs/DEPLOYMENT.md` (section Backups) and `database/backup.sh`.