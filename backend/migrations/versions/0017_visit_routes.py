"""Leader-published visit plans; no paid mapping provider or extra lead access."""

from alembic import op

revision = "0017"
down_revision = "0016"


def upgrade():
    op.execute("""
      CREATE TABLE hub.visit_routes (
        id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(),
        project_id uuid NOT NULL, partner_id uuid NOT NULL,
        name varchar(100) NOT NULL CHECK (length(trim(name)) > 0),
        city varchar(100) NOT NULL, mode varchar(10) NOT NULL CHECK (mode IN ('walk','drive')),
        note varchar(2000) NOT NULL DEFAULT '', assignee_id uuid,
        active boolean NOT NULL DEFAULT true, revision integer NOT NULL DEFAULT 1,
        created_by uuid NOT NULL, idempotency_key uuid NOT NULL, initial_request jsonb NOT NULL,
        UNIQUE(id,project_id,partner_id), UNIQUE(project_id,created_by,idempotency_key),
        FOREIGN KEY(project_id,partner_id) REFERENCES hub.projects(id,partner_id),
        FOREIGN KEY(project_id,assignee_id) REFERENCES hub.memberships(project_id,user_id),
        FOREIGN KEY(project_id,created_by) REFERENCES hub.memberships(project_id,user_id)
      );
      CREATE TABLE hub.visit_stops (
        id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(),
        project_id uuid NOT NULL, partner_id uuid NOT NULL, route_id uuid NOT NULL, lead_id uuid NOT NULL,
        position integer NOT NULL CHECK (position BETWEEN 1 AND 50),
        status varchar(10) NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','visited','skipped')),
        completed_at timestamptz,
        CHECK ((status='pending' AND completed_at IS NULL) OR (status<>'pending' AND completed_at IS NOT NULL)),
        UNIQUE(route_id,position), UNIQUE(route_id,lead_id),
        FOREIGN KEY(project_id,partner_id) REFERENCES hub.projects(id,partner_id),
        FOREIGN KEY(route_id,project_id,partner_id) REFERENCES hub.visit_routes(id,project_id,partner_id),
        FOREIGN KEY(lead_id,project_id,partner_id) REFERENCES hub.leads(id,project_id,partner_id)
      );
      CREATE INDEX visit_routes_owner ON hub.visit_routes(project_id,assignee_id,created_at DESC);
      ALTER TABLE hub.visit_routes ENABLE ROW LEVEL SECURITY;
      ALTER TABLE hub.visit_stops ENABLE ROW LEVEL SECURITY;
      CREATE POLICY visit_route_read ON hub.visit_routes FOR SELECT TO hub_api USING (
        hub_private.project_role(project_id) IN ('leader','admin') OR
        (active AND assignee_id=auth.uid() AND hub_private.project_role(project_id) IN ('seller','booker','closer'))
      );
      CREATE POLICY visit_route_create ON hub.visit_routes FOR INSERT TO hub_api WITH CHECK (
        created_by=auth.uid() AND hub_private.project_role(project_id) IN ('leader','admin')
      );
      CREATE POLICY visit_route_update ON hub.visit_routes FOR UPDATE TO hub_api
        USING (hub_private.project_role(project_id) IN ('leader','admin'))
        WITH CHECK (hub_private.project_role(project_id) IN ('leader','admin'));
      CREATE POLICY visit_stop_read ON hub.visit_stops FOR SELECT TO hub_api USING (
        EXISTS (SELECT 1 FROM hub.visit_routes r WHERE r.id=visit_stops.route_id AND r.project_id=visit_stops.project_id)
        AND EXISTS (SELECT 1 FROM hub.leads l WHERE l.id=visit_stops.lead_id AND l.project_id=visit_stops.project_id)
      );
      CREATE POLICY visit_stop_create ON hub.visit_stops FOR INSERT TO hub_api WITH CHECK (
        hub_private.project_role(project_id) IN ('leader','admin')
        AND EXISTS (SELECT 1 FROM hub.visit_routes r WHERE r.id=visit_stops.route_id AND r.project_id=visit_stops.project_id)
        AND EXISTS (SELECT 1 FROM hub.leads l WHERE l.id=visit_stops.lead_id AND l.project_id=visit_stops.project_id)
      );
      CREATE POLICY visit_stop_update ON hub.visit_stops FOR UPDATE TO hub_api USING (
        EXISTS (SELECT 1 FROM hub.visit_routes r JOIN hub.projects p ON p.id=r.project_id
          WHERE r.id=visit_stops.route_id AND r.project_id=visit_stops.project_id AND r.active AND p.active
          AND (r.assignee_id=auth.uid() OR hub_private.project_role(r.project_id) IN ('leader','admin')))
        AND EXISTS (SELECT 1 FROM hub.leads l WHERE l.id=visit_stops.lead_id AND l.project_id=visit_stops.project_id AND NOT l.blocked)
      );
      GRANT SELECT,INSERT ON hub.visit_routes,hub.visit_stops TO hub_api;
      GRANT UPDATE(name,note,assignee_id,active,revision) ON hub.visit_routes TO hub_api;
      GRANT UPDATE(status,completed_at) ON hub.visit_stops TO hub_api;
    """)


def downgrade():
    raise RuntimeError("Bevar besøksplan og historikk. Bruk en fremoverrettet migrering.")
