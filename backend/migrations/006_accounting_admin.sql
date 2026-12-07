/* ---------- Accounting ---------- */
CREATE TABLE expense_categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(80) UNIQUE NOT NULL
);
INSERT INTO expense_categories(name) VALUES
  ('Rent'),('Utilities'),('Fuel'),('Vehicle Maintenance'),('Marketing'),('Equipment'),('Other');

CREATE TABLE expenses (
  id SERIAL PRIMARY KEY,
  category_id INT NOT NULL REFERENCES expense_categories(id),
  expense_date DATE NOT NULL,
  amount NUMERIC(12,3) NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL,
  payee VARCHAR(150),
  payment_method VARCHAR(20) NOT NULL DEFAULT 'cash'
    CHECK (payment_method IN ('cash','card','knet','bank_transfer','cheque')),
  reference VARCHAR(80),
  branch_id INT REFERENCES branches(id),
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_expenses_date ON expenses(expense_date);
CREATE INDEX idx_expenses_category ON expenses(category_id);

-- Needed for the cash report (when salaries were actually paid)
ALTER TABLE payroll_runs ADD COLUMN paid_at DATE;

/* ---------- Settings ---------- */
CREATE TABLE settings (
  key VARCHAR(60) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_by INT REFERENCES users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO settings(key, value) VALUES
  ('company_name', '"CATERPRO"'),
  ('company_phone', '""'),
  ('company_address', '""'),
  ('currency', '"KWD"'),
  ('timezone', '"Asia/Kuwait"'),
  ('invoice_due_days', '15'),
  ('invoice_footer', '"Thank you for your business"');

/* ---------- Notifications ---------- */
CREATE TABLE notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(150) NOT NULL,
  message TEXT NOT NULL,
  link VARCHAR(200),
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notif_user ON notifications(user_id, is_read, created_at DESC);
