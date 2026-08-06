"""Contrato unico de las fuentes de datos.

Hoy existe un solo adaptador (archivos). Los conectores de HIS y SIGTE/RNLE
entran despues implementando este mismo protocolo, sin tocar los agentes.
"""

from collections.abc import Iterator
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class RegistroCrudo:
    """Un fragmento de informacion sin normalizar, tal como vino de la fuente."""

    fuente: str
    ruta: str
    contenido: str


@dataclass(frozen=True)
class SaludFuente:
    nombre: str
    salud: str  # "verde" | "ambar" | "rojo"
    registros_leidos: int


class Fuente(Protocol):
    nombre: str

    def leer(self) -> Iterator[RegistroCrudo]: ...

    def salud(self) -> SaludFuente: ...
