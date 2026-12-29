-- Production PostgreSQL Schema (Neon / Supabase / Railway / Render)
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'kitchen', 'admin')),
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS restaurant_tables (
  id SERIAL PRIMARY KEY,
  table_code TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  capacity INTEGER NOT NULL DEFAULT 4,
  section TEXT NOT NULL DEFAULT 'Main Hall',
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'bill_requested')),
  active_bill_group TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS menu_items (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  station TEXT NOT NULL DEFAULT 'Kitchen' CHECK (station IN ('Tandoor', 'Kitchen', 'Chaat', 'Fast Food', 'Drinks')),
  jain_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_bestseller BOOLEAN NOT NULL DEFAULT FALSE,
  is_spicy BOOLEAN NOT NULL DEFAULT FALSE,
  price_inr INTEGER NOT NULL CHECK (price_inr > 0),
  description TEXT NOT NULL,
  image_url TEXT NOT NULL,
  prep_minutes INTEGER NOT NULL DEFAULT 12,
  modifiers_json TEXT NOT NULL DEFAULT '[]',
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_code TEXT NOT NULL UNIQUE,
  idempotency_key TEXT UNIQUE,
  token_number INTEGER NOT NULL,
  order_type TEXT NOT NULL CHECK (order_type IN ('dine_in', 'takeaway', 'delivery')),
  table_code TEXT,
  bill_group_id TEXT,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  delivery_address TEXT,
  notes TEXT,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('RAZORPAY', 'UPI_TEST', 'COUNTER')),
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'refunded')),
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('pending_otp', 'confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled')),
  otp_code TEXT,
  subtotal_inr INTEGER NOT NULL,
  addon_total_inr INTEGER NOT NULL DEFAULT 0,
  coupon_code TEXT,
  discount_inr INTEGER NOT NULL DEFAULT 0,
  tip_inr INTEGER NOT NULL DEFAULT 0,
  gst_inr INTEGER NOT NULL,
  packaging_inr INTEGER NOT NULL DEFAULT 0,
  total_inr INTEGER NOT NULL,
  geo_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  menu_item_id INTEGER REFERENCES menu_items(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  station TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_inr INTEGER NOT NULL,
  addons_json TEXT NOT NULL DEFAULT '[]',
  spice_level TEXT NOT NULL DEFAULT 'Medium',
  is_jain BOOLEAN NOT NULL DEFAULT FALSE,
  prep_note TEXT,
  line_total_inr INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reservations (
  id SERIAL PRIMARY KEY,
  reservation_code TEXT NOT NULL UNIQUE,
  guest_name TEXT NOT NULL,
  guest_phone TEXT NOT NULL,
  guest_email TEXT,
  party_size INTEGER NOT NULL CHECK (party_size >= 1 AND party_size <= 20),
  tables_needed INTEGER NOT NULL DEFAULT 1 CHECK (tables_needed >= 1 AND tables_needed <= 10),
  seating_pref TEXT,
  reservation_date TEXT NOT NULL,
  time_slot TEXT NOT NULL,
  occasion TEXT,
  special_request TEXT,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'seated', 'completed', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS webhook_logs (
  id SERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,
  target_url TEXT NOT NULL,
  status TEXT NOT NULL,
  response_code INTEGER,
  payload_json TEXT NOT NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_email TEXT,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  metadata_json TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coupons (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('flat', 'percent')),
  value INTEGER NOT NULL CHECK (value > 0),
  min_order_inr INTEGER NOT NULL DEFAULT 0,
  max_discount_inr INTEGER NOT NULL DEFAULT 500,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  usage_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS feedback (
  id SERIAL PRIMARY KEY,
  order_code TEXT,
  guest_name TEXT,
  guest_phone TEXT,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT,
  routed_to TEXT NOT NULL CHECK (routed_to IN ('google', 'private')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS expenses (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Ingredients',
  amount_inr INTEGER NOT NULL CHECK (amount_inr > 0),
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('Cash', 'UPI', 'Card')),
  expense_date TEXT NOT NULL,
  created_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_table ON orders(table_code);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_menu_category ON menu_items(category);
CREATE INDEX IF NOT EXISTS idx_reservations_date ON reservations(reservation_date);
