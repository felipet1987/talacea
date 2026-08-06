"""Consultas reutilizadas por los routers y por las herramientas de los agentes."""

import uuid
from collections import defaultdict
from collections.abc import Iterable

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db.modelos import Episodio, Fuente, Hito, Incidencia, Paciente, Propuesta


async def listar_pacientes(sesion: AsyncSession) -> list[Paciente]:
    resultado = await sesion.scalars(sa.select(Paciente).order_by(Paciente.nombre))
    return list(resultado)


async def obtener_paciente(sesion: AsyncSession, paciente_id: uuid.UUID) -> Paciente | None:
    return await sesion.scalar(sa.select(Paciente).where(Paciente.id == paciente_id))


async def listar_episodios(
    sesion: AsyncSession, *, especialidad: str | None = None,
    paciente_id: uuid.UUID | None = None,
) -> list[Episodio]:
    consulta = sa.select(Episodio).options(selectinload(Episodio.paciente))
    if especialidad is not None:
        consulta = consulta.where(Episodio.especialidad == especialidad)
    if paciente_id is not None:
        consulta = consulta.where(Episodio.paciente_id == paciente_id)
    resultado = await sesion.scalars(consulta.order_by(Episodio.fecha_ingreso))
    return list(resultado)


async def listar_hitos(sesion: AsyncSession, episodio_id: uuid.UUID) -> list[Hito]:
    resultado = await sesion.scalars(
        sa.select(Hito).where(Hito.episodio_id == episodio_id).order_by(Hito.fecha)
    )
    return list(resultado)


async def listar_fuentes(sesion: AsyncSession) -> list[Fuente]:
    resultado = await sesion.scalars(sa.select(Fuente).order_by(Fuente.nombre))
    return list(resultado)


async def listar_incidencias(
    sesion: AsyncSession,
    *,
    estado: str | None = None,
    fuente_id: uuid.UUID | None = None,
) -> list[Incidencia]:
    consulta = sa.select(Incidencia)
    if estado is not None:
        consulta = consulta.where(Incidencia.estado == estado)
    if fuente_id is not None:
        consulta = consulta.where(Incidencia.fuente_id == fuente_id)
    resultado = await sesion.scalars(consulta)
    return list(resultado)


async def listar_propuestas(
    sesion: AsyncSession, *, estado: str | None = None,
    episodio_id: uuid.UUID | None = None,
) -> list[Propuesta]:
    consulta = sa.select(Propuesta)
    if estado is not None:
        consulta = consulta.where(Propuesta.estado == estado)
    if episodio_id is not None:
        consulta = consulta.where(Propuesta.episodio_id == episodio_id)
    # De la mas reciente a la mas antigua: es el orden del registro de
    # auditoria. Las pendientes, que no tienen fecha, van al final.
    resultado = await sesion.scalars(
        consulta.order_by(Propuesta.resuelta_en.desc().nullslast())
    )
    return list(resultado)


async def listar_propuestas_por_episodios(
    sesion: AsyncSession, episodio_ids: Iterable[uuid.UUID], *, estado: str | None = None
) -> dict[uuid.UUID, list[Propuesta]]:
    """Propuestas de varios episodios en una sola consulta.

    Devuelve un diccionario `episodio_id -> propuestas` para que el llamador
    no tenga que golpear la base una vez por episodio (evita el N+1 de
    `GET /cola`, que se consulta con la lista completa de episodios).
    """
    ids = list(episodio_ids)
    agrupadas: dict[uuid.UUID, list[Propuesta]] = defaultdict(list)
    if not ids:
        return agrupadas

    consulta = sa.select(Propuesta).where(Propuesta.episodio_id.in_(ids))
    if estado is not None:
        consulta = consulta.where(Propuesta.estado == estado)
    resultado = await sesion.scalars(consulta)
    for propuesta in resultado:
        agrupadas[propuesta.episodio_id].append(propuesta)
    return agrupadas


async def listar_hitos_por_episodios(
    sesion: AsyncSession, episodio_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, list[Hito]]:
    """Hitos de varios episodios en una sola consulta.

    Misma razon que `listar_propuestas_por_episodios`: la ficha de un paciente
    con N episodios haria N consultas.
    """
    ids = list(episodio_ids)
    agrupados: dict[uuid.UUID, list[Hito]] = defaultdict(list)
    if not ids:
        return agrupados

    resultado = await sesion.scalars(
        sa.select(Hito).where(Hito.episodio_id.in_(ids)).order_by(Hito.fecha)
    )
    for hito in resultado:
        agrupados[hito.episodio_id].append(hito)
    return agrupados
