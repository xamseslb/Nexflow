from alembic import context
from sqlalchemy import create_engine, pool
from app.config import settings
from app.models import Base
from app import commerce_models  # noqa: F401 — register order tables for autogeneration
from app import visit_models  # noqa: F401 — register visit plans for autogeneration
from app import specialist_models  # noqa: F401 — register service handoffs

url = settings().migration_database_url
if not url:
    raise RuntimeError("MIGRATION_DATABASE_URL is required; do not migrate with the API account")

if context.is_offline_mode():
    context.configure(
        url=url,
        target_metadata=Base.metadata,
        literal_binds=True,
        include_schemas=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()
else:
    with create_engine(url, poolclass=pool.NullPool).connect() as connection:
        context.configure(
            connection=connection, target_metadata=Base.metadata, include_schemas=True
        )
        with context.begin_transaction():
            context.run_migrations()
