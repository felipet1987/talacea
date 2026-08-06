"""Cobertura de hitos por fuente y deteccion de inconsistencias."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from typing import Protocol, Sequence


class HitoLike(Protocol):
    tipo: str
    fecha: date | None
    #: Slug de la fuente, no su nombre libre: es la identidad estable.
    fuente_slug: str
    observacion: str | None


@dataclass(frozen=True)
class CoberturaHito:
    tipo: str
    #: `null` = ninguna fuente lo fecho todavia: el hito aun no ocurre.
    fecha: date | None
    fuentes: frozenset[str]
    inconsistente: bool
    observacion: str | None


def cobertura_fuentes(hitos: Sequence[HitoLike]) -> list[CoberturaHito]:
    """Matriz hito x fuente.

    Un hito queda marcado como inconsistente cuando dos fuentes distintas lo
    fechan en dias distintos: ese es el caso que un gestor debe revisar.
    """
    fuentes_por_tipo: dict[str, set[str]] = defaultdict(set)
    fechas_por_tipo: dict[str, set[date]] = defaultdict(set)
    observacion_por_tipo: dict[str, str | None] = {}
    orden: list[str] = []

    for hito in hitos:
        if hito.tipo not in fuentes_por_tipo:
            orden.append(hito.tipo)
        fuentes_por_tipo[hito.tipo].add(hito.fuente_slug)
        # Solo las fechas presentes entran al conjunto: un hito que una fuente
        # fecha y otra no, no es una contradiccion, es cobertura parcial.
        if hito.fecha is not None:
            fechas_por_tipo[hito.tipo].add(hito.fecha)
        if observacion_por_tipo.get(hito.tipo) is None:
            observacion_por_tipo[hito.tipo] = hito.observacion

    return [
        CoberturaHito(
            tipo=tipo,
            # La primera fecha no nula: si hay mas de una, `inconsistente` lo
            # dice y la pantalla muestra la discrepancia.
            fecha=min(fechas_por_tipo[tipo], default=None),
            fuentes=frozenset(fuentes_por_tipo[tipo]),
            inconsistente=len(fechas_por_tipo[tipo]) > 1,
            observacion=observacion_por_tipo.get(tipo),
        )
        for tipo in orden
    ]
