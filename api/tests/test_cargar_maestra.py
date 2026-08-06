from pathlib import Path

import sqlalchemy as sa

from app.db.modelos import TablaMaestraTipo
from app.ingesta.cargar import cargar_maestra, sentencias_insert

ARCHIVO = Path(__file__).resolve().parents[2] / "TABLA_MAESTRA_TIPO.sql"

SQL_MINIMO = """\
DROP TABLE IF EXISTS tabla_maestra_tipo;

CREATE TABLE tabla_maestra_tipo (
    row_id SERIAL PRIMARY KEY,
    rut_paciente TEXT
);

INSERT INTO tabla_maestra_tipo (rut_paciente, fecha_ingreso_lista, especialidad_destino) VALUES
('ANON-0000001', '2026-01-26', 'Ginecologia X'),
('ANON-0000002', '2025-09-04', 'Neurologia Y');
"""


def test_se_ignoran_drop_y_create():
    """El esquema tiene un solo dueno, que es la migracion Alembic."""
    sentencias = sentencias_insert(SQL_MINIMO)
    assert len(sentencias) == 1
    assert sentencias[0].startswith("INSERT INTO")
    assert "CREATE TABLE" not in sentencias[0]
    assert "DROP TABLE" not in sentencias[0]


def test_el_archivo_real_trae_sus_tres_bloques_de_insert():
    """El `.sql` reparte las 500 filas en tres sentencias, no en una."""
    assert len(sentencias_insert(ARCHIVO.read_text(encoding="utf-8"))) == 3


async def test_cargar_puebla_las_filas_y_la_clave_natural(sesion, tmp_path):
    archivo = tmp_path / "mini.sql"
    archivo.write_text(SQL_MINIMO, encoding="utf-8")

    assert await cargar_maestra(sesion, archivo) == 2

    filas = list(
        await sesion.scalars(sa.select(TablaMaestraTipo).order_by(TablaMaestraTipo.row_id))
    )
    assert [f.rut_paciente for f in filas] == ["ANON-0000001", "ANON-0000002"]
    assert filas[0].clave_natural == "ANON-0000001|2026-01-26|Ginecologia X"


async def test_cargar_dos_veces_no_acumula(sesion, tmp_path):
    """Staging es un espejo del archivo, no un acumulado."""
    archivo = tmp_path / "mini.sql"
    archivo.write_text(SQL_MINIMO, encoding="utf-8")

    await cargar_maestra(sesion, archivo)
    await cargar_maestra(sesion, archivo)

    total = await sesion.scalar(sa.select(sa.func.count()).select_from(TablaMaestraTipo))
    assert total == 2
