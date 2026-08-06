"""Calculo de espera, plazo GES y semaforo de riesgo.

Todas las funciones reciben `hoy` como parametro: ninguna consulta el reloj,
para que las pruebas sean deterministas.
"""

from dataclasses import dataclass
from datetime import date
from typing import Literal, Protocol

Riesgo = Literal["rojo", "ambar", "verde"]

#: Dias de holgura antes del vencimiento GES que ya se consideran criticos.
DIAS_ALERTA_GES = 5
#: Dias sin movimiento a partir de los cuales el caso se marca en ambar.
DIAS_SIN_MOVIMIENTO_ALERTA = 30
#: Dias de espera a partir de los cuales el caso se marca, con o sin GES.
DIAS_ESPERA_ALERTA = 90
#: Valor de `prioridad` que la maestra usa para el caso clinicamente urgente.
PRIORIDAD_ALTA = "Alta Prioridad Clínica"


class EpisodioLike(Protocol):
    """Campos que el dominio necesita de un episodio.

    Es un protocolo estructural: lo satisfacen tanto el modelo ORM como las
    dataclasses de las pruebas, sin que el dominio dependa de la base de datos.
    """

    fecha_ingreso: date
    es_ges: bool
    plazo_ges_dias: int | None
    fecha_ultimo_movimiento: date
    prioridad: str | None


@dataclass(frozen=True)
class EstadoGes:
    aplica: bool
    dia_actual: int | None
    plazo: int | None
    vencido: bool


def dias_espera(episodio: EpisodioLike, hoy: date) -> int:
    """Dias transcurridos desde el ingreso a la lista de espera."""
    return (hoy - episodio.fecha_ingreso).days


def estado_ges(episodio: EpisodioLike, hoy: date) -> EstadoGes:
    """Situacion del episodio respecto de su plazo GES."""
    if not episodio.es_ges or episodio.plazo_ges_dias is None:
        return EstadoGes(aplica=False, dia_actual=None, plazo=None, vencido=False)

    dia_actual = dias_espera(episodio, hoy)
    return EstadoGes(
        aplica=True,
        dia_actual=dia_actual,
        plazo=episodio.plazo_ges_dias,
        vencido=dia_actual > episodio.plazo_ges_dias,
    )


def clasificar_riesgo(episodio: EpisodioLike, hoy: date) -> Riesgo:
    """Semaforo del episodio.

    Rojo si el plazo GES esta vencido o por vencer, o si el caso es de alta
    prioridad clinica y lleva mas de `DIAS_ESPERA_ALERTA` esperando. Ambar si
    espero mas que ese umbral sin ser de alta prioridad, o si lleva mas de
    `DIAS_SIN_MOVIMIENTO_ALERTA` sin movimiento. Verde en el resto.

    El ambar mira dias de espera y no solo movimiento: mirando solo movimiento,
    un caso cronico con actividad cosmetica se escapa por el hueco entre ambos
    colores. Sobre las 500 filas de la maestra, 16 episodios de mas de 180 dias
    de espera salian verdes -el peor esperaba hace 397 dias y se veia verde
    porque lo habian tocado hacia 21.

    El rojo tiene prioridad sobre el ambar.
    """
    ges = estado_ges(episodio, hoy)
    if ges.aplica:
        assert ges.dia_actual is not None and ges.plazo is not None
        if ges.vencido or (ges.plazo - ges.dia_actual) <= DIAS_ALERTA_GES:
            return "rojo"

    espera = dias_espera(episodio, hoy)
    if espera > DIAS_ESPERA_ALERTA:
        if episodio.prioridad == PRIORIDAD_ALTA:
            return "rojo"
        return "ambar"

    if (hoy - episodio.fecha_ultimo_movimiento).days > DIAS_SIN_MOVIMIENTO_ALERTA:
        return "ambar"

    return "verde"
