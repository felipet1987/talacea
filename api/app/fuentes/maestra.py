"""Adaptador de fuente sobre la zona de staging de la tabla maestra.

Implementa el mismo `Protocol` que `FuenteArchivos` —`leer()` y `salud()`— de
modo que los agentes no se enteran de que apareció una fuente nueva. La ingesta
determinista usa `leer_filas()`, que entrega las filas ya tipadas en vez de
texto.
"""

import json
from collections.abc import AsyncIterator
from dataclasses import asdict

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.modelos import TablaMaestraTipo
from app.fuentes.base import RegistroCrudo, SaludFuente
from app.ingesta.maestra import FilaMaestra

#: Slug del conducto por el que viajan los datos. No es el respaldo de los
#: hitos: eso lo son los sistemas de `origen_dato`.
SLUG = "TABLA_MAESTRA"

_CAMPOS = [c for c in FilaMaestra.__dataclass_fields__]


class FuenteTablaMaestra:
    """Lee las filas cargadas en `tabla_maestra_tipo`."""

    def __init__(self, sesion: AsyncSession, nombre: str = "Tabla maestra") -> None:
        self.sesion = sesion
        self.nombre = nombre
        self.slug = SLUG
        self._leidos = 0
        self._hubo_lectura = False

    async def leer_filas(self) -> AsyncIterator[FilaMaestra]:
        """Filas de staging tipadas, en el orden en que se cargaron."""
        self._leidos = 0
        self._hubo_lectura = True

        resultado = await self.sesion.stream_scalars(
            sa.select(TablaMaestraTipo).order_by(TablaMaestraTipo.row_id)
        )
        async for fila in resultado:
            self._leidos += 1
            yield FilaMaestra(**{campo: getattr(fila, campo) for campo in _CAMPOS})

    async def leer(self) -> AsyncIterator[RegistroCrudo]:
        """Contrato del `Protocol`: la fila serializada como texto."""
        async for fila in self.leer_filas():
            yield RegistroCrudo(
                fuente=SLUG,
                ruta=f"tabla_maestra_tipo/{fila.clave_natural}",
                contenido=json.dumps(asdict(fila), default=str, ensure_ascii=False),
            )

    def salud(self) -> SaludFuente:
        """Ambar antes de la primera lectura; rojo si leyo y no habia nada.

        Ambar es la misma convencion que se usa para una fuente recien
        conectada: nadie ha leido de ella todavia.
        """
        if not self._hubo_lectura:
            estado = "ambar"
        elif self._leidos == 0:
            estado = "rojo"
        else:
            estado = "verde"

        return SaludFuente(nombre=self.nombre, salud=estado, registros_leidos=self._leidos)
