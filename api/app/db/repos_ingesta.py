"""Escritura idempotente de las entidades que produce la normalizacion.

Upsert por clave natural: correr la ingesta dos veces no duplica nada, que es
lo que permite re-normalizar cuando el mapeo cambie.
"""

import uuid

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.modelos import Episodio, Hito, Paciente
from app.ingesta.maestra import EpisodioNormalizado, HitoNormalizado, PacienteNormalizado


async def upsert_paciente(sesion: AsyncSession, datos: PacienteNormalizado) -> Paciente:
    """Crea o actualiza un paciente identificado por su rut."""
    paciente = await sesion.scalar(sa.select(Paciente).where(Paciente.rut == datos.rut))

    if paciente is None:
        paciente = Paciente(rut=datos.rut)
        sesion.add(paciente)

    paciente.nombre = datos.nombre
    paciente.edad_rango = datos.edad_rango
    paciente.prevision = datos.prevision
    paciente.telefono = datos.telefono
    paciente.comuna = datos.comuna
    paciente.region = datos.region
    paciente.sexo = datos.sexo

    await sesion.flush()
    return paciente


async def upsert_episodio(
    sesion: AsyncSession, datos: EpisodioNormalizado, paciente_id: uuid.UUID
) -> Episodio:
    """Crea o actualiza un episodio identificado por su clave maestra.

    La clave es la del staging y no incluye la especialidad recortada: si
    dependiera de un campo derivado, cambiar el recorte del sufijo haria que el
    upsert dejara de reconocer los episodios existentes y los duplicara.
    """
    episodio = await sesion.scalar(
        sa.select(Episodio).where(Episodio.clave_maestra == datos.clave_maestra)
    )

    if episodio is None:
        episodio = Episodio(clave_maestra=datos.clave_maestra)
        sesion.add(episodio)

    episodio.paciente_id = paciente_id
    episodio.especialidad = datos.especialidad
    episodio.establecimiento = datos.establecimiento
    episodio.fecha_ingreso = datos.fecha_ingreso
    episodio.fecha_ultimo_movimiento = datos.fecha_ultimo_movimiento
    episodio.es_ges = datos.es_ges
    episodio.plazo_ges_dias = datos.plazo_ges_dias
    episodio.estado_ruta = datos.estado_ruta
    episodio.codigo_diagnostico = datos.codigo_diagnostico
    episodio.diagnostico = datos.diagnostico
    episodio.sospecha_diag = datos.sospecha_diag
    episodio.motivo_resumen = datos.motivo_resumen
    episodio.prioridad = datos.prioridad
    episodio.estado_revision = datos.estado_revision
    episodio.origen_dato = datos.origen_dato
    episodio.usuario_creacion = datos.usuario_creacion
    episodio.fecha_creacion_registro = datos.fecha_creacion_registro
    episodio.usuario_ultima_modificacion = datos.usuario_ultima_modificacion

    await sesion.flush()
    return episodio


async def upsert_hito(
    sesion: AsyncSession,
    datos: HitoNormalizado,
    episodio_id: uuid.UUID,
    fuente_id: uuid.UUID,
) -> Hito:
    """Crea o actualiza un hito identificado por episodio, tipo y fuente.

    Dos fuentes que reportan el mismo tipo son dos hitos, no uno: esa es la
    forma que permite derivar la inconsistencia comparando sus fechas.

    La fuente entra como id y no como slug: `datos.fuente` trae el slug que
    produjo el normalizador, y la traduccion la hace la ingesta, que es quien
    tiene el mapa del catalogo.
    """
    hito = await sesion.scalar(
        sa.select(Hito).where(
            Hito.episodio_id == episodio_id,
            Hito.tipo == datos.tipo,
            Hito.fuente_id == fuente_id,
        )
    )

    if hito is None:
        hito = Hito(episodio_id=episodio_id, tipo=datos.tipo, fuente_id=fuente_id)
        sesion.add(hito)

    hito.fecha = datos.fecha
    hito.observacion = datos.observacion

    await sesion.flush()
    return hito
