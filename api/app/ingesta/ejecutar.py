"""Ingesta completa: staging -> normalizacion -> modelo del dominio."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.modelos import Fuente, Incidencia
from app.db.repos_ingesta import upsert_episodio, upsert_hito, upsert_paciente
from app.fuentes.maestra import SLUG as SLUG_CONDUCTO
from app.fuentes.maestra import FuenteTablaMaestra
from app.ingesta.maestra import FilaInvalida, normalizar

_DETALLE_RESPALDO = (
    "Los datos llegan a traves de TABLA_MAESTRA; esta fuente no se lee directo."
)

#: El catalogo distingue dos papeles. `TABLA_MAESTRA` es el conducto: la que el
#: adaptador lee, la que reporta salud y ultima lectura, y a la que se atribuyen
#: las incidencias de ingesta. Las otras cuatro son el respaldo: los valores de
#: `origen_dato`, a las que se atribuye cada hito, porque un hito lo respalda el
#: sistema que lo reporto y no el archivo por el que viajo.
CATALOGO_FUENTES: list[tuple[str, str, str, str]] = [
    (
        "TABLA_MAESTRA",
        "Tabla maestra",
        "Tabla maestra de listas de espera",
        "Archivo cargado a la zona de staging y normalizado por la ingesta.",
    ),
    ("SIGTE", "SIGTE", "SIGTE / RNLE", _DETALLE_RESPALDO),
    ("AMBULATORIO", "Ambulatorio", "Registro ambulatorio", _DETALLE_RESPALDO),
    (
        "EGRESO_HOSPITALARIO",
        "Egreso hospitalario",
        "Egreso hospitalario",
        _DETALLE_RESPALDO,
    ),
    ("UEH", "UEH", "Unidad de emergencia hospitalaria", _DETALLE_RESPALDO),
]


@dataclass(frozen=True)
class ResumenIngesta:
    filas: int
    normalizadas: int
    invalidas: int
    pacientes: int
    episodios: int
    hitos: int


async def registrar_catalogo_fuentes(sesion: AsyncSession) -> dict[str, uuid.UUID]:
    """Deja el catalogo de fuentes en su estado inicial, sin duplicar.

    Devuelve el mapa `slug -> id`, que la ingesta usa para escribir el
    `fuente_id` de cada hito sin volver a consultar la base por fila.
    """
    existentes = {
        f.slug: f for f in await sesion.scalars(sa.select(Fuente))
    }

    for slug, nombre, etiqueta, detalle in CATALOGO_FUENTES:
        fuente = existentes.get(slug)
        if fuente is None:
            # Las de respaldo nacen en ambar y sin lectura, que es la verdad:
            # nadie ha leido de ellas todavia.
            sesion.add(
                Fuente(
                    slug=slug,
                    nombre=nombre,
                    etiqueta=etiqueta,
                    detalle=detalle,
                    salud="ambar",
                    ultima_lectura=None,
                    registros_leidos=0,
                )
            )
        else:
            fuente.nombre = nombre
            fuente.etiqueta = etiqueta
            fuente.detalle = detalle

    # El flush asigna el id de las recien creadas antes de armar el mapa.
    await sesion.flush()

    return {
        f.slug: f.id for f in await sesion.scalars(sa.select(Fuente))
    }


async def ingestar(sesion: AsyncSession) -> ResumenIngesta:
    """Normaliza lo que hay en staging y lo persiste.

    Una fila invalida no aborta el proceso: genera una incidencia atribuida al
    conducto y la ingesta sigue. Una carga que se cae entera por una fila mala
    esconde las otras 499.
    """
    id_de = await registrar_catalogo_fuentes(sesion)

    fuente = FuenteTablaMaestra(sesion)
    filas = normalizadas = invalidas = pacientes = episodios = hitos = 0

    async for fila in fuente.leer_filas():
        filas += 1
        resultado = normalizar(fila)

        if isinstance(resultado, FilaInvalida):
            invalidas += 1
            sesion.add(
                Incidencia(
                    fuente_id=id_de[SLUG_CONDUCTO],
                    motivo=f"Fila {resultado.clave_natural}: {resultado.motivo}",
                    estado="abierta",
                )
            )
            continue

        normalizadas += 1
        paciente = await upsert_paciente(sesion, resultado.paciente)
        pacientes += 1
        episodio = await upsert_episodio(sesion, resultado.episodio, paciente.id)
        episodios += 1
        for hito in resultado.hitos:
            fuente_id = id_de.get(hito.fuente)
            if fuente_id is None:
                # `origen_dato` trajo un sistema que no esta en el catalogo: se
                # levanta incidencia en vez de inventar una fuente al vuelo.
                sesion.add(
                    Incidencia(
                        fuente_id=id_de[SLUG_CONDUCTO],
                        motivo=(
                            f"Fila {fila.clave_natural}: origen_dato desconocido "
                            f"'{hito.fuente}'; el hito {hito.tipo} queda sin respaldo."
                        ),
                        estado="abierta",
                    )
                )
                continue
            await upsert_hito(sesion, hito, episodio.id, fuente_id)
            hitos += 1

    salud = fuente.salud()
    conducto = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == SLUG_CONDUCTO))
    if conducto is not None:
        conducto.salud = salud.salud
        conducto.registros_leidos = salud.registros_leidos
        conducto.ultima_lectura = datetime.now(UTC)

    await sesion.flush()

    return ResumenIngesta(
        filas=filas,
        normalizadas=normalizadas,
        invalidas=invalidas,
        pacientes=pacientes,
        episodios=episodios,
        hitos=hitos,
    )
