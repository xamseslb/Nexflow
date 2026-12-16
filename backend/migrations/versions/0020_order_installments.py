"""Persist the chosen interest-free payment term; preserve all historical prices."""

from alembic import op

revision = "0020"
down_revision = "0019"


def upgrade():
    op.execute("""
      ALTER TABLE hub.orders ADD COLUMN payment_months integer NOT NULL DEFAULT 1
        CHECK(payment_months IN (1,6,12,24));
      -- Existing orders remain pay-in-full. The API cannot update this frozen term.
      CREATE FUNCTION hub_private.guard_installments() RETURNS trigger
      LANGUAGE plpgsql SET search_path='' AS $$
      DECLARE principal bigint;
      BEGIN
        IF NEW.payment_months>1 THEN
          SELECT coalesce(sum((item->>'line_total_ore')::bigint),0) INTO principal
          FROM jsonb_array_elements(NEW.items) item WHERE item->>'billing_interval'='one_time';
          IF principal<NEW.payment_months THEN
            RAISE EXCEPTION 'Installments require a one-time principal';
          END IF;
        END IF;
        RETURN NEW;
      END $$;
      REVOKE ALL ON FUNCTION hub_private.guard_installments() FROM PUBLIC;
      CREATE TRIGGER guard_installments BEFORE INSERT OR UPDATE ON hub.orders
        FOR EACH ROW EXECUTE FUNCTION hub_private.guard_installments();
    """)


def downgrade():
    raise RuntimeError("Bevar betalingsvilkår på lagrede ordre; bruk en fremoverrettet migrering.")
