"""Verificacion de la ingesta contra el archivo real completo.

Las cifras estan medidas sobre `TABLA_MAESTRA_TIPO.sql` y son las que el diseno
declara. Si alguna cambia, cambio el dato o cambio una regla: hay que mirar cual.
"""

from collections import Counter
from datetime import date
from pathlib import Path

import sqlalchemy as sa

from app.db.modelos import Episodio, Fuente, Hito, Incidencia, Paciente
from app.dominio.riesgo import clasificar_riesgo
from app.ingesta.cargar import cargar_maestra
from app.ingesta.ejecutar import ingestar

ARCHIVO = Path(__file__).resolve().parents[2] / "TABLA_MAESTRA_TIPO.sql"
#: Fecha de generacion del archivo. La distribucion de riesgo se mide contra ella.
HOY = date(2026, 8, 5)


async def test_el_archivo_completo_se_carga_y_normaliza(sesion):
    assert await cargar_maestra(sesion, ARCHIVO) == 500

    resumen = await ingestar(sesion)
    assert resumen.filas == 500
    assert resumen.invalidas == 0
    assert resumen.normalizadas == 500

    # 500 filas con rut distinto: un paciente por fila.
    assert int(await sesion.scalar(sa.select(sa.func.count()).select_from(Paciente))) == 500
    assert int(await sesion.scalar(sa.select(sa.func.count()).select_from(Episodio))) == 500
    assert int(await sesion.scalar(sa.select(sa.func.count()).select_from(Incidencia))) == 0


async def test_la_distribucion_de_riesgo_es_la_declarada(sesion):
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    episodios = list(await sesion.scalars(sa.select(Episodio)))
    conteo = Counter(clasificar_riesgo(e, HOY) for e in episodios)

    assert conteo["rojo"] == 376
    assert conteo["ambar"] == 17
    assert conteo["verde"] == 107


async def test_ningun_episodio_de_mas_de_180_dias_queda_verde(sesion):
    """Es el hueco que motivo el umbral por dias de espera."""
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    episodios = list(await sesion.scalars(sa.select(Episodio)))
    escapados = [
        e
        for e in episodios
        if clasificar_riesgo(e, HOY) == "verde" and (HOY - e.fecha_ingreso).days > 180
    ]
    assert escapados == []


async def test_solo_hay_hitos_de_derivacion_y_priorizacion(sesion):
    """La maestra no reporta agendamiento, atencion ni egreso."""
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    tipos = Counter(h.tipo for h in await sesion.scalars(sa.select(Hito)))
    assert set(tipos) == {"derivacion", "priorizacion"}
    assert tipos["derivacion"] == 500
    # 467 de las 500 filas estan en PENDIENTE y no producen priorizacion.
    assert tipos["priorizacion"] == 33


async def test_los_hitos_se_reparten_entre_los_cuatro_sistemas_de_respaldo(sesion):
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    # Se resuelve el id a slug para leer el reparto: la columna guarda el id.
    slug_de = {f.id: f.slug for f in await sesion.scalars(sa.select(Fuente))}
    fuentes = Counter(slug_de[h.fuente_id] for h in await sesion.scalars(sa.select(Hito)))

    assert set(fuentes) == {"SIGTE", "AMBULATORIO", "EGRESO_HOSPITALARIO", "UEH"}
    # Ningun hito se atribuye al conducto.
    assert "TABLA_MAESTRA" not in fuentes


async def test_las_previsiones_nulas_llegan_nulas(sesion):
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    sin_prevision = int(
        await sesion.scalar(
            sa.select(sa.func.count()).select_from(Paciente).where(Paciente.prevision.is_(None))
        )
    )
    assert sin_prevision == 98


async def test_ningun_episodio_es_ges(sesion):
    """`ges` viene en 'N' en las 500 filas; `plazo_ges_dias` no tiene origen."""
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    episodios = list(await sesion.scalars(sa.select(Episodio)))
    assert all(e.es_ges is False for e in episodios)
    assert all(e.plazo_ges_dias is None for e in episodios)


async def test_correr_todo_dos_veces_no_duplica(sesion):
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    assert int(await sesion.scalar(sa.select(sa.func.count()).select_from(Episodio))) == 500
    assert int(await sesion.scalar(sa.select(sa.func.count()).select_from(Paciente))) == 500
