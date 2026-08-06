"""Modelos Pydantic de la API. Son el contrato que consume web/."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

Riesgo = Literal["rojo", "ambar", "verde"]
NombreAgente = Literal["contralor", "recolector"]
EstadoPropuesta = Literal["pendiente", "aprobada", "rechazada"]
EstadoIncidencia = Literal["abierta", "resuelta"]


class Salida(BaseModel):
    """Base de todo esquema de la API.

    `alias_generator` publica camelCase sin renombrar nada en Python.
    `populate_by_name` permite construir los modelos con los nombres snake_case
    del ORM, que es como los arma el router. `from_attributes` es lo que permite
    validar objetos ORM directamente.
    """

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )


class PacienteSalida(Salida):
    id: uuid.UUID
    nombre: str
    #: Canonico cuando es un RUT chileno; tal cual cuando es un token
    #: anonimizado como los que entrega la tabla maestra.
    rut: str
    #: Tramo etario ('70-79'), que es lo que la fuente reporta. No admite
    #: aritmetica: derivar una edad exacta seria inventar precision.
    edad_rango: str
    #: `null` cuando la fuente no lo informa. Pasa en 98 de 500 filas.
    prevision: str | None


class EstadoGesSalida(Salida):
    aplica: bool
    #: `null` cuando el episodio no es GES. Nunca `0`: el dia 0 es valido.
    dia_actual: int | None
    plazo: int | None
    vencido: bool


class EpisodioSalida(Salida):
    id: uuid.UUID
    #: El paciente viaja anidado y no aplanado en dos campos: la cola muestra
    #: nombre y rut, y necesitar un tercero despues obligaria a cambiar el
    #: contrato otra vez.
    paciente: PacienteSalida
    especialidad: str
    establecimiento: str
    fecha_ingreso: date
    fecha_ultimo_movimiento: date
    es_ges: bool
    plazo_ges_dias: int | None
    dias_espera: int
    dias_sin_movimiento: int
    riesgo: Riesgo
    ges: EstadoGesSalida
    estado_ruta: str
    #: Derivado de `estado_ruta`: un episodio egresado ya no espera.
    cerrado: bool


class CoberturaSalida(Salida):
    tipo: str
    #: `null` = el hito todavia no ocurre.
    fecha: date | None
    fuentes: list[str]
    inconsistente: bool
    observacion: str | None





class PropuestaSalida(Salida):
    id: uuid.UUID
    episodio_id: uuid.UUID
    agente: NombreAgente
    motivo: str
    accion_propuesta: str
    accion_aprobada: str | None
    nota: str | None
    estado: EstadoPropuesta
    resolutor: str | None
    resuelta_en: datetime | None


class ItemCola(Salida):
    #: Sin campo `riesgo` propio: vive en `episodio.riesgo`, y repetirlo
    #: permitiria que las dos copias se contradigan.
    episodio: EpisodioSalida
    propuestas: list[PropuestaSalida]


class ResumenEspecialidad(Salida):
    nombre: str
    #: Excluye los egresados. La cifra que el tablero llama «en espera».
    en_espera: int
    cerrados: int
    rojos: int


class Listas(Salida):
    especialidades: list[ResumenEspecialidad]
    items: list[EpisodioSalida]


class EpisodioFicha(EpisodioSalida):
    cobertura: list[CoberturaSalida]
    propuestas: list[PropuestaSalida]


class Ficha(Salida):
    paciente: PacienteSalida
    episodios: list[EpisodioFicha]


class Metricas(Salida):
    #: Los tres primeros se solapan y no suman al total: cada uno mide un hecho
    #: distinto, y un caso puede estar fuera de plazo y estancado a la vez.
    en_espera: int
    fuera_de_plazo: int
    sin_movimiento: int
    #: Porcentaje promedio de cobertura de fuentes, redondeado. Es un
    #: porcentaje, no un conteo.
    trazabilidad_ok: int
    propuestas_pendientes: int


class FuenteSalida(Salida):
    id: uuid.UUID
    nombre: str
    #: Identidad estable: es lo que referencian hitos e incidencias.
    slug: str
    etiqueta: str
    detalle: str
    salud: Riesgo
    #: Instante absoluto. El «hace N minutos» lo deriva el cliente al
    #: presentar: un numero de minutos serializado envejece.
    ultima_lectura: datetime | None
    registros_leidos: int


class IncidenciaSalida(Salida):
    id: uuid.UUID
    fuente_id: uuid.UUID
    #: Slug de la fuente: el id da la referencia, esto es lo que se lee.
    fuente_slug: str
    #: `null` cuando la incidencia es sobre un registro que nunca llego a ser
    #: episodio, que es el caso mas comun del Recolector.
    episodio_id: uuid.UUID | None
    motivo: str
    estado: EstadoIncidencia


class FuenteNueva(Salida):
    nombre: str
    etiqueta: str
    detalle: str = ""


class ResolucionPropuesta(Salida):
    estado: Literal["aprobada", "rechazada"]
    accion: str | None = None
    nota: str | None = None
    resolutor: str = "gestor"


class ResolucionIncidencia(Salida):
    estado: Literal["resuelta"]


class CorridaSalida(Salida):
    id: uuid.UUID
    agente: str
    estado: str
    session_id: str | None
    iniciada_en: datetime
    terminada_en: datetime | None
    costo_usd: float | None
    error: str | None
