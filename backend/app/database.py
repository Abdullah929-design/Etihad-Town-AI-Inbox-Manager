from collections.abc import AsyncGenerator
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

from app.config import get_settings

settings = get_settings()

# Disable prepared statement caches & SQLAlchemy pooling when using Supabase pgbouncer
is_pgbouncer = "pooler.supabase.com" in settings.database_url or ":6543" in settings.database_url
connect_args = (
    {"statement_cache_size": 0, "prepared_statement_cache_size": 0}
    if is_pgbouncer
    else {}
)

engine = create_async_engine(
    settings.database_url,
    echo=False,
    pool_pre_ping=True,
    connect_args=connect_args,
    **({"poolclass": NullPool} if is_pgbouncer else {}),
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
