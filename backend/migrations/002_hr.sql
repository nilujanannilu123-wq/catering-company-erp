CREATE TABLE departments (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) UNIQUE NOT NULL
);

-- Money columns use 3 decimals (KWD has 1000 fils)
CREATE TABLE employees (
  id SERIAL PRIMARY KEY,
  emp_code VARCHAR(30) UNIQUE NOT NULL,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(160),
  phone VARCHAR(30),
  department_id INT REFERENCES departments(id),
  designation VARCHAR(100),
  branch_id INT REFERENCES branches(id),
  hire_date DATE NOT NULL,
  basic_salary NUMERIC(12,3) NOT NULL CHECK (basic_salary >= 0),
  allowances NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (allowances >= 0),
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','terminated')),
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_emp_dept ON employees(department_id);
CREATE INDEX idx_emp_branch ON employees(branch_id);
CREATE INDEX idx_emp_status ON employees(status);

CREATE TABLE attendance (
  id BIGSERIAL PRIMARY KEY,
  employee_id INT NOT NULL REFERENCES employees(id),
  work_date DATE NOT NULL,
  check_in TIME,
  check_out TIME,
  status VARCHAR(20) NOT NULL DEFAULT 'present' CHECK (status IN ('present','absent','late','leave','holiday')),
  hours_worked NUMERIC(5,2) NOT NULL DEFAULT 0,
  notes TEXT,
  UNIQUE (employee_id, work_date)
);
CREATE INDEX idx_att_date ON attendance(work_date);

CREATE TABLE payroll_runs (
  id SERIAL PRIMARY KEY,
  month INT NOT NULL CHECK (month BETWEEN 1 AND 12),
  year INT NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','paid')),
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (year, month)
);

CREATE TABLE payroll_items (
  id SERIAL PRIMARY KEY,
  run_id INT NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  employee_id INT NOT NULL REFERENCES employees(id),
  working_days INT NOT NULL,
  present_days INT NOT NULL DEFAULT 0,
  absent_days INT NOT NULL DEFAULT 0,
  basic NUMERIC(12,3) NOT NULL,
  allowances NUMERIC(12,3) NOT NULL,
  overtime_hours NUMERIC(6,2) NOT NULL DEFAULT 0,
  overtime_pay NUMERIC(12,3) NOT NULL DEFAULT 0,
  absence_deduction NUMERIC(12,3) NOT NULL DEFAULT 0,
  other_deductions NUMERIC(12,3) NOT NULL DEFAULT 0,
  net_pay NUMERIC(12,3) NOT NULL,
  UNIQUE (run_id, employee_id)
);
