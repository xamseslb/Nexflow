"""Service handoffs and durable decline routing, without external integrations."""

from alembic import op

revision = "0019"
down_revision = "0018"


def upgrade():
    op.execute("""
      ALTER TABLE hub.leads ADD COLUMN last_decline_reason varchar(30),
        ADD COLUMN queue_deferred_at timestamptz;
      ALTER TABLE hub.calls DROP CONSTRAINT calls_decline_reason_check;
      ALTER TABLE hub.calls ADD CONSTRAINT calls_decline_reason_check CHECK (
        decline_reason IS NULL OR (outcome IS NOT DISTINCT FROM 'declined' AND
        decline_reason IN ('no_need','price','existing_supplier','timing','other','do_not_contact')));
      ALTER TABLE hub.leads ADD CONSTRAINT lead_decline_reason_check CHECK (
        last_decline_reason IS NULL OR last_decline_reason IN
        ('no_need','price','existing_supplier','timing','other','do_not_contact'));
      -- Existing history becomes searchable; never reactivate a historical rejection.
      UPDATE hub.leads l SET last_decline_reason=c.decline_reason FROM (
        SELECT DISTINCT ON (lead_id) lead_id,decline_reason FROM hub.calls
        WHERE outcome='declined' AND completed_at IS NOT NULL
        ORDER BY lead_id,completed_at DESC,id DESC
      ) c WHERE c.lead_id=l.id;
      CREATE INDEX leads_decline_reason ON hub.leads(project_id,last_decline_reason);
      CREATE TABLE hub.specialist_requests (
        id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(),
        project_id uuid NOT NULL, partner_id uuid NOT NULL, lead_id uuid NOT NULL,
        service_id uuid NOT NULL, created_by uuid NOT NULL, assignee_id uuid,
        service_name varchar(200) NOT NULL, customer jsonb NOT NULL,
        need varchar(2000) NOT NULL CHECK(length(trim(need))>0),
        question varchar(1000) NOT NULL, preferred_at timestamptz,
        preferred_note varchar(500) NOT NULL DEFAULT '',
        status varchar(20) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','assigned','done','cancelled')),
        resolution varchar(2000) NOT NULL DEFAULT '', version integer NOT NULL DEFAULT 1 CHECK(version>0),
        idempotency_key uuid NOT NULL, request_digest varchar(64) NOT NULL,
        CHECK(status<>'assigned' OR assignee_id IS NOT NULL),
        UNIQUE(id,project_id,partner_id), UNIQUE(project_id,created_by,idempotency_key),
        FOREIGN KEY(project_id,partner_id) REFERENCES hub.projects(id,partner_id),
        FOREIGN KEY(lead_id,project_id,partner_id) REFERENCES hub.leads(id,project_id,partner_id),
        FOREIGN KEY(service_id,project_id,partner_id) REFERENCES hub.products(id,project_id,partner_id),
        FOREIGN KEY(project_id,created_by) REFERENCES hub.memberships(project_id,user_id),
        FOREIGN KEY(project_id,assignee_id) REFERENCES hub.memberships(project_id,user_id)
      );
      CREATE INDEX specialist_inbox ON hub.specialist_requests(project_id,assignee_id,status);
      ALTER TABLE hub.specialist_requests ENABLE ROW LEVEL SECURITY;
      CREATE POLICY specialist_read ON hub.specialist_requests FOR SELECT TO hub_api USING (
        hub_private.project_role(project_id) IN ('leader','admin') OR
        (hub_private.project_role(project_id) IN ('seller','booker','closer') AND
          (created_by=auth.uid() OR assignee_id=auth.uid()))
      );
      CREATE POLICY specialist_create ON hub.specialist_requests FOR INSERT TO hub_api WITH CHECK (
        created_by=auth.uid() AND assignee_id IS NULL AND status='pending'
        AND hub_private.project_role(project_id) IN ('seller','booker','closer','leader','admin')
        AND EXISTS(SELECT 1 FROM hub.leads l WHERE l.id=lead_id AND l.project_id=specialist_requests.project_id AND NOT l.blocked)
      );
      CREATE POLICY specialist_update ON hub.specialist_requests FOR UPDATE TO hub_api
      USING (hub_private.project_role(project_id) IN ('leader','admin') OR
        (assignee_id=auth.uid() AND hub_private.project_role(project_id) IN ('seller','booker','closer')))
      WITH CHECK (hub_private.project_role(project_id) IN ('leader','admin') OR
        (assignee_id=auth.uid() AND hub_private.project_role(project_id) IN ('seller','booker','closer')));
      GRANT SELECT,INSERT ON hub.specialist_requests TO hub_api;
      GRANT UPDATE(assignee_id,status,resolution,version) ON hub.specialist_requests TO hub_api;
      -- Even direct SQL through the runtime role cannot let a specialist reassign work.
      CREATE FUNCTION hub_private.guard_specialist() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NOT EXISTS(SELECT 1 FROM hub.projects WHERE id=NEW.project_id AND active) THEN
          RAISE EXCEPTION 'Project paused';
        END IF;
        IF hub_private.project_role(NEW.project_id) NOT IN ('leader','admin') AND
          (NEW.assignee_id IS DISTINCT FROM OLD.assignee_id OR NEW.status NOT IN ('done','cancelled')) THEN
          RAISE EXCEPTION 'Manager assignment required';
        END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER specialist_guard BEFORE UPDATE ON hub.specialist_requests
      FOR EACH ROW EXECUTE FUNCTION hub_private.guard_specialist();
    """)


def downgrade():
    raise RuntimeError("Bevar avslag og spesialistforespørsler; bruk en fremoverrettet migrering.")
