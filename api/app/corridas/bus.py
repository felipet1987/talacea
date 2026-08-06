"""Distribucion en memoria de los eventos de una corrida.

Cada suscriptor recibe su propia cola. `None` es el centinela de cierre: le dice
al generador SSE que la corrida termino y que puede cerrar la conexion.
"""

import asyncio
import uuid
from collections import defaultdict
from dataclasses import dataclass


@dataclass(frozen=True)
class Evento:
    tipo: str  # "texto" | "herramienta" | "resultado" | "fin"
    contenido: str


class BusEventos:
    def __init__(self) -> None:
        self._colas: dict[uuid.UUID, list[asyncio.Queue]] = defaultdict(list)

    def suscribir(self, corrida_id: uuid.UUID) -> asyncio.Queue:
        cola: asyncio.Queue = asyncio.Queue()
        self._colas[corrida_id].append(cola)
        return cola

    def desuscribir(self, corrida_id: uuid.UUID, cola: asyncio.Queue) -> None:
        colas = self._colas.get(corrida_id)
        if colas is None:
            return
        if cola in colas:
            colas.remove(cola)
        if not colas:
            # Sin esto, cada corrida antigua que alguien alguna vez siguio deja
            # una entrada vacia permanente: el proceso es un unico worker de
            # larga vida y el diccionario nunca se libera solo.
            self._colas.pop(corrida_id, None)

    async def publicar(self, corrida_id: uuid.UUID, evento: Evento) -> None:
        for cola in list(self._colas.get(corrida_id, [])):
            await cola.put(evento)

    async def cerrar(self, corrida_id: uuid.UUID) -> None:
        for cola in list(self._colas.get(corrida_id, [])):
            await cola.put(None)
        self._colas.pop(corrida_id, None)


bus = BusEventos()
