import json
from datetime import date

from app.db.modelos import TablaMaestraTipo
from app.fuentes.maestra import FuenteTablaMaestra
from app.ingesta.maestra import FilaMaestra


async def sembrar(sesion, cantidad: int = 2) -> None:
    for i in range(1, cantidad + 1):
        sesion.add(
            TablaMaestraTipo(
                rut_paciente=f"ANON-000000{i}",
                nombre_paciente=f"PACIENTE PRUEBA {i}",
                fecha_ingreso_lista=date(2026, 1, 26),
                especialidad_destino="Ginecologia X",
                origen_dato="SIGTE",
                clave_natural=f"ANON-000000{i}|2026-01-26|Ginecologia X",
            )
        )
    await sesion.flush()


async def test_leer_filas_devuelve_dataclasses_del_normalizador(sesion):
    await sembrar(sesion)
    fuente = FuenteTablaMaestra(sesion)

    filas = [f async for f in fuente.leer_filas()]
    assert len(filas) == 2
    assert all(isinstance(f, FilaMaestra) for f in filas)
    assert filas[0].rut_paciente == "ANON-0000001"
    assert filas[0].clave_natural.startswith("ANON-0000001|")


async def test_leer_cumple_el_protocolo_con_registros_crudos(sesion):
    """Los agentes consumen el `Protocol` y no se enteran del cambio de fuente."""
    await sembrar(sesion)
    fuente = FuenteTablaMaestra(sesion)

    registros = [r async for r in fuente.leer()]
    assert len(registros) == 2
    assert registros[0].fuente == "TABLA_MAESTRA"
    assert json.loads(registros[0].contenido)["rut_paciente"] == "ANON-0000001"


async def test_salud_es_ambar_antes_de_la_primera_lectura(sesion):
    salud = FuenteTablaMaestra(sesion).salud()
    assert salud.salud == "ambar"
    assert salud.registros_leidos == 0


async def test_salud_es_verde_tras_leer_filas(sesion):
    await sembrar(sesion)
    fuente = FuenteTablaMaestra(sesion)
    _ = [f async for f in fuente.leer_filas()]

    salud = fuente.salud()
    assert salud.salud == "verde"
    assert salud.registros_leidos == 2


async def test_salud_es_roja_si_staging_esta_vacia(sesion):
    """Staging vacia despues de leer significa que la carga no ocurrio."""
    fuente = FuenteTablaMaestra(sesion)
    _ = [f async for f in fuente.leer_filas()]
    assert fuente.salud().salud == "rojo"
