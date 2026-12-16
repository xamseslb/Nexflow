"""Manager-owned website packages; historical service prices remain unchanged."""

from alembic import op

revision = "0021"
down_revision = "0020"


def upgrade():
    op.execute("""
      ALTER TABLE hub.products
        ADD COLUMN is_package boolean NOT NULL DEFAULT false,
        ADD COLUMN maintenance_price_ore bigint NOT NULL DEFAULT 0,
        ADD COLUMN payment_terms jsonb NOT NULL DEFAULT '[1,6,12,24]',
        ADD CONSTRAINT package_maintenance_price CHECK(maintenance_price_ore BETWEEN 0 AND 1000000000),
        ADD CONSTRAINT package_billing CHECK((is_package AND billing_interval='one_time') OR (NOT is_package AND maintenance_price_ore=0)),
        ADD CONSTRAINT package_terms CHECK(jsonb_typeof(payment_terms)='array' AND payment_terms @> '[1]' AND payment_terms <@ '[1,6,12,24]');
      -- Existing catalog RLS still limits changes to project leaders and admins.
      GRANT UPDATE(is_package, maintenance_price_ore, payment_terms) ON hub.products TO hub_api;
    """)


def downgrade():
    raise RuntimeError("Bevar pakkepriser; bruk en fremoverrettet migrering.")
