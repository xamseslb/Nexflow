"""Structured decline reasons; existing calls remain valid without a reason."""

from alembic import op

revision = "0016"
down_revision = "0015"


def upgrade():
    op.execute("""
      ALTER TABLE hub.calls ADD COLUMN decline_reason varchar(30);
      ALTER TABLE hub.calls ADD CONSTRAINT calls_decline_reason_check CHECK (
        decline_reason IS NULL OR (outcome IS NOT DISTINCT FROM 'declined' AND
        decline_reason IN ('no_need','price','existing_supplier','timing','other'))
      );
    """)


def downgrade():
    raise RuntimeError("Bevar avslagsgrunnlaget. Bruk en fremoverrettet migrering.")
