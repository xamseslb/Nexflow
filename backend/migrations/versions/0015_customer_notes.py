"""Persistent customer notes with the same visibility as call notes."""

from alembic import op

revision = "0015"
down_revision = "0014"


def upgrade():
    op.execute("""
      CREATE TABLE hub.customer_notes (
        id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(),
        project_id uuid NOT NULL, partner_id uuid NOT NULL, lead_id uuid NOT NULL,
        created_by uuid NOT NULL, body varchar(4000) NOT NULL CHECK (length(trim(body)) > 0),
        idempotency_key uuid NOT NULL,
        UNIQUE (id,project_id,partner_id), UNIQUE (project_id,created_by,idempotency_key),
        FOREIGN KEY (project_id,partner_id) REFERENCES hub.projects(id,partner_id),
        FOREIGN KEY (lead_id,project_id,partner_id) REFERENCES hub.leads(id,project_id,partner_id),
        FOREIGN KEY (project_id,created_by) REFERENCES hub.memberships(project_id,user_id)
      );
      CREATE INDEX customer_notes_history ON hub.customer_notes(project_id,lead_id,created_at DESC,id);
      ALTER TABLE hub.customer_notes ENABLE ROW LEVEL SECURITY;
      CREATE POLICY customer_note_read ON hub.customer_notes FOR SELECT TO hub_api USING (
        EXISTS (SELECT 1 FROM hub.leads l WHERE l.id=customer_notes.lead_id
          AND l.project_id=customer_notes.project_id)
        AND (hub_private.project_role(project_id) IN ('leader','admin')
          OR (hub_private.project_role(project_id) IN ('seller','booker','closer') AND
            (created_by=auth.uid() OR EXISTS (
              SELECT 1 FROM hub.leads l JOIN hub.call_lists q ON q.id=l.call_list_id
              WHERE l.id=customer_notes.lead_id AND l.project_id=customer_notes.project_id
                AND q.assignee_id=auth.uid()))))
      );
      CREATE POLICY customer_note_create ON hub.customer_notes FOR INSERT TO hub_api WITH CHECK (
        created_by=auth.uid() AND hub_private.project_role(project_id) IN ('seller','booker','closer','leader','admin')
        AND EXISTS (SELECT 1 FROM hub.leads l JOIN hub.projects p ON p.id=l.project_id
          WHERE l.id=customer_notes.lead_id AND l.project_id=customer_notes.project_id AND p.active)
      );
      GRANT SELECT, INSERT ON hub.customer_notes TO hub_api;
    """)


def downgrade():
    raise RuntimeError("Bevar kundenotatene. Bruk en fremoverrettet migrering.")
