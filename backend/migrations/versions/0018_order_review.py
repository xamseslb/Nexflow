"""Separate new order review from customer signature; preserve historical agreements."""

from alembic import op

revision = "0018"
down_revision = "0017"


def upgrade():
    op.execute("""
      -- Existing orders keep their documented lifecycle. New orders require the new gate.
      ALTER TABLE hub.orders ADD COLUMN review_required boolean NOT NULL DEFAULT false;
      ALTER TABLE hub.orders ALTER COLUMN review_required SET DEFAULT true;
      ALTER TABLE hub.orders ADD COLUMN reviewed_by uuid;
      ALTER TABLE hub.orders ADD COLUMN reviewed_at timestamptz;
      ALTER TABLE hub.orders ADD COLUMN review_note varchar(4000);
      ALTER TABLE hub.orders ADD CONSTRAINT order_reviewer_fk FOREIGN KEY(project_id,reviewed_by)
        REFERENCES hub.memberships(project_id,user_id);
      ALTER TABLE hub.orders ADD CONSTRAINT order_review_consistent CHECK (
        (reviewed_by IS NULL AND reviewed_at IS NULL AND review_note IS NULL) OR
        (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL AND review_note IS NOT NULL AND length(trim(review_note)) >= 3)
      );
      GRANT UPDATE(reviewed_by,reviewed_at,review_note) ON hub.orders TO hub_api;
      CREATE FUNCTION hub_private.guard_order_review() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
      BEGIN
        IF TG_OP='INSERT' THEN
          IF current_user='hub_api' AND (NOT NEW.review_required OR NEW.reviewed_by IS NOT NULL) THEN
            RAISE EXCEPTION 'new orders require independent review' USING ERRCODE='42501';
          END IF;
        ELSE
          IF NEW.review_required IS DISTINCT FROM OLD.review_required THEN
            RAISE EXCEPTION 'review requirement is immutable' USING ERRCODE='42501';
          END IF;
          IF NEW.items IS DISTINCT FROM OLD.items OR NEW.total_ore IS DISTINCT FROM OLD.total_ore THEN
            NEW.reviewed_by := NULL; NEW.reviewed_at := NULL; NEW.review_note := NULL;
          ELSIF (NEW.reviewed_by,NEW.reviewed_at,NEW.review_note) IS DISTINCT FROM
                (OLD.reviewed_by,OLD.reviewed_at,OLD.review_note) THEN
            IF hub_private.project_role(NEW.project_id) NOT IN ('leader','admin') OR
               NEW.reviewed_by IS DISTINCT FROM auth.uid() OR NEW.status<>'draft' THEN
              RAISE EXCEPTION 'order review requires manager' USING ERRCODE='42501';
            END IF;
          END IF;
          IF NEW.review_required AND NEW.status IS DISTINCT FROM OLD.status THEN
            IF NEW.status='offered' AND NEW.reviewed_at IS NULL THEN
              RAISE EXCEPTION 'manager review is required before offering';
            END IF;
            -- No signature provider is connected. A manual status update is not a BankID signature.
            IF NEW.status IN ('customer_confirmed','completed') THEN
              RAISE EXCEPTION 'verified customer signing is not connected';
            END IF;
          END IF;
        END IF;
        RETURN NEW;
      END $$;
      REVOKE ALL ON FUNCTION hub_private.guard_order_review() FROM PUBLIC;
      CREATE TRIGGER guard_order_review BEFORE INSERT OR UPDATE ON hub.orders
        FOR EACH ROW EXECUTE FUNCTION hub_private.guard_order_review();
    """)


def downgrade():
    raise RuntimeError("Bevar lederkontroll og historikk. Bruk en fremoverrettet migrering.")
