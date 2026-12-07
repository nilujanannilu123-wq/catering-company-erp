CREATE SEQUENCE delivery_seq START 1;
CREATE SEQUENCE invoice_seq START 1;

/* ---------- Kitchen: recipes ---------- */
CREATE TABLE recipes (
  id SERIAL PRIMARY KEY,
  menu_item_id INT UNIQUE NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
  yield_portions NUMERIC(10,2) NOT NULL DEFAULT 1 CHECK (yield_portions > 0),
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- quantity = amount of the ingredient needed to make `yield_portions` portions
CREATE TABLE recipe_items (
  id SERIAL PRIMARY KEY,
  recipe_id INT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  inventory_item_id INT NOT NULL REFERENCES inventory_items(id),
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
  UNIQUE (recipe_id, inventory_item_id)
);

/* ---------- Vehicles & delivery ---------- */
CREATE TABLE vehicles (
  id SERIAL PRIMARY KEY,
  plate_no VARCHAR(20) UNIQUE NOT NULL,
  type VARCHAR(40) NOT NULL DEFAULT 'van',
  model VARCHAR(80),
  status VARCHAR(20) NOT NULL DEFAULT 'available' CHECK (status IN ('available','on_trip','maintenance')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE deliveries (
  id SERIAL PRIMARY KEY,
  delivery_no VARCHAR(30) UNIQUE NOT NULL,
  order_id INT NOT NULL REFERENCES orders(id),
  vehicle_id INT NOT NULL REFERENCES vehicles(id),
  driver_id INT NOT NULL REFERENCES employees(id),
  scheduled_at TIMESTAMPTZ NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled','out_for_delivery','delivered','failed')),
  dispatched_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  notes TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- one live delivery per order (a failed one can be rescheduled)
CREATE UNIQUE INDEX uq_delivery_active_order ON deliveries(order_id)
  WHERE status IN ('scheduled','out_for_delivery');
CREATE INDEX idx_deliveries_vehicle ON deliveries(vehicle_id);

/* ---------- Invoices & payments ---------- */
CREATE TABLE invoices (
  id SERIAL PRIMARY KEY,
  invoice_no VARCHAR(30) UNIQUE NOT NULL,
  order_id INT NOT NULL REFERENCES orders(id),
  customer_id INT NOT NULL REFERENCES customers(id),
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  due_date DATE NOT NULL,
  subtotal NUMERIC(12,3) NOT NULL,
  discount NUMERIC(12,3) NOT NULL DEFAULT 0,
  total NUMERIC(12,3) NOT NULL,
  amount_paid NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  status VARCHAR(20) NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','partial','paid','void')),
  notes TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (amount_paid <= total)
);
CREATE UNIQUE INDEX uq_invoice_order ON invoices(order_id) WHERE status <> 'void';
CREATE INDEX idx_invoices_customer ON invoices(customer_id);
CREATE INDEX idx_invoices_status_due ON invoices(status, due_date);

CREATE TABLE invoice_items (
  id SERIAL PRIMARY KEY,
  invoice_id INT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  description VARCHAR(200) NOT NULL,
  quantity NUMERIC(10,2) NOT NULL,
  unit_price NUMERIC(12,3) NOT NULL,
  line_total NUMERIC(12,3) NOT NULL
);

CREATE TABLE payments (
  id SERIAL PRIMARY KEY,
  invoice_id INT NOT NULL REFERENCES invoices(id),
  amount NUMERIC(12,3) NOT NULL CHECK (amount > 0),
  method VARCHAR(20) NOT NULL CHECK (method IN ('cash','card','knet','bank_transfer','cheque')),
  paid_at DATE NOT NULL DEFAULT CURRENT_DATE,
  reference VARCHAR(80),
  notes TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_payments_invoice ON payments(invoice_id);
CREATE INDEX idx_payments_date ON payments(paid_at);
