"""Engine, factoria de sesiones y dependencia de FastAPI."""

from collections.abc import AsyncGenerator
from functools import lru_cache

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.pool import Pool

from app.config import obtener_ajustes


def crear_engine(url: str, *, poolclass: type[Pool] | None = None) -> AsyncEngine:
    """Crea el engine async.

    `poolclass` es opcional: las pruebas lo fijan a `NullPool` porque su
    engine es de alcance de sesion y cada test corre en su propio event loop;
    sin eso, una conexion pooled tomada en el loop de un test se reciclaria en
    el loop de otro y asyncpg reventaria.
    """
    kwargs = {"pool_pre_ping": True}
    if poolclass is not None:
        kwargs["poolclass"] = poolclass
    return create_async_engine(url, **kwargs)


def crear_session_factory(url: str) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(crear_engine(url), expire_on_commit=False)


@lru_cache
def session_factory_de_la_app() -> async_sessionmaker[AsyncSession]:
    return crear_session_factory(obtener_ajustes().database_url)


async def obtener_sesion() -> AsyncGenerator[AsyncSession, None]:
    """Dependencia de FastAPI: una sesion por request."""
    async with session_factory_de_la_app()() as sesion:
        yield sesion
