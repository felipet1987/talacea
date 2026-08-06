"""Fixtures compartidas.

Cada test corre dentro de una transaccion que se revierte al terminar, de modo
que las pruebas no se contaminan entre si y no hace falta limpiar tablas.
"""

import httpx
import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.pool import NullPool

from app.config import obtener_ajustes
from app.db.base import Base
from app.db.sesion import crear_engine, obtener_sesion
from app.main import crear_app


# `NullPool`: el engine es de alcance de sesion pero cada test (funcion) corre
# en su propio event loop. Sin `NullPool`, una conexion asyncpg pooled tomada
# en el loop de un test se reciclaria en el loop de otro y revienta con
# "attached to a different loop". Con `NullPool` no se reutiliza ninguna
# conexion entre checkouts, asi que ningun test puede filtrar estado de loop
# a otro.
@pytest.fixture(scope="session")
def engine_pruebas():
    return crear_engine(obtener_ajustes().test_database_url, poolclass=NullPool)


# `loop_scope="session"` es obligatorio: sin el, pytest-asyncio crea un event
# loop por test y el engine queda atado a un loop ya cerrado.
@pytest_asyncio.fixture(scope="session", loop_scope="session", autouse=True)
async def esquema(engine_pruebas):
    async with engine_pruebas.begin() as conexion:
        await conexion.run_sync(Base.metadata.drop_all)
        await conexion.run_sync(Base.metadata.create_all)
    yield
    await engine_pruebas.dispose()


@pytest.fixture
async def sesion(engine_pruebas) -> AsyncSession:
    conexion = await engine_pruebas.connect()
    transaccion = await conexion.begin()
    factory = async_sessionmaker(bind=conexion, expire_on_commit=False)
    async with factory() as sesion:
        yield sesion
    await transaccion.rollback()
    await conexion.close()


@pytest.fixture
async def cliente(sesion) -> httpx.AsyncClient:
    app = crear_app()
    app.dependency_overrides[obtener_sesion] = lambda: sesion
    transporte = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transporte, base_url="http://test") as cliente:
        yield cliente
