"""Keep won customers and meeting outcomes consistent with confirmed agreements."""

from alembic import op

revision = "0014"
down_revision = "0013"


def upgrade():
    op.execute("""
      CREATE FUNCTION hub_private.sync_agreement_customer() RETURNS trigger
      LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
      BEGIN
        -- Serialize changes for the same customer, including agreements owned by
        -- other sellers that the caller cannot read through RLS.
        PERFORM 1 FROM hub.leads WHERE id=NEW.lead_id AND project_id=NEW.project_id
          AND partner_id=NEW.partner_id FOR UPDATE;
        IF NEW.status IN ('customer_confirmed','completed') THEN
          UPDATE hub.leads SET status='sold', callback_at=NULL,
            reserved_by=NULL, reserved_until=NULL
            WHERE id=NEW.lead_id AND project_id=NEW.project_id AND partner_id=NEW.partner_id;
        ELSIF TG_OP='UPDATE' AND OLD.status='customer_confirmed' AND NEW.status='cancelled'
          AND NOT EXISTS (SELECT 1 FROM hub.orders o WHERE o.lead_id=NEW.lead_id
            AND o.project_id=NEW.project_id AND o.partner_id=NEW.partner_id
            AND o.status IN ('customer_confirmed','completed'))
          AND NOT EXISTS (SELECT 1 FROM hub.sales s WHERE s.lead_id=NEW.lead_id
            AND s.project_id=NEW.project_id AND s.partner_id=NEW.partner_id) THEN
          UPDATE hub.leads SET status='new' WHERE id=NEW.lead_id
            AND project_id=NEW.project_id AND partner_id=NEW.partner_id AND status='sold';
        END IF;
        RETURN NEW;
      END $$;
      REVOKE ALL ON FUNCTION hub_private.sync_agreement_customer() FROM PUBLIC;
      CREATE TRIGGER agreement_customer AFTER INSERT OR UPDATE OF status ON hub.orders
        FOR EACH ROW EXECUTE FUNCTION hub_private.sync_agreement_customer();

      -- Bring existing confirmed agreements into the same customer flow.
      UPDATE hub.leads l SET status='sold', callback_at=NULL,
        reserved_by=NULL, reserved_until=NULL
        WHERE EXISTS (SELECT 1 FROM hub.orders o WHERE o.lead_id=l.id
          AND o.project_id=l.project_id AND o.partner_id=l.partner_id
          AND o.status IN ('customer_confirmed','completed'));

      CREATE OR REPLACE FUNCTION hub_private.complete_meeting(target uuid, appointment uuid, result text)
      RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
      DECLARE m hub.meetings%ROWTYPE;
      BEGIN
        IF COALESCE(hub_private.project_role(target),'') NOT IN ('closer','leader','admin')
            OR auth.uid() IS NULL THEN RETURN 'missing'; END IF;
        IF result IS NULL OR result NOT IN ('qualified','not_qualified','no_show','offer_sent','sold')
            THEN RETURN 'invalid'; END IF;
        SELECT * INTO m FROM hub.meetings WHERE id=appointment AND project_id=target
          AND closer_id=auth.uid() FOR UPDATE;
        IF NOT FOUND THEN RETURN 'missing'; END IF;
        IF m.outcome=result THEN RETURN 'already_saved'; END IF;
        IF m.outcome<>'booked' THEN RETURN 'finalized'; END IF;
        IF m.ends_at > now() THEN RETURN 'future'; END IF;
        IF result='sold'
          AND NOT EXISTS (SELECT 1 FROM hub.sales s WHERE s.lead_id=m.lead_id
            AND s.project_id=m.project_id AND s.partner_id=m.partner_id)
          AND NOT EXISTS (SELECT 1 FROM hub.orders o WHERE o.lead_id=m.lead_id
            AND o.project_id=m.project_id AND o.partner_id=m.partner_id
            AND o.status IN ('customer_confirmed','completed')) THEN RETURN 'missing_sale'; END IF;
        IF result='offer_sent' THEN
          UPDATE hub.leads SET pipeline_step=greatest(pipeline_step,6) WHERE id=m.lead_id AND
            project_id=m.project_id AND partner_id=m.partner_id AND status NOT IN ('sold','declined');
        END IF;
        UPDATE hub.meetings SET outcome=result WHERE id=m.id;
        RETURN 'saved';
      END $$;
    """)


def downgrade():
    raise RuntimeError("Bevar avtalehistorikken. Bruk en gjennomgått fremovermigrering.")
