from datetime import date

import sqlalchemy as sa

from app.db.modelos import Episodio, Fuente, Hito, Paciente
from app.db.repos_ingesta import upsert_episodio, upsert_hito, upsert_paciente
from app.ingesta.maestra import EpisodioNormalizado, HitoNormalizado, PacienteNormalizado


def paciente_normalizado(**kwargs) -> PacienteNormalizado:
    datos = {
        "rut": "ANON-0000001",
        "nombre": "PACIENTE PRUEBA 0001",
        "edad_rango": "70-79",
        "prevision": None,
        "telefono": "+56 9 00000001",
        "comuna": "COMUNA_PACIENTE_05",
        "region": "REGION_SINTETICA_1",
        "sexo": "2",
    } | kwargs
    return PacienteNormalizado(**datos)


def episodio_normalizado(**kwargs) -> EpisodioNormalizado:
    datos = {
        "clave_maestra": "ANON-0000001|2026-01-26|Ginecologia",
        "especialidad": "Ginecologia ONCOLOGICA",
        "establecimiento": "ESTABLECIMIENTO_SINTETICO_1",
        "fecha_ingreso": date(2026, 1, 26),
        "fecha_ultimo_movimiento": date(2026, 7, 21),
        "es_ges": False,
        "plazo_ges_dias": None,
        "estado_ruta": "derivacion",
        "codigo_diagnostico": "C54.1",
        "diagnostico": "Tumor maligno del endometrio",
        "sospecha_diag": None,
        "motivo_resumen": None,
        "prioridad": "Alta Prioridad Clínica",
        "estado_revision": "PENDIENTE",
        "origen_dato": "EGRESO_HOSPITALARIO",
        "usuario_creacion": "AGENTE_INGESTA_02",
        "fecha_creacion_registro": date(2026, 1, 26),
        "usuario_ultima_modificacion": "AGENTE_INGESTA_01",
    } | kwargs
    return EpisodioNormalizado(**datos)


async def contar(sesion, modelo) -> int:
    return int(await sesion.scalar(sa.select(sa.func.count()).select_from(modelo)) or 0)


async def test_upsert_paciente_no_duplica_por_rut(sesion):
    await upsert_paciente(sesion, paciente_normalizado())
    await upsert_paciente(sesion, paciente_normalizado())
    assert await contar(sesion, Paciente) == 1


async def test_upsert_paciente_actualiza_los_datos_cambiados(sesion):
    await upsert_paciente(sesion, paciente_normalizado(comuna="COMUNA_PACIENTE_05"))
    paciente = await upsert_paciente(sesion, paciente_normalizado(comuna="COMUNA_PACIENTE_09"))
    assert paciente.comuna == "COMUNA_PACIENTE_09"


async def test_upsert_episodio_no_duplica_por_clave_maestra(sesion):
    paciente = await upsert_paciente(sesion, paciente_normalizado())
    await upsert_episodio(sesion, episodio_normalizado(), paciente.id)
    await upsert_episodio(sesion, episodio_normalizado(), paciente.id)
    assert await contar(sesion, Episodio) == 1


async def test_upsert_episodio_actualiza_el_movimiento(sesion):
    paciente = await upsert_paciente(sesion, paciente_normalizado())
    await upsert_episodio(sesion, episodio_normalizado(), paciente.id)
    episodio = await upsert_episodio(
        sesion,
        episodio_normalizado(fecha_ultimo_movimiento=date(2026, 8, 1), estado_ruta="priorizacion"),
        paciente.id,
    )
    assert episodio.fecha_ultimo_movimiento == date(2026, 8, 1)
    assert episodio.estado_ruta == "priorizacion"


async def crear_fuente(sesion, slug: str) -> Fuente:
    fuente = Fuente(slug=slug, nombre=slug, etiqueta=slug, detalle="")
    sesion.add(fuente)
    await sesion.flush()
    return fuente


async def test_upsert_hito_no_duplica_por_tipo_y_fuente(sesion):
    paciente = await upsert_paciente(sesion, paciente_normalizado())
    episodio = await upsert_episodio(sesion, episodio_normalizado(), paciente.id)
    sigte = await crear_fuente(sesion, "SIGTE")
    hito = HitoNormalizado(tipo="derivacion", fecha=date(2026, 1, 26), fuente="SIGTE")

    await upsert_hito(sesion, hito, episodio.id, sigte.id)
    await upsert_hito(sesion, hito, episodio.id, sigte.id)
    assert await contar(sesion, Hito) == 1


async def test_dos_fuentes_del_mismo_tipo_son_dos_hitos(sesion):
    """Es lo que permite derivar la inconsistencia comparando fechas."""
    paciente = await upsert_paciente(sesion, paciente_normalizado())
    episodio = await upsert_episodio(sesion, episodio_normalizado(), paciente.id)
    sigte = await crear_fuente(sesion, "SIGTE")
    ueh = await crear_fuente(sesion, "UEH")

    await upsert_hito(
        sesion, HitoNormalizado("derivacion", date(2026, 1, 26), "SIGTE"), episodio.id, sigte.id
    )
    await upsert_hito(
        sesion, HitoNormalizado("derivacion", date(2026, 1, 27), "UEH"), episodio.id, ueh.id
    )
    assert await contar(sesion, Hito) == 2
