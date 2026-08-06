"""Normalizacion de una fila de la tabla maestra al modelo del dominio.

Funcion pura sobre dataclasses: recibe datos, devuelve entidades, no toca la
sesion. El upsert vive en el repositorio, aparte.
"""

from dataclasses import dataclass, field
from datetime import date

#: Valor de `estado_revision` que significa que nadie la ha revisado todavia.
SIN_REVISAR = "PENDIENTE"


@dataclass(frozen=True)
class FilaMaestra:
    """Una fila de staging, con los tipos ya convertidos por el driver."""

    #: NOT NULL en staging: el cargador es su unico escritor y siempre la puebla.
    clave_natural: str
    rut_paciente: str | None
    nombre_paciente: str | None
    telefono_contacto: str | None
    codigo_diagnostico: str | None
    diagnostico: str | None
    sospecha_diag: str | None
    motivo_resumen: str | None
    prioridad: str | None
    ges: str | None
    especialidad_destino: str | None
    estado_revision: str | None
    fecha_ingreso_lista: date | None
    fecha_ultima_actualizacion: date | None
    establecimiento_origen: str | None
    comuna_paciente: str | None
    region: str | None
    sexo: int | None
    edad_rango: str | None
    prevision: int | None
    origen_dato: str | None
    usuario_creacion: str | None
    fecha_creacion_registro: date | None
    usuario_ultima_modificacion: str | None


@dataclass(frozen=True)
class PacienteNormalizado:
    rut: str
    nombre: str
    edad_rango: str
    prevision: str | None
    telefono: str | None
    comuna: str | None
    region: str | None
    sexo: str | None


@dataclass(frozen=True)
class EpisodioNormalizado:
    clave_maestra: str
    especialidad: str
    establecimiento: str
    fecha_ingreso: date
    fecha_ultimo_movimiento: date
    es_ges: bool
    plazo_ges_dias: int | None
    estado_ruta: str
    codigo_diagnostico: str | None
    diagnostico: str | None
    sospecha_diag: str | None
    motivo_resumen: str | None
    prioridad: str | None
    estado_revision: str | None
    origen_dato: str | None
    usuario_creacion: str | None
    fecha_creacion_registro: date | None
    usuario_ultima_modificacion: str | None


@dataclass(frozen=True)
class HitoNormalizado:
    tipo: str
    fecha: date
    fuente: str
    observacion: str | None = None


@dataclass(frozen=True)
class Normalizado:
    paciente: PacienteNormalizado
    episodio: EpisodioNormalizado
    hitos: list[HitoNormalizado] = field(default_factory=list)


@dataclass(frozen=True)
class FilaInvalida:
    """Una fila que no se puede normalizar. Genera incidencia, no excepcion."""

    clave_natural: str
    motivo: str


def recortar_especialidad(destino: str | None, establecimiento: str | None) -> str:
    """Quita del final de la especialidad el nombre del establecimiento.

    `especialidad_destino` trae el establecimiento pegado al final. El sufijo se
    recorta solo cuando coincide con `establecimiento_origen`: funciona en 494
    de las 500 filas y las otras 6 se guardan integras.

    Las variantes ortograficas no se unifican. Desde el dato no se puede saber
    si 'Traumatología General' y 'Traumatologia general Minsal' son la misma
    prestacion o servicios distintos; unificarlas exige un catalogo y es un
    problema aparte.
    """
    texto = (destino or "").strip()
    sufijo = (establecimiento or "").strip()

    if sufijo and texto.endswith(sufijo):
        texto = texto[: -len(sufijo)]

    return texto.strip()


def _texto(valor: object | None) -> str | None:
    """Codigo tal cual, sin traducir. El archivo no trae diccionario."""
    return None if valor is None else str(valor)


def normalizar(fila: FilaMaestra) -> Normalizado | FilaInvalida:
    """Convierte una fila de staging en entidades del dominio.

    Devuelve `FilaInvalida` en vez de levantar excepcion: una carga que se cae
    entera por una fila mala esconde las otras 499.
    """
    rut = (fila.rut_paciente or "").strip()
    if not rut:
        return FilaInvalida(fila.clave_natural, "La fila no trae rut de paciente.")

    if fila.fecha_ingreso_lista is None:
        return FilaInvalida(fila.clave_natural, "La fila no trae fecha de ingreso a la lista.")

    # `clave_natural` no se valida: la columna es NOT NULL y el cargador es su
    # unico escritor, asi que una fila de staging siempre la trae.

    # Sin fecha de actualizacion, el ultimo movimiento conocido es el ingreso.
    ultimo_movimiento = fila.fecha_ultima_actualizacion or fila.fecha_ingreso_lista
    if ultimo_movimiento < fila.fecha_ingreso_lista:
        return FilaInvalida(
            fila.clave_natural,
            "La fecha de ultima actualizacion es anterior a la de ingreso a la lista.",
        )

    revisada = (fila.estado_revision or SIN_REVISAR).strip().upper() != SIN_REVISAR
    fuente = fila.origen_dato or "SIN_ORIGEN"

    hitos = [
        HitoNormalizado(
            tipo="derivacion",
            fecha=fila.fecha_ingreso_lista,
            fuente=fuente,
            observacion="Fecha tomada de fecha_ingreso_lista",
        )
    ]
    if revisada:
        hitos.append(
            HitoNormalizado(
                tipo="priorizacion",
                fecha=ultimo_movimiento,
                fuente=fuente,
                observacion=f"estado_revision: {fila.estado_revision}",
            )
        )

    # Agendamiento, atencion y egreso quedan ausentes: la maestra no los
    # reporta y el vacio de trazabilidad es el hallazgo, no un defecto a
    # rellenar con una fecha inventada.

    paciente = PacienteNormalizado(
        rut=rut,
        nombre=(fila.nombre_paciente or "").strip() or rut,
        edad_rango=(fila.edad_rango or "").strip(),
        prevision=_texto(fila.prevision),
        telefono=fila.telefono_contacto,
        comuna=fila.comuna_paciente,
        region=fila.region,
        sexo=_texto(fila.sexo),
    )

    episodio = EpisodioNormalizado(
        clave_maestra=fila.clave_natural,
        especialidad=recortar_especialidad(
            fila.especialidad_destino, fila.establecimiento_origen
        ),
        establecimiento=(fila.establecimiento_origen or "").strip(),
        fecha_ingreso=fila.fecha_ingreso_lista,
        fecha_ultimo_movimiento=ultimo_movimiento,
        es_ges=(fila.ges or "").strip().upper() == "S",
        # La maestra no reporta plazo GES: no se inventa uno.
        plazo_ges_dias=None,
        estado_ruta=hitos[-1].tipo,
        codigo_diagnostico=fila.codigo_diagnostico,
        diagnostico=fila.diagnostico,
        sospecha_diag=fila.sospecha_diag,
        motivo_resumen=fila.motivo_resumen,
        prioridad=fila.prioridad,
        estado_revision=fila.estado_revision,
        origen_dato=fila.origen_dato,
        usuario_creacion=fila.usuario_creacion,
        fecha_creacion_registro=fila.fecha_creacion_registro,
        usuario_ultima_modificacion=fila.usuario_ultima_modificacion,
    )

    return Normalizado(paciente=paciente, episodio=episodio, hitos=hitos)
