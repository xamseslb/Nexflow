"""Versioned product catalog, private order drafts and manual message journal."""

from alembic import op

revision = "0013"
down_revision = "0012"


def upgrade():
    # Keep this migration independent of future ORM edits. Existing products remain
    # active and their historical price/commission snapshots are unchanged.
    op.execute("""
      ALTER TABLE hub.products
        ADD COLUMN sku varchar(80) NOT NULL DEFAULT '',
        ADD COLUMN description text NOT NULL DEFAULT '',
        ADD COLUMN category varchar(100) NOT NULL DEFAULT '',
        ADD COLUMN billing_interval varchar(20) NOT NULL DEFAULT 'one_time',
        ADD COLUMN price_includes_vat boolean NOT NULL DEFAULT true,
        ADD COLUMN active boolean NOT NULL DEFAULT true,
        ADD CONSTRAINT product_billing_interval CHECK (billing_interval IN ('one_time','monthly','yearly'));
      CREATE UNIQUE INDEX products_project_sku ON hub.products(project_id, sku) WHERE sku <> '';
      CREATE POLICY catalog_create ON hub.products FOR INSERT TO hub_api
        WITH CHECK (hub_private.project_role(project_id) IN ('leader','admin'));
      CREATE POLICY catalog_update ON hub.products FOR UPDATE TO hub_api
        USING (hub_private.project_role(project_id) IN ('leader','admin'))
        WITH CHECK (hub_private.project_role(project_id) IN ('leader','admin'));
      GRANT INSERT ON hub.products TO hub_api;
      GRANT UPDATE(name, price_ore, hub_bps, seller_bps, rule_version, sku, description,
        category, billing_interval, price_includes_vat, active) ON hub.products TO hub_api;

      CREATE TABLE hub.orders (
        id uuid PRIMARY KEY,
        created_at timestamptz NOT NULL DEFAULT now(),
        partner_id uuid NOT NULL,
        project_id uuid NOT NULL,
        lead_id uuid NOT NULL,
        seller_id uuid NOT NULL,
        status varchar(30) NOT NULL,
        items jsonb NOT NULL,
        total_ore bigint NOT NULL,
        note text NOT NULL,
        due_at timestamptz,
        updated_at timestamptz NOT NULL DEFAULT now(),
        offered_at timestamptz,
        confirmed_at timestamptz,
        completed_at timestamptz,
        version integer NOT NULL,
        idempotency_key uuid NOT NULL,
        request_digest varchar(64) NOT NULL,
        UNIQUE(id, project_id, partner_id),
        UNIQUE(project_id, seller_id, idempotency_key),
        FOREIGN KEY(project_id, partner_id) REFERENCES hub.projects(id, partner_id),
        FOREIGN KEY(lead_id, project_id, partner_id) REFERENCES hub.leads(id, project_id, partner_id),
        FOREIGN KEY(project_id, seller_id) REFERENCES hub.memberships(project_id, user_id),
        CHECK(status IN ('draft','offered','customer_confirmed','completed','cancelled')),
        CHECK(total_ore > 0 AND total_ore <= 5000000000000),
        CHECK(version > 0),
        CHECK(jsonb_typeof(items) = 'array' AND jsonb_array_length(items) BETWEEN 1 AND 50)
      );
      CREATE INDEX orders_project_recent ON hub.orders(project_id, created_at DESC, id);
      CREATE INDEX orders_seller_due ON hub.orders(project_id, seller_id, due_at);
      ALTER TABLE hub.orders ENABLE ROW LEVEL SECURITY;
      CREATE POLICY order_read ON hub.orders FOR SELECT TO hub_api
        USING (hub_private.project_role(project_id) IN ('leader','admin') OR
          (seller_id = auth.uid() AND hub_private.project_role(project_id) IN ('seller','booker','closer')));
      CREATE POLICY order_create ON hub.orders FOR INSERT TO hub_api
        WITH CHECK (seller_id = auth.uid() AND hub_private.project_role(project_id) IN ('seller','booker','closer','leader','admin'));
      CREATE POLICY order_update ON hub.orders FOR UPDATE TO hub_api
        USING (hub_private.project_role(project_id) IN ('leader','admin') OR
          (seller_id = auth.uid() AND hub_private.project_role(project_id) IN ('seller','booker','closer')))
        WITH CHECK (hub_private.project_role(project_id) IN ('leader','admin') OR
          (seller_id = auth.uid() AND hub_private.project_role(project_id) IN ('seller','booker','closer')));
      GRANT SELECT, INSERT ON hub.orders TO hub_api;
      GRANT UPDATE(status, items, total_ore, note, due_at, updated_at, offered_at,
        confirmed_at, completed_at, version) ON hub.orders TO hub_api;

      CREATE TABLE hub.order_messages (
        id uuid PRIMARY KEY,
        created_at timestamptz NOT NULL DEFAULT now(),
        partner_id uuid NOT NULL,
        project_id uuid NOT NULL,
        order_id uuid NOT NULL,
        created_by uuid NOT NULL,
        direction varchar(20) NOT NULL,
        body text NOT NULL,
        evidence text NOT NULL,
        source varchar(20) NOT NULL,
        occurred_at timestamptz NOT NULL,
        idempotency_key uuid NOT NULL,
        request_digest varchar(64) NOT NULL,
        UNIQUE(id, project_id, partner_id),
        UNIQUE(order_id, created_by, idempotency_key),
        FOREIGN KEY(project_id, partner_id) REFERENCES hub.projects(id, partner_id),
        FOREIGN KEY(order_id, project_id, partner_id) REFERENCES hub.orders(id, project_id, partner_id),
        FOREIGN KEY(project_id, created_by) REFERENCES hub.memberships(project_id, user_id),
        CHECK(direction IN ('internal','inbound','outbound')),
        CHECK(source IN ('manual','workflow')),
        CHECK(length(trim(body)) > 0),
        CHECK(direction = 'internal' OR length(trim(evidence)) >= 3)
      );
      CREATE INDEX messages_order_recent ON hub.order_messages(order_id, created_at DESC, id);
      ALTER TABLE hub.order_messages ENABLE ROW LEVEL SECURITY;
      CREATE POLICY message_read ON hub.order_messages FOR SELECT TO hub_api
        USING (EXISTS(SELECT 1 FROM hub.orders o WHERE o.id = order_id AND o.project_id = order_messages.project_id));
      CREATE POLICY message_create ON hub.order_messages FOR INSERT TO hub_api
        WITH CHECK (created_by = auth.uid() AND EXISTS(
          SELECT 1 FROM hub.orders o WHERE o.id = order_id AND o.project_id = order_messages.project_id));
      GRANT SELECT, INSERT ON hub.order_messages TO hub_api;

      -- Even a direct API-role write cannot alter the prices of an offered order
      -- or skip from a draft to a completed order. The journal itself is append-only.
      CREATE FUNCTION hub_private.guard_order() RETURNS trigger LANGUAGE plpgsql
        SET search_path = '' AS $$
      BEGIN
        IF TG_OP = 'INSERT' THEN
          IF NEW.status <> 'draft' OR NEW.version <> 1 OR NEW.offered_at IS NOT NULL
             OR NEW.confirmed_at IS NOT NULL OR NEW.completed_at IS NOT NULL THEN
            RAISE EXCEPTION 'orders must begin as drafts';
          END IF;
        ELSE
          IF NEW.version <> OLD.version + 1 THEN
            RAISE EXCEPTION 'order version must advance once';
          END IF;
          IF OLD.status <> 'draft' AND (NEW.items IS DISTINCT FROM OLD.items OR
            NEW.total_ore IS DISTINCT FROM OLD.total_ore) THEN
            RAISE EXCEPTION 'offered order prices are immutable';
          END IF;
          IF NEW.status <> OLD.status AND NOT (
            (OLD.status = 'draft' AND NEW.status IN ('offered','cancelled')) OR
            (OLD.status = 'offered' AND NEW.status IN ('customer_confirmed','cancelled')) OR
            (OLD.status = 'customer_confirmed' AND NEW.status IN ('completed','cancelled'))
          ) THEN
            RAISE EXCEPTION 'invalid order status transition';
          END IF;
        END IF;
        IF NEW.total_ore <> (SELECT sum((item->>'line_total_ore')::bigint)
          FROM jsonb_array_elements(NEW.items) item) THEN
          RAISE EXCEPTION 'order total does not match lines';
        END IF;
        RETURN NEW;
      END;
      $$;
      REVOKE ALL ON FUNCTION hub_private.guard_order() FROM PUBLIC;
      CREATE TRIGGER guard_order BEFORE INSERT OR UPDATE ON hub.orders
        FOR EACH ROW EXECUTE FUNCTION hub_private.guard_order();
    """)


def downgrade():
    raise RuntimeError("Use a reviewed forward migration to preserve orders and customer evidence")
