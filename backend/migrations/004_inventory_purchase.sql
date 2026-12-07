CREATE SEQUENCE supplier_seq START 1;
CREATE SEQUENCE item_seq START 1;
CREATE SEQUENCE pr_seq START 1;
CREATE SEQUENCE po_seq START 1;
CREATE SEQUENCE grn_seq START 1;

CREATE TABLE suppliers (
  id SERIAL PRIMARY KEY,
  code VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  contact_person VARCHAR(120),
  email VARCHAR(160),
  phone VARCHAR(30),
  address TEXT,
  payment_terms_days INT NOT NULL DEFAULT 30 CHECK (payment_terms_days >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE inventory_items (
  id SERIAL PRIMARY KEY,
  sku VARCHAR(30) UNIQUE NOT NULL,
  name VARCHAR(150) UNIQUE NOT NULL,
  category VARCHAR(80),
  unit VARCHAR(20) NOT NULL DEFAULT 'kg',
  reorder_level NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  avg_cost NUMERIC(12,3) NOT NULL DEFAULT 0,
  quantity_on_hand NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every stock change is recorded here (quantity is signed: + in, - out)
CREATE TABLE stock_movements (
  id BIGSERIAL PRIMARY KEY,
  item_id INT NOT NULL REFERENCES inventory_items(id),
  type VARCHAR(20) NOT NULL CHECK (type IN ('receipt','usage','adjustment')),
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity <> 0),
  unit_cost NUMERIC(12,3),
  ref_type VARCHAR(30),
  ref_id INT,
  notes TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_stock_mov_item ON stock_movements(item_id, created_at DESC);

CREATE TABLE purchase_requests (
  id SERIAL PRIMARY KEY,
  pr_no VARCHAR(30) UNIQUE NOT NULL,
  requested_by INT NOT NULL REFERENCES users(id),
  status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','ordered')),
  notes TEXT,
  decided_by INT REFERENCES users(id),
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE purchase_request_items (
  id SERIAL PRIMARY KEY,
  request_id INT NOT NULL REFERENCES purchase_requests(id) ON DELETE CASCADE,
  item_id INT NOT NULL REFERENCES inventory_items(id),
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0)
);

CREATE TABLE purchase_orders (
  id SERIAL PRIMARY KEY,
  po_no VARCHAR(30) UNIQUE NOT NULL,
  request_id INT REFERENCES purchase_requests(id),
  supplier_id INT NOT NULL REFERENCES suppliers(id),
  status VARCHAR(20) NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','partial','received','cancelled')),
  expected_date DATE,
  total NUMERIC(12,3) NOT NULL DEFAULT 0,
  notes TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_po_supplier ON purchase_orders(supplier_id);
CREATE TABLE purchase_order_items (
  id SERIAL PRIMARY KEY,
  po_id INT NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  item_id INT NOT NULL REFERENCES inventory_items(id),
  quantity_ordered NUMERIC(12,3) NOT NULL CHECK (quantity_ordered > 0),
  quantity_received NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (quantity_received >= 0),
  unit_cost NUMERIC(12,3) NOT NULL CHECK (unit_cost >= 0)
);

CREATE TABLE goods_receipts (
  id SERIAL PRIMARY KEY,
  grn_no VARCHAR(30) UNIQUE NOT NULL,
  po_id INT NOT NULL REFERENCES purchase_orders(id),
  notes TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE goods_receipt_items (
  id SERIAL PRIMARY KEY,
  receipt_id INT NOT NULL REFERENCES goods_receipts(id) ON DELETE CASCADE,
  po_item_id INT NOT NULL REFERENCES purchase_order_items(id),
  quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0)
);

CREATE TABLE supplier_invoices (
  id SERIAL PRIMARY KEY,
  po_id INT NOT NULL REFERENCES purchase_orders(id),
  supplier_id INT NOT NULL REFERENCES suppliers(id),
  invoice_no VARCHAR(50) NOT NULL,
  invoice_date DATE NOT NULL,
  due_date DATE NOT NULL,
  amount NUMERIC(12,3) NOT NULL CHECK (amount > 0),
  status VARCHAR(20) NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','paid')),
  paid_date DATE,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (supplier_id, invoice_no)
);
