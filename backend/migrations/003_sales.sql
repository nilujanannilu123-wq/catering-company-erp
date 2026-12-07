CREATE SEQUENCE customer_seq START 1;
CREATE SEQUENCE order_seq START 1;

CREATE TABLE customers (
  id SERIAL PRIMARY KEY,
  code VARCHAR(20) UNIQUE NOT NULL,
  name VARCHAR(150) NOT NULL,
  type VARCHAR(20) NOT NULL DEFAULT 'individual' CHECK (type IN ('individual','corporate')),
  email VARCHAR(160),
  phone VARCHAR(30) NOT NULL,
  address TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_customers_name ON customers(name);
CREATE INDEX idx_customers_phone ON customers(phone);

CREATE TABLE menu_categories (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL
);

CREATE TABLE menu_items (
  id SERIAL PRIMARY KEY,
  category_id INT REFERENCES menu_categories(id),
  name VARCHAR(150) UNIQUE NOT NULL,
  description TEXT,
  unit VARCHAR(30) NOT NULL DEFAULT 'portion',
  unit_price NUMERIC(12,3) NOT NULL CHECK (unit_price >= 0),
  cost_price NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (cost_price >= 0),
  is_available BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_menu_category ON menu_items(category_id);

CREATE TABLE orders (
  id SERIAL PRIMARY KEY,
  order_no VARCHAR(30) UNIQUE NOT NULL,
  customer_id INT NOT NULL REFERENCES customers(id),
  branch_id INT REFERENCES branches(id),
  event_date DATE NOT NULL,
  event_time TIME,
  venue TEXT NOT NULL,
  guests INT NOT NULL CHECK (guests > 0),
  status VARCHAR(20) NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','confirmed','preparing','ready','delivered','cancelled')),
  subtotal NUMERIC(12,3) NOT NULL DEFAULT 0,
  discount NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total NUMERIC(12,3) NOT NULL DEFAULT 0,
  notes TEXT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_orders_customer ON orders(customer_id);
CREATE INDEX idx_orders_event_date ON orders(event_date);
CREATE INDEX idx_orders_status ON orders(status);

CREATE TABLE order_items (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id INT NOT NULL REFERENCES menu_items(id),
  item_name VARCHAR(150) NOT NULL,        -- snapshot, so later menu edits don't change old orders
  quantity NUMERIC(10,2) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(12,3) NOT NULL,      -- snapshot
  line_total NUMERIC(12,3) NOT NULL
);
CREATE INDEX idx_order_items_order ON order_items(order_id);
