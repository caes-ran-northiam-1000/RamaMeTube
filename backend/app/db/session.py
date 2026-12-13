from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.config import get_settings

_settings = get_settings()

engine = create_engine(
    _settings.database_url,
    pool_pre_ping=True,          # drop dead connections after a database restart
    pool_size=10,
    max_overflow=20,
)

# expire_on_commit=False: services serialise objects after commit, so attributes must stay loaded.
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)
