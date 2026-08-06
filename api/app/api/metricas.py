"""Calculo de los indicadores del tablero.

Vive fuera del router porque los KPI tienen reglas propias que no son las de un
endpoint, y porque las tres definiciones de conteo son justo donde los dos lados
divergian.

`flujoMensual` queda definido en el contrato pero **fuera de vigencia**: la
tabla maestra no reporta agendamiento ni egreso, asi que el diagrama saldria con
dos de sus tres series en cero, y eso se lee como error y no como el hallazgo
que es. Cuando exista una fuente que reporte esos hitos, el calculo entra aqui.
"""

import uuid

from app.api.esquemas import EpisodioSalida, Metricas
from app.db.modelos import Hito
from app.dominio.riesgo import DIAS_SIN_MOVIMIENTO_ALERTA
from app.dominio.trazabilidad import cobertura_fuentes

#: Los cinco hitos que un episodio completo deberia tener. Es el denominador de
#: la cobertura: sin el, un episodio con un solo hito respaldado daria 100%.
HITOS_ESPERADOS = ("derivacion", "priorizacion", "agendamiento", "atencion", "egreso")


def _porcentaje_cobertura(hitos: list[Hito]) -> float:
    """Proporcion de hitos esperados respaldados por al menos una fuente."""
    respaldados = {c.tipo for c in cobertura_fuentes(hitos) if c.fuentes}
    return 100.0 * len(respaldados) / len(HITOS_ESPERADOS)


def calcular_metricas(
    salidas: list[EpisodioSalida],
    hitos_por_episodio: dict[uuid.UUID, list[Hito]],
    propuestas_pendientes: int,
) -> Metricas:
    """Los cuatro indicadores del tablero mas el contador de propuestas.

    Los tres KPI de conteo se solapan y no suman al total: un caso puede estar
    fuera de plazo y estancado a la vez. Es una consecuencia aceptada de que
    cada uno mida un hecho distinto.
    """
    coberturas = [_porcentaje_cobertura(hitos_por_episodio.get(s.id, [])) for s in salidas]
    promedio = sum(coberturas) / len(coberturas) if coberturas else 0.0

    return Metricas(
        # Un episodio egresado salio de la lista: no sigue esperando.
        en_espera=sum(1 for s in salidas if not s.cerrado),
        fuera_de_plazo=sum(1 for s in salidas if s.ges.vencido),
        # Cuenta todo episodio estancado, sea rojo o ambar: el KPI mide
        # estancamiento, que es un hecho independiente del semaforo. Contando
        # solo los ambar, un caso estancado que ademas tiene GES por vencer
        # desaparecia del recuento justo cuando mas importa.
        sin_movimiento=sum(
            1 for s in salidas if s.dias_sin_movimiento > DIAS_SIN_MOVIMIENTO_ALERTA
        ),
        trazabilidad_ok=round(promedio),
        propuestas_pendientes=propuestas_pendientes,
    )
