"""Internal team meetings and explicitly measured manual call durations."""

from alembic import op

revision = "0022"
down_revision = "0021"


def upgrade():
    op.execute("""
      ALTER TABLE hub.calls ADD COLUMN talk_seconds integer,
        ADD CONSTRAINT calls_talk_seconds CHECK(talk_seconds BETWEEN 0 AND 28800);
      GRANT UPDATE(talk_seconds) ON hub.calls TO hub_api;
      -- Existing task RLS still restricts updates to its owner or a project manager.
      GRANT UPDATE(due_at) ON hub.follow_ups TO hub_api;

      CREATE TABLE hub.team_meetings (
        id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(),
        project_id uuid NOT NULL, partner_id uuid NOT NULL,
        title varchar(160) NOT NULL CHECK(length(trim(title)) > 0),
        note varchar(4000) NOT NULL DEFAULT '', location varchar(300) NOT NULL DEFAULT '',
        starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
        status varchar(12) NOT NULL DEFAULT 'planned' CHECK(status IN ('planned','cancelled')),
        version integer NOT NULL DEFAULT 1 CHECK(version >= 1),
        created_by uuid NOT NULL, idempotency_key uuid NOT NULL, initial_request jsonb NOT NULL,
        CHECK(ends_at > starts_at AND ends_at <= starts_at + interval '24 hours'),
        UNIQUE(id,project_id,partner_id), UNIQUE(project_id,created_by,idempotency_key),
        FOREIGN KEY(project_id,partner_id) REFERENCES hub.projects(id,partner_id),
        FOREIGN KEY(project_id,created_by) REFERENCES hub.memberships(project_id,user_id)
      );
      CREATE INDEX team_meetings_schedule ON hub.team_meetings(project_id,starts_at,id);
      ALTER TABLE hub.team_meetings ENABLE ROW LEVEL SECURITY;
      CREATE POLICY team_meeting_read ON hub.team_meetings FOR SELECT TO hub_api USING (
        hub_private.project_role(project_id) IN ('seller','booker','closer','leader','admin')
      );
      CREATE POLICY team_meeting_create ON hub.team_meetings FOR INSERT TO hub_api WITH CHECK (
        created_by=auth.uid() AND hub_private.project_role(project_id) IN ('leader','admin')
      );
      CREATE POLICY team_meeting_update ON hub.team_meetings FOR UPDATE TO hub_api
        USING (hub_private.project_role(project_id) IN ('leader','admin'))
        WITH CHECK (hub_private.project_role(project_id) IN ('leader','admin'));
      GRANT SELECT,INSERT ON hub.team_meetings TO hub_api;
      GRANT UPDATE(title,note,location,starts_at,ends_at,status,version)
        ON hub.team_meetings TO hub_api;
    """)


def downgrade():
    raise RuntimeError("Bevar møtene og målt samtaletid; bruk en fremoverrettet migrering.")
