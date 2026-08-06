"""La tabla de staging refleja el .sql sin corregir nada."""

from datetime import date

import pytest
from sqlalchemy.exc import IntegrityError

from app.db.modelos import TablaMaestraTipo


async def test_acepta_una_fila_con_los_campos_laxos(sesion):
    fila = TablaMaestraTipo(
        rut_paciente="ANON-0000001",
        nombre_paciente="PACIENTE PRUEBA 0001",
        fecha_ingreso_lista=date(2026, 1, 26),
        especialidad_destino="Ginecología ONCOLÓGICA ESTABLECIMIENTO_SINTETICO_1",
        prevision=None,
        clave_natural="ANON-0000001|2026-01-26|Ginecología ONCOLÓGICA ESTABLECIMIENTO_SINTETICO_1",
    )
    sesion.add(fila)
    await sesion.flush()

    assert fila.row_id is not None
    assert fila.prevision is None


async def test_la_clave_natural_es_unica(sesion):
    for _ in range(2):
        sesion.add(
            TablaMaestraTipo(
                rut_paciente="ANON-0000002",
                fecha_ingreso_lista=date(2025, 9, 4),
                especialidad_destino="Neurología General",
                clave_natural="ANON-0000002|2025-09-04|Neurología General",
            )
        )
    with pytest.raises(IntegrityError):
        await sesion.flush()
