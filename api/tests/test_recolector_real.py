"""Prueba de extremo a extremo con el modelo real.

Excluida por defecto (`addopts = -m 'not llm'`). Para correrla:
    uv run pytest -m llm -v
Requiere ANTHROPIC_API_KEY y la carpeta datos_muestra.
"""

import uuid

import pytest
import sqlalchemy as sa

from app.corridas.servicio import ejecutar_corrida
from app.db.modelos import Corrida, Episodio, Incidencia


# No usa la fixture `sesion`: esa corre dentro de una transaccion que se revierte,
# y la corrida hace commit desde otra conexion, asi que no veria los datos.
@pytest.mark.llm
async def test_una_corrida_del_recolector_produce_episodios_e_incidencias(
    engine_pruebas,
):
    from sqlalchemy.ext.asyncio import async_sessionmaker

    factory = async_sessionmaker(engine_pruebas, expire_on_commit=False)

    corrida_id = uuid.uuid4()
    async with factory() as preparacion:
        preparacion.add(Corrida(id=corrida_id, agente="recolector", estado="en_curso"))
        await preparacion.commit()

    await ejecutar_corrida(corrida_id, "recolector", factory)

    async with factory() as verificacion:
        episodios = await verificacion.scalar(
            sa.select(sa.func.count()).select_from(Episodio)
        )
        incidencias = await verificacion.scalar(
            sa.select(sa.func.count()).select_from(Incidencia)
        )
        final = await verificacion.get(Corrida, corrida_id)

    assert final.estado == "terminada", final.error
    assert episodios >= 1, "El Recolector no registro ningun episodio."
    assert incidencias >= 1, "La fila defectuosa del CSV debio generar una incidencia."

    # Deja la base limpia: esta prueba escribe fuera de la transaccion de test.
    async with factory() as limpieza:
        for tabla in ("hito", "propuesta", "incidencia", "episodio", "paciente",
                      "evento_corrida", "corrida", "fuente"):
            await limpieza.execute(sa.text(f"DELETE FROM {tabla}"))
        await limpieza.commit()
