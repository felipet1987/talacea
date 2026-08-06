from datetime import date

import sqlalchemy as sa

from app.db.modelos import Episodio, Fuente, Hito, Incidencia, Paciente, TablaMaestraTipo
from app.ingesta.ejecutar import ingestar, registrar_catalogo_fuentes


async def sembrar_staging(sesion, filas: list[dict]) -> None:
    for datos in filas:
        base = {
            "rut_paciente": "ANON-0000001",
            "nombre_paciente": "PACIENTE PRUEBA 0001",
            "prioridad": "Alta Prioridad Clínica",
            "ges": "N",
            "especialidad_destino": "Ginecologia X ESTABLECIMIENTO_SINTETICO_1",
            "estado_revision": "PENDIENTE",
            "fecha_ingreso_lista": date(2026, 1, 26),
            "fecha_ultima_actualizacion": date(2026, 7, 21),
            "establecimiento_origen": "ESTABLECIMIENTO_SINTETICO_1",
            "edad_rango": "70-79",
            "origen_dato": "SIGTE",
            "clave_natural": "ANON-0000001|2026-01-26|Ginecologia X ESTABLECIMIENTO_SINTETICO_1",
        } | datos
        sesion.add(TablaMaestraTipo(**base))
    await sesion.flush()


async def contar(sesion, modelo) -> int:
    return int(await sesion.scalar(sa.select(sa.func.count()).select_from(modelo)) or 0)


async def test_el_catalogo_registra_el_conducto_y_los_cuatro_respaldos(sesion):
    id_de = await registrar_catalogo_fuentes(sesion)

    fuentes = {f.slug: f for f in await sesion.scalars(sa.select(Fuente))}
    # El mapa que devuelve es lo que la ingesta usa para el `fuente_id` del hito.
    assert id_de == {slug: f.id for slug, f in fuentes.items()}
    assert set(fuentes) == {
        "TABLA_MAESTRA",
        "SIGTE",
        "AMBULATORIO",
        "EGRESO_HOSPITALARIO",
        "UEH",
    }
    # Las de respaldo nacen en ambar y sin lectura: nadie ha leido de ellas.
    assert fuentes["SIGTE"].salud == "ambar"
    assert fuentes["SIGTE"].ultima_lectura is None
    assert "TABLA_MAESTRA" in fuentes["SIGTE"].detalle


async def test_registrar_el_catalogo_dos_veces_no_duplica(sesion):
    await registrar_catalogo_fuentes(sesion)
    await registrar_catalogo_fuentes(sesion)
    assert await contar(sesion, Fuente) == 5


async def test_la_ingesta_normaliza_las_filas_validas(sesion):
    await sembrar_staging(sesion, [{}])
    resumen = await ingestar(sesion)

    assert resumen.filas == 1
    assert resumen.normalizadas == 1
    assert resumen.invalidas == 0
    assert await contar(sesion, Paciente) == 1
    assert await contar(sesion, Episodio) == 1
    assert await contar(sesion, Hito) == 1


async def test_el_hito_se_atribuye_al_sistema_de_origen_no_al_conducto(sesion):
    """Un hito lo respalda el sistema que lo reporto, no el archivo por el que viajo."""
    await sembrar_staging(sesion, [{"origen_dato": "UEH"}])
    await ingestar(sesion)

    hito = await sesion.scalar(sa.select(Hito))
    ueh = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == "UEH"))
    conducto = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == "TABLA_MAESTRA"))
    assert hito.fuente_id == ueh.id
    assert hito.fuente_id != conducto.id


async def test_un_origen_fuera_del_catalogo_levanta_incidencia_sin_inventar_fuente(sesion):
    await sembrar_staging(sesion, [{"origen_dato": "SISTEMA_DESCONOCIDO"}])
    resumen = await ingestar(sesion)

    # El episodio entra igual; lo que queda sin respaldo es el hito.
    assert resumen.episodios == 1
    assert await contar(sesion, Hito) == 0
    assert await contar(sesion, Fuente) == 5

    incidencia = await sesion.scalar(sa.select(Incidencia))
    assert "SISTEMA_DESCONOCIDO" in incidencia.motivo


async def test_una_fila_invalida_genera_incidencia_y_no_detiene_el_proceso(sesion):
    await sembrar_staging(
        sesion,
        [
            {"rut_paciente": "", "clave_natural": "K-MALA"},
            {"rut_paciente": "ANON-0000002", "clave_natural": "K-BUENA"},
        ],
    )
    resumen = await ingestar(sesion)

    assert resumen.filas == 2
    assert resumen.normalizadas == 1
    assert resumen.invalidas == 1
    assert await contar(sesion, Paciente) == 1

    conducto = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == "TABLA_MAESTRA"))
    incidencia = await sesion.scalar(sa.select(Incidencia))
    assert incidencia.fuente_id == conducto.id
    assert incidencia.estado == "abierta"
    assert "K-MALA" in incidencia.motivo


async def test_la_ingesta_es_idempotente(sesion):
    await sembrar_staging(sesion, [{}])

    await ingestar(sesion)
    await ingestar(sesion)

    assert await contar(sesion, Paciente) == 1
    assert await contar(sesion, Episodio) == 1
    assert await contar(sesion, Hito) == 1
    assert await contar(sesion, Incidencia) == 0


async def test_el_episodio_sigue_enlazado_tras_recargar_staging(sesion):
    """El enlace es la clave natural, no el row_id: el SERIAL se reasigna."""
    await sembrar_staging(sesion, [{}])
    await ingestar(sesion)

    episodio = await sesion.scalar(sa.select(Episodio))
    clave = episodio.clave_maestra
    id_original = episodio.id

    # Se simula la recarga: se borran las filas y se vuelven a insertar, con lo
    # que los row_id quedan distintos de los de la primera corrida.
    await sesion.execute(sa.delete(TablaMaestraTipo))
    await sembrar_staging(sesion, [{}])
    await ingestar(sesion)

    assert await contar(sesion, Episodio) == 1
    reencontrado = await sesion.scalar(sa.select(Episodio))
    assert reencontrado.id == id_original
    assert reencontrado.clave_maestra == clave


async def test_la_fuente_conducto_queda_verde_con_su_ultima_lectura(sesion):
    await sembrar_staging(sesion, [{}])
    await ingestar(sesion)

    conducto = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == "TABLA_MAESTRA"))
    assert conducto.salud == "verde"
    assert conducto.registros_leidos == 1
    assert conducto.ultima_lectura is not None
