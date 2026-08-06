"""Carga del archivo de la tabla maestra a la zona de staging.

Del `.sql` se ejecutan solo las sentencias INSERT: su DROP y su CREATE se
ignoran, para que el esquema tenga un solo dueno, que es la migracion Alembic.
"""

from pathlib import Path

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.modelos import TablaMaestraTipo

_TABLA = "tabla_maestra_tipo"
_STAGING_TEMPORAL = "carga_maestra"

#: Columnas del archivo, en el orden en que las declara el modelo. `row_id` y
#: `clave_natural` quedan fuera: el primero lo asigna el SERIAL y la segunda la
#: calcula esta carga.
_COLUMNAS = [
    c.name
    for c in TablaMaestraTipo.__table__.columns
    if c.name not in {"row_id", "clave_natural"}
]

# La clave natural se arma aqui, en el cargador, y no como columna generada:
# convertir una fecha a texto depende de `DateStyle` y Postgres rechaza
# expresiones no inmutables en columnas generadas. `to_char` explicito hace el
# resultado independiente de la configuracion de la sesion.
#
# Usa `especialidad_destino` cruda y no la recortada: la clave no puede depender
# de un mapeo que este mismo diseno anticipa que va a cambiar.
_CLAVE_NATURAL = (
    "rut_paciente || '|' || to_char(fecha_ingreso_lista, 'YYYY-MM-DD')"
    " || '|' || especialidad_destino"
)


def sentencias_insert(sql: str) -> list[str]:
    """Sentencias INSERT del archivo, sin su DROP ni su CREATE."""
    sentencias = []
    for bruta in sql.split(";"):
        limpia = bruta.strip()
        if limpia.upper().startswith("INSERT INTO"):
            sentencias.append(limpia)
    return sentencias


async def cargar_maestra(sesion: AsyncSession, ruta: Path) -> int:
    """Trunca staging y recarga el archivo. Devuelve las filas cargadas.

    Las sentencias del archivo no traen `clave_natural`, que es `NOT NULL`, asi
    que no se pueden insertar directo y poblar despues. Aterrizan en una tabla
    temporal sin restricciones y de ahi pasan a staging con la clave ya
    calculada, en una sola sentencia. Alternativa descartada: relajar la columna
    a nulable, que dejaria la puerta abierta a filas de staging sin hilo al
    dato crudo.

    Trunca y recarga en la misma transaccion: staging es un espejo del archivo,
    no un acumulado.
    """
    sql = Path(ruta).read_text(encoding="utf-8")
    columnas = ", ".join(_COLUMNAS)

    await sesion.execute(sa.delete(TablaMaestraTipo))

    conexion = await sesion.connection()
    # `CREATE TABLE AS ... WHERE false` copia la forma sin las restricciones,
    # que es justo lo que hace falta para recibir el archivo tal cual.
    await conexion.exec_driver_sql(f"DROP TABLE IF EXISTS {_STAGING_TEMPORAL}")
    await conexion.exec_driver_sql(
        f"CREATE TEMP TABLE {_STAGING_TEMPORAL} AS SELECT {columnas} FROM {_TABLA} WHERE false"
    )

    for sentencia in sentencias_insert(sql):
        # `exec_driver_sql` y no `text()`: el contenido del archivo trae dos
        # puntos dentro de los valores, que `text()` interpretaria como
        # parametros de enlace.
        await conexion.exec_driver_sql(
            sentencia.replace(f"INSERT INTO {_TABLA}", f"INSERT INTO {_STAGING_TEMPORAL}", 1)
        )

    await conexion.exec_driver_sql(
        f"INSERT INTO {_TABLA} ({columnas}, clave_natural)"
        f" SELECT {columnas}, {_CLAVE_NATURAL} FROM {_STAGING_TEMPORAL}"
    )
    await conexion.exec_driver_sql(f"DROP TABLE {_STAGING_TEMPORAL}")

    total = await sesion.scalar(sa.select(sa.func.count()).select_from(TablaMaestraTipo))
    return int(total or 0)
