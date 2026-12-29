from enum import Enum
from typing import Type

from sqlalchemy import create_engine
from sqlalchemy.dialects.postgresql import ENUM as PG_ENUM
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from core.config import settings

if settings.is_production:
    from google.cloud.sql.connector import Connector, IPTypes
    import pg8000

    connector = Connector()

    def getconn():
        conn: pg8000.dbapi.Connection = connector.connect(
            settings.INSTANCE_CONNECTION_NAME,
            "pg8000",
            user=settings.DB_USER,
            password=settings.DB_PASS,
            db=settings.DB_NAME,
            ip_type=IPTypes.PUBLIC,
        )
        return conn

    engine = create_engine(
        "postgresql+pg8000://",
        creator=getconn,
    )
else:
    engine = create_engine(settings.DATABASE_URL)

SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
)


class Base(DeclarativeBase):
    pass


def pg_enum(enum_cls: Type[Enum], name: str) -> PG_ENUM:
    """Bind an ORM column to an existing PostgreSQL ENUM type from schema.sql."""
    return PG_ENUM(
        enum_cls,
        name=name,
        create_type=False,
        values_callable=lambda obj: [e.value for e in obj],
    )


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
