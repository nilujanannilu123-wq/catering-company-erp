# CATERPRO – Catering Company ERP

A complete ERP for a catering / restaurant company: customers and orders, kitchen production with recipes, inventory and purchasing, HR and payroll, delivery, invoicing and payments, accounting and reports, with role-based access and an audit trail.

**Stack:** Node.js 18+ (22 recommended) · Express · PostgreSQL · JWT in HTTP-only cookie · vanilla HTML/CSS/JavaScript frontend (no build step). Currency KWD (3 decimals), time zone Asia/Kuwait.

## Modules (all 21)

| # | Module | Where |
|---|---|---|
| 1 | Dashboard (role-based sections, charts) | Dashboard |
| 2–3 | HR & Employee management | Employees (+ departments) |
| 4 | Attendance | Attendance |
| 5 | Payroll (monthly runs, approval, paid) | Payroll |
| 6 | Customers (CRM) | Customers |
| 7 | Catering orders | Catering Orders |
| 8 | Menu & food | Menu & Food |
| 9 | Kitchen (production board, recipes, ingredient issue) | Kitchen |
| 10 | Inventory (stock, movements, reorder levels) | Inventory |
| 11 | Purchase (request → approval → PO → goods received → supplier invoice) | Purchasing |
| 12 | Suppliers | Suppliers |
| 13 | Sales management (orders + invoices + sales report) | Sales Summary |
| 14 | Invoice & billing (partial payments, void, print) | Invoices & Billing |
| 15 | Accounting & finance (expenses, P&L accrual + cash, aging) | Accounting, Reports |
| 16 | Vehicle & delivery | Vehicles & Delivery |
| 17 | Branches | Branches |
| 18 | Reports & analytics | Reports & Analytics |
| 19 | Users & roles | Users & Roles |
| 20 | System settings | System Settings |
| 21 | Notifications | bell icon / Notifications |

## Business workflows implemented in the backend

- **Order → cash:** customer → draft order (prices taken from the menu on the server) → confirmed → **kitchen start** (recipe ingredients deducted from stock, all-or-nothing) → ready → **delivery** scheduled / dispatched / completed (order = delivered) → **invoice** → payments (partial allowed, overpayment refused).
- **Stock:** purchase request → manager approval (never your own request) → purchase order → goods received (partial receipts, no over-receipt) → stock and **weighted-average cost** updated → supplier invoice (due date from supplier terms) → paid. Every change is logged in `stock_movements`; stock can never go below zero.
- **HR:** employee → attendance (hours computed) → payroll run for a month (absence deduction, overtime) → edit deductions while draft → approve → paid.
- **Accounting:** revenue (invoices), purchases (supplier invoices), payroll and expenses → profit & loss (accrual) and cash view for any date range, receivables/payables aging.
- All money maths is done on the server in integer fils (1/1000 KWD).

## Quick start (development)

1. Install Node.js 18+ and PostgreSQL 14+. Create a database: `createdb catering_erp`
2. `cp .env.example .env` and set `DATABASE_URL`, `JWT_SECRET` (long random string) and `SEED_ADMIN_PASSWORD`.
3. ```bash
   cd backend
   npm install
   npm run migrate      # creates all tables
   npm run seed         # roles, HQ branch, first admin user
   npm run dev
   ```
4. Open **http://localhost:4000** (the backend also serves the frontend) and sign in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.
5. Create real users in **Users & Roles**.

Do not open `frontend/index.html` directly from disk; use the server URL.

## Roles

Admin can do everything. Others (see `docs/API.md` for every endpoint):

| Role | Main permissions |
|---|---|
| Manager | Read most modules; manage menu, branches, vehicles; approve purchase requests; cancel POs; deactivate customers/suppliers; read settings |
| HR | Employees, departments, attendance, payroll drafts |
| Accountant | Approve/pay payroll, supplier invoices, customer invoices and payments, expenses, reports |
| Sales | Customers, orders (create/confirm/cancel), deliveries, read invoices |
| Kitchen | Recipes, start preparation, mark ready, issue stock, purchase requests |
| Storekeeper | Inventory, suppliers, purchase requests/orders, receive goods |

## Testing

| What | How | Status |
|---|---|---|
| Business-rule unit tests (payroll, order totals, status workflow, stock/avg cost, billing, aging, settings) | `cd backend && npm test` | 16 tests, passing |
| Browser smoke test of the whole frontend against a mock API (login, 20 pages, form payloads, validation, roles, theme, mobile menu, session expiry) | run during development with headless Chromium | 39 checks, passing |
| **End-to-end test on a real server + PostgreSQL** (≈45 scenarios across all modules: auth, roles, payroll numbers, purchasing, stock deduction, delivery, invoicing, reports) | see below | **written but not yet run – run it before go-live** |

Run the end-to-end test (it writes data, so use an **empty test database only**):
```bash
# terminal 1 (backend/): test database in .env, then
npm run migrate && npm run seed
LOGIN_RATE_LIMIT=1000 npm start
# terminal 2 (backend/):
ALLOW_E2E=yes E2E_ADMIN_EMAIL=admin@caterpro.local E2E_ADMIN_PASSWORD='<seed password>' npm run test:e2e
```
Any failure message names the step and shows the server response. Because the SQL has not yet run against a real database in the build environment, expect to fix a few small issues on the first run.

## Project layout

```
backend/   app.js, server.js, src/{config,controllers,routes,middleware,services,validators,utils}, migrations/, scripts/, tests/
frontend/  index.html, css/style.css, js/{api,ui,crud,state,app}.js, js/pages/*.js
database/  backup.sh
docs/      API.md (endpoints and roles), DATABASE.md (tables), DEPLOYMENT.md (Docker, nginx, HTTPS, backups, checklist)
Dockerfile, docker-compose.yml, .env.example, .env.docker.example
```

## Security summary

bcrypt password hashing · JWT in HTTP-only, SameSite cookie (`Secure` in production) · the user is re-checked in the database on every request (deactivation is immediate) · role checks on every route · zod input validation on every write · parameterised SQL only (sort columns are whitelisted) · helmet (CSP), login rate limiting · audit log for important actions · secrets only in environment variables · frontend never uses `innerHTML` for data.

## More

- `docs/API.md` – every endpoint with allowed roles
- `docs/DATABASE.md` – tables per migration and relationships
- `docs/DEPLOYMENT.md` – production checklist, Docker, nginx + HTTPS, backups and restore, operations, known limits
