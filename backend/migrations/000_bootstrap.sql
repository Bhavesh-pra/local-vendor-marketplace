-- Empty-install schema only; no customer, credential or business data.
CREATE TABLE IF NOT EXISTS alerts (
  alert_id             INTEGER PRIMARY KEY AUTOINCREMENT,
  type                 TEXT NOT NULL CHECK (type IN ('low_stock', 'out_of_stock', 'dead_stock', 'system')),
  severity             TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical')),
  product_id           INTEGER,
  variant_id           INTEGER,
  message              TEXT NOT NULL,
  is_read              INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0,1)),
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at          TEXT,
  FOREIGN KEY (product_id) REFERENCES products(product_id) ON UPDATE CASCADE ON DELETE SET NULL,
  FOREIGN KEY (variant_id) REFERENCES product_variants(variant_id) ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS analytics_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        event_name TEXT NOT NULL,
        user_id INTEGER NULL,
        session_id TEXT NOT NULL,
        product_id INTEGER NULL,
        category_id INTEGER NULL,
        metadata TEXT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

CREATE TABLE IF NOT EXISTS api_metrics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        method TEXT NOT NULL,
        path TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        duration_ms REAL NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

CREATE TABLE IF NOT EXISTS "cart" (
  cart_id            INTEGER PRIMARY KEY,
  user_id            INTEGER NOT NULL,
  status             TEXT NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active','converted','abandoned')),
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES "users"(user_id)
    ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS "cart_items" (
  cart_item_id         INTEGER PRIMARY KEY AUTOINCREMENT,
  cart_id              INTEGER NOT NULL,
  variant_id           INTEGER NOT NULL,
  quantity             INTEGER NOT NULL CHECK (quantity > 0),
  unit_price           NUMERIC NOT NULL CHECK (unit_price >= 0),
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (cart_id) REFERENCES cart(cart_id) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (variant_id) REFERENCES product_variants(variant_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  UNIQUE (cart_id, variant_id)
);

CREATE TABLE IF NOT EXISTS "categories" (
  category_id        INTEGER PRIMARY KEY,
  category_name      TEXT NOT NULL,
  category_slug      TEXT NOT NULL,
  is_active          INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS coupon_categories (
        coupon_id INTEGER NOT NULL,
        category_id INTEGER NOT NULL,
        PRIMARY KEY (coupon_id, category_id),
        FOREIGN KEY (coupon_id) REFERENCES coupons(coupon_id) ON UPDATE CASCADE ON DELETE CASCADE,
        FOREIGN KEY (category_id) REFERENCES categories(category_id) ON UPDATE CASCADE ON DELETE CASCADE
      );

CREATE TABLE IF NOT EXISTS coupon_products (
        coupon_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        PRIMARY KEY (coupon_id, product_id),
        FOREIGN KEY (coupon_id) REFERENCES coupons(coupon_id) ON UPDATE CASCADE ON DELETE CASCADE,
        FOREIGN KEY (product_id) REFERENCES products(product_id) ON UPDATE CASCADE ON DELETE CASCADE
      );

CREATE TABLE IF NOT EXISTS coupon_redemptions (
        redemption_id INTEGER PRIMARY KEY AUTOINCREMENT,
        coupon_id INTEGER NOT NULL,
        order_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        discount_amount REAL NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (coupon_id) REFERENCES coupons(coupon_id) ON UPDATE CASCADE ON DELETE RESTRICT,
        FOREIGN KEY (order_id) REFERENCES orders(order_id) ON UPDATE CASCADE ON DELETE RESTRICT,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE RESTRICT
      );

CREATE TABLE IF NOT EXISTS coupons (
        coupon_id INTEGER PRIMARY KEY AUTOINCREMENT,
        coupon_code TEXT UNIQUE NOT NULL,
        coupon_type TEXT NOT NULL CHECK (coupon_type IN ('fixed', 'percentage', 'free_shipping')),
        discount_value REAL NOT NULL,
        min_order_value REAL DEFAULT 0,
        max_discount_amount REAL,
        usage_limit INTEGER,
        per_user_limit INTEGER DEFAULT 1,
        expiration_date TEXT,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

CREATE TABLE IF NOT EXISTS daily_api_metrics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        method TEXT NOT NULL,
        path TEXT NOT NULL,
        status_code INTEGER NOT NULL,
        request_count INTEGER NOT NULL,
        avg_duration_ms REAL NOT NULL,
        max_duration_ms REAL NOT NULL
      );

CREATE TABLE IF NOT EXISTS daily_event_metrics (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        date TEXT NOT NULL,
        event_name TEXT NOT NULL,
        product_id INTEGER NOT NULL DEFAULT -1,
        category_id INTEGER NOT NULL DEFAULT -1,
        event_count INTEGER NOT NULL
      );

CREATE TABLE IF NOT EXISTS financial_events (
          event_id INTEGER PRIMARY KEY AUTOINCREMENT,
          entity_type TEXT NOT NULL CHECK(entity_type IN ('payment', 'refund', 'refund_disbursement', 'payout', 'wallet_transaction')),
          entity_id INTEGER NOT NULL,
          action TEXT NOT NULL,
          actor TEXT NOT NULL CHECK(actor IN ('system', 'customer', 'admin')),
          metadata TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

CREATE TABLE IF NOT EXISTS "inventory" (
  inventory_id         INTEGER PRIMARY KEY AUTOINCREMENT,
  variant_id           INTEGER NOT NULL UNIQUE,
  supplier_id          INTEGER NOT NULL,
  supplier_sku         TEXT,
  available_stock      INTEGER NOT NULL DEFAULT 0 CHECK (available_stock >= 0),
  reserved_stock       INTEGER NOT NULL DEFAULT 0 CHECK (reserved_stock >= 0),
  reorder_level        INTEGER NOT NULL DEFAULT 5 CHECK (reorder_level >= 0),
  purchase_price       NUMERIC NOT NULL CHECK (purchase_price >= 0),
  last_restock_date    TEXT,
  updated_at           TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (variant_id) REFERENCES product_variants(variant_id) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS inventory_movements (
            movement_id        INTEGER PRIMARY KEY AUTOINCREMENT,
            variant_id         INTEGER NOT NULL,
            actor_user_id      INTEGER NOT NULL,
            movement_type      TEXT NOT NULL,
            quantity_change    INTEGER NOT NULL,
            previous_quantity  INTEGER NOT NULL,
            new_quantity       INTEGER NOT NULL,
            notes              TEXT,
            created_at         TEXT NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (variant_id) REFERENCES product_variants(variant_id),
            FOREIGN KEY (actor_user_id) REFERENCES users(user_id)
        );

CREATE TABLE IF NOT EXISTS notifications (
        notification_id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id         INTEGER NOT NULL,
        type            TEXT NOT NULL,
        title           TEXT NOT NULL,
        message         TEXT NOT NULL,
        metadata        TEXT,
        event_key       TEXT UNIQUE NOT NULL,
        is_read         INTEGER NOT NULL DEFAULT 0,
        created_at      TEXT NOT NULL DEFAULT (datetime('now')),
        read_at         TEXT DEFAULT NULL,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE CASCADE
      );

CREATE TABLE IF NOT EXISTS order_events (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id     INTEGER NOT NULL,
      status       TEXT NOT NULL CHECK (status IN ('placed','pending','confirmed','packed','ready_for_pickup','out_for_delivery','completed','cancelled','returned','processing','shipped','delivered')),
      message      TEXT NOT NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (order_id) REFERENCES orders(order_id) ON UPDATE CASCADE ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS "order_items" (
  order_item_id        INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id             INTEGER NOT NULL,
  variant_id           INTEGER NOT NULL,
  supplier_id          INTEGER NOT NULL,
  quantity             INTEGER NOT NULL CHECK (quantity > 0),
  unit_price           NUMERIC NOT NULL CHECK (unit_price >= 0),
  line_total           NUMERIC NOT NULL CHECK (line_total >= 0),
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (order_id) REFERENCES orders(order_id) ON UPDATE CASCADE ON DELETE CASCADE,
  FOREIGN KEY (variant_id) REFERENCES product_variants(variant_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (supplier_id) REFERENCES suppliers(supplier_id) ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS order_requests (
      request_id   INTEGER PRIMARY KEY,
      order_id     INTEGER NOT NULL,
      user_id      INTEGER NOT NULL,
      request_type TEXT NOT NULL CHECK (request_type IN ('cancel','return','replacement')),
      reason       TEXT,
      status       TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','approved','rejected')),
      admin_note   TEXT,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
      resolved_at  TEXT,
      FOREIGN KEY (order_id) REFERENCES orders(order_id) ON UPDATE CASCADE ON DELETE CASCADE,
      FOREIGN KEY (user_id)  REFERENCES users(user_id)  ON UPDATE CASCADE ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS orders (
            order_id            INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id             INTEGER NOT NULL,
            order_number        TEXT NOT NULL UNIQUE,
            status              TEXT NOT NULL DEFAULT 'pending'
                                CHECK (status IN ('pending','confirmed','packed','ready_for_pickup','out_for_delivery','completed','cancelled','returned')),
            payment_method      TEXT NOT NULL
                                CHECK (payment_method IN ('COD','UPI','CARD','WALLET')),
            payment_status      TEXT NOT NULL DEFAULT 'pending'
                                CHECK (payment_status IN ('pending','paid','failed','refunded','partially_refunded')),
            subtotal_amount     NUMERIC NOT NULL DEFAULT 0 CHECK (subtotal_amount >= 0),
            shipping_amount     NUMERIC NOT NULL DEFAULT 0 CHECK (shipping_amount >= 0),
            tax_amount          NUMERIC NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
            total_amount        NUMERIC NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
            customer_name       TEXT NOT NULL,
            customer_email      TEXT NOT NULL,
            customer_phone      TEXT,
            address_line_1      TEXT,
            address_line_2      TEXT,
            city                TEXT,
            state               TEXT,
            postal_code         TEXT,
            country_code        TEXT NOT NULL DEFAULT 'IN',
            placed_at           TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
            coupon_id           INTEGER DEFAULT NULL,
            discount_amount     REAL DEFAULT 0,
            coupon_code_snapshot TEXT DEFAULT NULL, delivered_at DATETIME NULL,
            fulfillment_method TEXT,
            delivery_area_id INTEGER,
            delivery_village TEXT,
            delivery_landmark TEXT,
            delivery_pincode TEXT,
            delivery_distance_km NUMERIC,
            delivery_extra_km_rate NUMERIC,
            delivery_base_fee NUMERIC,
            delivery_extra_km INTEGER,
            delivery_extra_fee NUMERIC,
            delivery_discount_amount NUMERIC,
            delivery_discount_tier_id INTEGER,
            delivery_fee_before_discount NUMERIC,
            delivery_run_id INTEGER,
            delivery_run_date TEXT,
            delivery_run_time TEXT,
            substitution_preference TEXT NOT NULL DEFAULT 'contact_first',
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE RESTRICT
          );

CREATE TABLE IF NOT EXISTS payment_events (
        event_id INTEGER PRIMARY KEY AUTOINCREMENT,
        payment_id INTEGER NOT NULL REFERENCES payments(payment_id),
        previous_state TEXT,
        new_state TEXT NOT NULL,
        actor TEXT NOT NULL CHECK(actor IN ('system', 'customer', 'admin')),
        metadata TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

CREATE TABLE IF NOT EXISTS payments (
        payment_id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL REFERENCES orders(order_id),
        payment_method TEXT NOT NULL CHECK(payment_method IN ('COD', 'UPI', 'CARD', 'WALLET')),
        status TEXT NOT NULL CHECK(status IN ('created', 'initiated', 'processing', 'authorized', 'captured', 'completed', 'failed', 'cancelled', 'expired', 'refunded', 'partially_refunded')),
        amount REAL NOT NULL,
        transaction_reference TEXT UNIQUE,
        idempotency_key TEXT UNIQUE,
        gateway_outcome TEXT CHECK(gateway_outcome IN ('success', 'failure', 'timeout', 'cancelled', 'expired', 'pending')),
        failure_reason TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

CREATE TABLE IF NOT EXISTS platform_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

CREATE TABLE IF NOT EXISTS delivery_areas (
  delivery_area_id INTEGER PRIMARY KEY AUTOINCREMENT,
  village_name TEXT NOT NULL,
  pincode TEXT NOT NULL,
  road_distance_km NUMERIC NOT NULL CHECK (road_distance_km > 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (village_name, pincode)
);

CREATE TABLE IF NOT EXISTS delivery_discount_tiers (
  tier_id INTEGER PRIMARY KEY AUTOINCREMENT,
  minimum_basket_amount NUMERIC NOT NULL CHECK (minimum_basket_amount >= 0),
  discount_amount NUMERIC NOT NULL CHECK (discount_amount >= 0),
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (minimum_basket_amount)
);

CREATE TABLE IF NOT EXISTS delivery_run_slots (
  delivery_run_id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_time TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  max_orders INTEGER CHECK (max_orders IS NULL OR max_orders > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO delivery_run_slots (run_time) VALUES
  ('10:00'), ('13:00'), ('16:00'), ('19:00'), ('21:00');

CREATE TABLE IF NOT EXISTS product_attributes (
      attribute_id    INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id      INTEGER NOT NULL,
      attribute_name  TEXT NOT NULL,
      attribute_value TEXT NOT NULL, is_highlight INTEGER DEFAULT 0,
      FOREIGN KEY (product_id) REFERENCES products(product_id) ON UPDATE CASCADE ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS product_images (
  image_id             INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id           INTEGER NOT NULL,
  image_url            TEXT NOT NULL,
  is_primary           INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
  display_order        INTEGER NOT NULL DEFAULT 0,
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (product_id) REFERENCES products(product_id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS product_media (
      media_id    INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id  INTEGER NOT NULL,
      variant_id  INTEGER,
      media_type  TEXT NOT NULL CHECK (media_type IN ('image','video')),
      file_path   TEXT NOT NULL,
      alt_text    TEXT,
      position    INTEGER NOT NULL DEFAULT 0,
      is_primary  INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(product_id) ON UPDATE CASCADE ON DELETE CASCADE,
      FOREIGN KEY (variant_id) REFERENCES product_variants(variant_id) ON UPDATE CASCADE ON DELETE SET NULL
    );

CREATE TABLE IF NOT EXISTS product_shipping (
      shipping_id    INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id     INTEGER NOT NULL UNIQUE,
      weight         NUMERIC,
      length         NUMERIC,
      width          NUMERIC,
      height         NUMERIC,
      shipping_class TEXT,
      cod_available  INTEGER DEFAULT 0 CHECK (cod_available IN (0,1)),
      free_shipping  INTEGER DEFAULT 0 CHECK (free_shipping IN (0,1)),
      FOREIGN KEY (product_id) REFERENCES products(product_id) ON UPDATE CASCADE ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS product_variants (
  variant_id           INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id           INTEGER NOT NULL,
  sku                  TEXT NOT NULL UNIQUE,
  size                 TEXT,
  color                TEXT,
  price_override       NUMERIC CHECK (price_override >= 0),
  cost_override        NUMERIC CHECK (cost_override >= 0),
  is_default           INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
  status               TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'archived')),
  created_at           TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at           TEXT NOT NULL DEFAULT (datetime('now')), version TEXT, weight TEXT, storage TEXT, model TEXT, barcode TEXT, mrp_override NUMERIC,
  FOREIGN KEY (product_id) REFERENCES products(product_id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS product_warranty (
      warranty_id      INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id       INTEGER NOT NULL UNIQUE,
      warranty_period  TEXT,
      warranty_type    TEXT,
      replacement_days INTEGER DEFAULT 0,
      return_days      INTEGER DEFAULT 0,
      description      TEXT,
      FOREIGN KEY (product_id) REFERENCES products(product_id) ON UPDATE CASCADE ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS "products" (
  product_id         INTEGER PRIMARY KEY,
  supplier_id        INTEGER NOT NULL,
  category_id        INTEGER NOT NULL,
  product_name       TEXT NOT NULL,
  description        TEXT NOT NULL,
  sku                TEXT,
  manufacture_date   TEXT,
  cost_price         NUMERIC NOT NULL CHECK (cost_price >= 0),
  selling_price      NUMERIC NOT NULL CHECK (selling_price >= 0 AND selling_price >= cost_price),
  image_url          TEXT,
  size_or_quantity   TEXT,
  product_status     TEXT NOT NULL DEFAULT 'active'
                     CHECK (product_status IN ('draft','active','inactive','archived')),
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now')), brand TEXT, short_description TEXT, slug TEXT, mrp NUMERIC, badge TEXT, return_policy_id INTEGER REFERENCES return_policies(policy_id) ON UPDATE CASCADE ON DELETE SET NULL,
  pack_size          TEXT,
  pack_unit          TEXT,
  FOREIGN KEY (supplier_id) REFERENCES "suppliers"(supplier_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  FOREIGN KEY (category_id) REFERENCES "categories"(category_id)
    ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
          po_item_id INTEGER PRIMARY KEY AUTOINCREMENT,
          po_id INTEGER NOT NULL,
          variant_id INTEGER NOT NULL,
          ordered_quantity INTEGER NOT NULL,
          received_quantity INTEGER NOT NULL DEFAULT 0,
          unit_cost REAL,
          created_at TEXT NOT NULL DEFAULT(datetime('now')),
          FOREIGN KEY(po_id) REFERENCES purchase_orders(po_id) ON DELETE CASCADE,
          FOREIGN KEY(variant_id) REFERENCES product_variants(variant_id)
      );

CREATE TABLE IF NOT EXISTS purchase_orders (
          po_id INTEGER PRIMARY KEY AUTOINCREMENT,
          supplier_id INTEGER NOT NULL,
          status TEXT NOT NULL DEFAULT 'DRAFT'
              CHECK(status IN (
                  'DRAFT',
                  'SENT',
                  'ACKNOWLEDGED',
                  'PARTIALLY_RECEIVED',
                  'RECEIVED',
                  'CANCELLED'
              )),
          notes TEXT,
          created_by INTEGER NOT NULL,
          created_at TEXT NOT NULL DEFAULT(datetime('now')),
          updated_at TEXT NOT NULL DEFAULT(datetime('now')), sent_at TEXT, acknowledged_at TEXT, received_at TEXT,
          FOREIGN KEY(supplier_id) REFERENCES users(user_id),
          FOREIGN KEY(created_by) REFERENCES users(user_id)
      );

CREATE TABLE IF NOT EXISTS refresh_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        ip_address TEXT,
        user_agent TEXT,
        expires_at TEXT NOT NULL,
        last_used_at TEXT NOT NULL DEFAULT (datetime('now')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        revoked_at TEXT,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE CASCADE
      );

CREATE TABLE IF NOT EXISTS refund_disbursements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        refund_id INTEGER NOT NULL REFERENCES refunds(refund_id),
        order_id INTEGER NOT NULL REFERENCES orders(order_id),
        user_id INTEGER NOT NULL REFERENCES users(user_id),
        payment_method TEXT NOT NULL,
        amount REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending_manual'
                   CHECK(status IN ('pending_manual', 'completed', 'failed', 'cancelled')),
        notes TEXT,
        completed_at DATETIME,
        idempotency_key TEXT UNIQUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

CREATE TABLE IF NOT EXISTS refunds (
        refund_id INTEGER PRIMARY KEY AUTOINCREMENT,
        payment_id INTEGER NOT NULL REFERENCES payments(payment_id),
        amount REAL NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('requested', 'approved', 'processing', 'completed', 'rejected', 'failed')),
        rejection_reason TEXT,
        idempotency_key TEXT UNIQUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      , admin_notes TEXT);

CREATE TABLE IF NOT EXISTS return_events (
        event_id         INTEGER PRIMARY KEY AUTOINCREMENT,
        return_id        INTEGER NOT NULL,
        previous_status  TEXT,
        new_status       TEXT NOT NULL,
        actor_user_id    INTEGER,
        actor_type       TEXT NOT NULL CHECK (actor_type IN ('customer', 'admin', 'system')),
        notes            TEXT,
        created_at       TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (return_id) REFERENCES returns(return_id) ON UPDATE CASCADE ON DELETE CASCADE
      );

CREATE TABLE IF NOT EXISTS return_policies (
        policy_id   INTEGER PRIMARY KEY AUTOINCREMENT,
        name        TEXT NOT NULL UNIQUE,
        type        TEXT NOT NULL CHECK (type IN ('returnable', 'replacement_only', 'non_returnable')),
        days        INTEGER NOT NULL CHECK (days >= 0),
        created_at  TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
      );

CREATE TABLE IF NOT EXISTS returns (
        return_id          INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id           INTEGER NOT NULL,
        order_item_id      INTEGER NOT NULL,
        variant_id         INTEGER NOT NULL,
        user_id            INTEGER NOT NULL,
        request_type       TEXT NOT NULL CHECK (request_type IN ('return', 'replacement')),
        reason_code        TEXT NOT NULL CHECK (reason_code IN ('DAMAGED_ITEM', 'WRONG_ITEM_RECEIVED', 'MISSING_PARTS', 'NOT_AS_DESCRIBED', 'QUALITY_ISSUE', 'SIZE_ISSUE', 'CHANGED_MIND', 'OTHER')),
        reason_description TEXT,
        status             TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'APPROVED', 'REJECTED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'RECEIVED', 'REFUNDED', 'REPLACEMENT_SHIPPED', 'REFUND_COMPLETED', 'REPLACEMENT_COMPLETED')),
        admin_notes        TEXT,
        requested_at       TEXT,
        approved_at        TEXT,
        rejected_at        TEXT,
        completed_at       TEXT,
        created_at         TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at         TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (order_id) REFERENCES orders(order_id) ON UPDATE CASCADE ON DELETE CASCADE,
        FOREIGN KEY (order_item_id) REFERENCES order_items(order_item_id) ON UPDATE CASCADE ON DELETE CASCADE,
        FOREIGN KEY (variant_id) REFERENCES product_variants(variant_id) ON UPDATE CASCADE ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE CASCADE
      );

CREATE TABLE IF NOT EXISTS review_helpful_votes (
        vote_id     INTEGER PRIMARY KEY AUTOINCREMENT,
        review_id   INTEGER NOT NULL,
        user_id     INTEGER NOT NULL,
        created_at  TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (review_id) REFERENCES reviews(review_id) ON UPDATE CASCADE ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE CASCADE,
        UNIQUE (review_id, user_id)
      );

CREATE TABLE IF NOT EXISTS review_images (
        image_id    INTEGER PRIMARY KEY AUTOINCREMENT,
        review_id   INTEGER NOT NULL,
        image_url   TEXT NOT NULL,
        created_at  TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (review_id) REFERENCES reviews(review_id) ON UPDATE CASCADE ON DELETE CASCADE
      );

CREATE TABLE IF NOT EXISTS review_moderation_logs (
        log_id           INTEGER PRIMARY KEY AUTOINCREMENT,
        review_id        INTEGER NOT NULL,
        previous_status  TEXT,
        new_status       TEXT NOT NULL,
        actor_user_id    INTEGER NOT NULL,
        notes            TEXT,
        created_at       TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (review_id) REFERENCES reviews(review_id) ON UPDATE CASCADE ON DELETE CASCADE,
        FOREIGN KEY (actor_user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE CASCADE
      );

CREATE TABLE IF NOT EXISTS reviews (
          review_id            INTEGER PRIMARY KEY AUTOINCREMENT,
          product_id           INTEGER NOT NULL,
          user_id              INTEGER NOT NULL,
          order_item_id        INTEGER,
          rating               INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
          title                TEXT,
          comment              TEXT,
          is_verified_purchase INTEGER NOT NULL DEFAULT 1 CHECK (is_verified_purchase IN (0, 1)),
          helpful_count        INTEGER NOT NULL DEFAULT 0,
          status               TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'hidden')),
          created_at           TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at           TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (product_id) REFERENCES products(product_id) ON UPDATE CASCADE ON DELETE CASCADE,
          FOREIGN KEY (user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE CASCADE,
          FOREIGN KEY (order_item_id) REFERENCES order_items(order_item_id) ON UPDATE CASCADE ON DELETE CASCADE
        );

CREATE TABLE IF NOT EXISTS saved_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      variant_id INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON UPDATE CASCADE ON DELETE CASCADE,
      FOREIGN KEY (product_id) REFERENCES products(product_id) ON UPDATE CASCADE ON DELETE CASCADE,
      FOREIGN KEY (variant_id) REFERENCES product_variants(variant_id) ON UPDATE CASCADE ON DELETE CASCADE
    );

CREATE TABLE IF NOT EXISTS schema_versions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        version TEXT NOT NULL UNIQUE,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

CREATE TABLE IF NOT EXISTS supplier_payouts (
        payout_id INTEGER PRIMARY KEY AUTOINCREMENT,
        supplier_id INTEGER NOT NULL REFERENCES suppliers(supplier_id),
        order_id INTEGER NOT NULL REFERENCES orders(order_id),
        amount REAL NOT NULL,
        commission_deducted REAL NOT NULL,
        platform_fee_deducted REAL NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending', 'scheduled', 'processing', 'completed', 'failed')),
        timeline TEXT,
        idempotency_key TEXT UNIQUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

CREATE TABLE IF NOT EXISTS "suppliers" (
  supplier_id        INTEGER PRIMARY KEY,
  user_id            INTEGER UNIQUE,
  supplier_name      TEXT NOT NULL,
  contact_email      TEXT,
  contact_phone      TEXT,
  address_line_1     TEXT,
  address_line_2     TEXT,
  city               TEXT,
  state              TEXT,
  postal_code        TEXT,
  country_code       TEXT NOT NULL DEFAULT 'IN',
  supplier_status    TEXT NOT NULL DEFAULT 'active'
                     CHECK (supplier_status IN ('active','inactive')),
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES "users"(user_id)
    ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS "users" (
  user_id            INTEGER PRIMARY KEY,
  username           TEXT NOT NULL,
  email              TEXT NOT NULL,
  password_hash      TEXT NOT NULL,
  phone              TEXT,
  address_line_1     TEXT,
  address_line_2     TEXT,
  city               TEXT,
  state              TEXT,
  postal_code        TEXT,
  country_code       TEXT NOT NULL DEFAULT 'IN',
  role               TEXT NOT NULL DEFAULT 'customer'
                     CHECK (role IN ('customer','supplier','admin')),
  status             TEXT NOT NULL DEFAULT 'active'
                     CHECK (status IN ('active','inactive','suspended')),
  session_version    INTEGER NOT NULL DEFAULT 0,
  created_at         TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(user_id),
        type TEXT NOT NULL CHECK(type IN ('deposit', 'payment', 'refund', 'adjustment_credit', 'adjustment_debit')),
        amount REAL NOT NULL,
        reference_id TEXT,
        idempotency_key TEXT UNIQUE,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

CREATE INDEX IF NOT EXISTS idx_analytics_events_created_at ON analytics_events(created_at);

CREATE INDEX IF NOT EXISTS idx_analytics_events_event_name ON analytics_events(event_name);

CREATE INDEX IF NOT EXISTS idx_analytics_events_product_id ON analytics_events(product_id);

CREATE INDEX IF NOT EXISTS idx_analytics_events_session_id ON analytics_events(session_id);

CREATE INDEX IF NOT EXISTS idx_api_metrics_created_at ON api_metrics(created_at);

CREATE INDEX IF NOT EXISTS idx_api_metrics_path ON api_metrics(path);

CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_coupon ON coupon_redemptions(coupon_id);

CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_user_coupon ON coupon_redemptions(user_id, coupon_id);

CREATE INDEX IF NOT EXISTS idx_inventory_created ON inventory_movements(created_at);

CREATE INDEX IF NOT EXISTS idx_inventory_variant ON inventory_movements(variant_id);

CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(user_id, is_read);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_cart_per_user ON cart(user_id) WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_purchase_order_items_po ON purchase_order_items(po_id);

CREATE INDEX IF NOT EXISTS idx_purchase_order_items_variant ON purchase_order_items(variant_id);

CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON purchase_orders(status);

CREATE INDEX IF NOT EXISTS idx_purchase_orders_supplier ON purchase_orders(supplier_id);

CREATE INDEX IF NOT EXISTS idx_return_events_return_id ON return_events(return_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_returns_active_unique
      ON returns(order_id, variant_id)
      WHERE status <> 'REJECTED'
      AND status <> 'REFUND_COMPLETED'
      AND status <> 'REPLACEMENT_COMPLETED'
    ;

CREATE INDEX IF NOT EXISTS idx_returns_order_variant ON returns(order_id, variant_id);

CREATE INDEX IF NOT EXISTS idx_review_helpful_votes_review_user ON review_helpful_votes(review_id, user_id);

CREATE INDEX IF NOT EXISTS idx_review_images_review_id ON review_images(review_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviews_order_item_user
      ON reviews(order_item_id, user_id)
      WHERE order_item_id IS NOT NULL
    ;

CREATE INDEX IF NOT EXISTS ix_alerts_read_status ON alerts(is_read);

CREATE INDEX IF NOT EXISTS ix_alerts_type ON alerts(type);

CREATE INDEX IF NOT EXISTS ix_cart_items_new_variant ON "cart_items"(variant_id);

CREATE INDEX IF NOT EXISTS ix_cart_new_user_status ON "cart"(user_id, status);

CREATE INDEX IF NOT EXISTS ix_inventory_reorder ON "inventory"(reorder_level, available_stock);

CREATE INDEX IF NOT EXISTS ix_inventory_supplier ON "inventory"(supplier_id);

CREATE INDEX IF NOT EXISTS ix_order_items_new_variant ON "order_items"(variant_id);

CREATE INDEX IF NOT EXISTS ix_orders_status_payment ON orders(status, payment_status);

CREATE INDEX IF NOT EXISTS ix_orders_user_date ON orders(user_id, placed_at);

CREATE INDEX IF NOT EXISTS ix_product_attributes_product ON product_attributes(product_id);

CREATE INDEX IF NOT EXISTS ix_product_images_product ON product_images(product_id);

CREATE INDEX IF NOT EXISTS ix_product_media_product ON product_media(product_id);

CREATE INDEX IF NOT EXISTS ix_product_media_variant ON product_media(variant_id);

CREATE INDEX IF NOT EXISTS ix_product_variants_product ON product_variants(product_id);

CREATE INDEX IF NOT EXISTS ix_products_new_category ON "products"(category_id);

CREATE INDEX IF NOT EXISTS ix_products_new_name ON "products"(product_name);

CREATE INDEX IF NOT EXISTS ix_products_new_status ON "products"(product_status);

CREATE INDEX IF NOT EXISTS ix_products_new_supplier ON "products"(supplier_id);

CREATE INDEX IF NOT EXISTS ix_suppliers_new_status ON "suppliers"(supplier_status);

CREATE INDEX IF NOT EXISTS ix_users_new_role_status ON "users"(role, status);

CREATE UNIQUE INDEX IF NOT EXISTS ux_active_alerts_per_variant ON alerts(type, variant_id) WHERE resolved_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_categories_new_name ON "categories"(category_name);

CREATE UNIQUE INDEX IF NOT EXISTS ux_categories_new_slug ON "categories"(category_slug);

CREATE UNIQUE INDEX IF NOT EXISTS ux_daily_api_metrics ON daily_api_metrics(date, method, path, status_code);

CREATE UNIQUE INDEX IF NOT EXISTS ux_daily_event_metrics ON daily_event_metrics(date, event_name, product_id, category_id);

CREATE UNIQUE INDEX IF NOT EXISTS ux_products_new_sku ON "products"(sku) WHERE sku IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_products_slug ON products(slug);

CREATE UNIQUE INDEX IF NOT EXISTS ux_saved_items_user_variant ON saved_items(user_id, variant_id)
  ;

CREATE UNIQUE INDEX IF NOT EXISTS ux_suppliers_new_name ON "suppliers"(supplier_name);

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_new_email ON "users"(email);

CREATE UNIQUE INDEX IF NOT EXISTS ux_users_new_username ON "users"(username);
