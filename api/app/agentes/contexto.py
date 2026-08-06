"""Contexto de la corrida en curso.

Las herramientas del SDK son funciones sueltas registradas en un servidor MCP,
asi que no reciben la sesion de base de datos por parametro. Un ContextVar la
inyecta: es seguro con asyncio porque cada corrida tiene su propio contexto.
"""

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession


@dataclass
class ContextoCorrida:
    sesion: AsyncSession
    corrida_id: uuid.UUID


_contexto: ContextVar[ContextoCorrida | None] = ContextVar("contexto_corrida", default=None)


@contextmanager
def usar_contexto(ctx: ContextoCorrida) -> Iterator[ContextoCorrida]:
    token = _contexto.set(ctx)
    try:
        yield ctx
    finally:
        _contexto.reset(token)


def contexto_actual() -> ContextoCorrida:
    ctx = _contexto.get()
    if ctx is None:
        raise RuntimeError("No hay una corrida activa en este contexto.")
    return ctx
