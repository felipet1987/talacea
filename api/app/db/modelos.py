"""Tablas del backend.

Los identificadores son UUID generados en Python para que las herramientas de
los agentes puedan devolver el id sin round-trip adicional.
"""

import uuid
from datetime import date, datetime, timezone

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


def _pk() -> Mapped[uuid.UUID]:
    return mapped_column(PgUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


class Paciente(Base):
    __tablename__ = "paciente"

    id: Mapped[uuid.UUID] = _pk()
    nombre: Mapped[str] = mapped_column(String(200))
    #: Token o RUT canonico. La maestra entrega 'ANON-0000001', que no es
    #: numerico: por eso la columna es texto y no un entero con dv aparte.
    rut: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    #: Tramo etario ('70-79'), que es lo que la fuente reporta.
    edad_rango: Mapped[str] = mapped_column(String(20))
    #: 98 de las 500 filas de la maestra vienen sin prevision.
    prevision: Mapped[str | None] = mapped_column(String(50), nullable=True)
    telefono: Mapped[str | None] = mapped_column(String(30), nullable=True)
    comuna: Mapped[str | None] = mapped_column(String(100), nullable=True)
    region: Mapped[str | None] = mapped_column(String(100), nullable=True)
    #: Codigo sin traducir: el archivo no trae diccionario (303 filas en '2',
    #: 197 en '1'), y una etiqueta inventada en una ficha clinica es peor que
    #: un numero.
    sexo: Mapped[str | None] = mapped_column(String(10), nullable=True)

    episodios: Mapped[list["Episodio"]] = relationship(back_populates="paciente")


class Episodio(Base):
    __tablename__ = "episodio"

    id: Mapped[uuid.UUID] = _pk()
    paciente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("paciente.id"), index=True)
    especialidad: Mapped[str] = mapped_column(String(200), index=True)
    establecimiento: Mapped[str] = mapped_column(String(150))
    fecha_ingreso: Mapped[date] = mapped_column(Date)
    es_ges: Mapped[bool] = mapped_column(Boolean, default=False)
    plazo_ges_dias: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fecha_ultimo_movimiento: Mapped[date] = mapped_column(Date)
    estado_ruta: Mapped[str] = mapped_column(String(50))

    codigo_diagnostico: Mapped[str | None] = mapped_column(String(20), nullable=True)
    diagnostico: Mapped[str | None] = mapped_column(Text, nullable=True)
    sospecha_diag: Mapped[str | None] = mapped_column(Text, nullable=True)
    motivo_resumen: Mapped[str | None] = mapped_column(Text, nullable=True)
    prioridad: Mapped[str | None] = mapped_column(String(50), nullable=True, index=True)
    estado_revision: Mapped[str | None] = mapped_column(String(60), nullable=True)
    origen_dato: Mapped[str | None] = mapped_column(String(50), nullable=True)
    usuario_creacion: Mapped[str | None] = mapped_column(String(60), nullable=True)
    fecha_creacion_registro: Mapped[date | None] = mapped_column(Date, nullable=True)
    usuario_ultima_modificacion: Mapped[str | None] = mapped_column(String(60), nullable=True)

    #: Hilo hacia la fila cruda de staging. Es una referencia logica indexada y
    #: NO una FK: staging se trunca y recarga en cada corrida, y una FK real
    #: haria fallar ese TRUNCATE, acoplando el ciclo de vida de la zona de
    #: aterrizaje al de los datos ya normalizados.
    clave_maestra: Mapped[str | None] = mapped_column(
        String(400), nullable=True, unique=True, index=True
    )

    paciente: Mapped[Paciente] = relationship(back_populates="episodios")
    hitos: Mapped[list["Hito"]] = relationship(back_populates="episodio")


class Hito(Base):
    __tablename__ = "hito"
    # Un mismo hito reportado por la misma fuente es el mismo hito, aunque la
    # normalizacion vuelva a correr: es la clave de upsert de la ingesta.
    __table_args__ = (
        UniqueConstraint(
            "episodio_id", "tipo", "fuente_id", name="uq_hito_episodio_tipo_fuente"
        ),
    )

    id: Mapped[uuid.UUID] = _pk()
    episodio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("episodio.id"), index=True)
    tipo: Mapped[str] = mapped_column(String(50))
    # `null` = el hito todavia no ocurre. Es lo que hace visible un vacio de
    # trazabilidad: un hito ausente y un hito pendiente no son lo mismo.
    fecha: Mapped[date | None] = mapped_column(Date, nullable=True)
    # Referencia por id y no por nombre: renombrar una fuente no debe
    # huerfanizar los hitos que respalda.
    fuente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("fuente.id"), index=True)
    observacion: Mapped[str | None] = mapped_column(Text, nullable=True)

    episodio: Mapped[Episodio] = relationship(back_populates="hitos")
    fuente: Mapped["Fuente"] = relationship(lazy="selectin")

    @property
    def fuente_slug(self) -> str:
        """Slug de la fuente que respalda el hito.

        La relacion se carga con `selectin`: el dominio y los esquemas leen
        esto fuera de la sesion, y un lazy load ahi reventaria en async.
        """
        return self.fuente.slug


class Fuente(Base):
    __tablename__ = "fuente"

    id: Mapped[uuid.UUID] = _pk()
    nombre: Mapped[str] = mapped_column(String(100), unique=True)
    #: Identidad estable, derivada del nombre una sola vez con
    #: `slug_desde_nombre`. Es lo que se publica y lo que se lee en la matriz de
    #: trazabilidad: un UUID no le dice nada a quien mira una respuesta. La
    #: llave primaria sigue siendo `id`.
    slug: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    #: Nombre largo, para leerlo fuera de una tabla.
    etiqueta: Mapped[str] = mapped_column(String(150), default="")
    detalle: Mapped[str] = mapped_column(Text, default="")
    salud: Mapped[str] = mapped_column(String(20), default="verde")
    ultima_lectura: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    registros_leidos: Mapped[int] = mapped_column(Integer, default=0)


class Corrida(Base):
    __tablename__ = "corrida"

    id: Mapped[uuid.UUID] = _pk()
    agente: Mapped[str] = mapped_column(String(30), index=True)
    estado: Mapped[str] = mapped_column(String(20), default="en_curso")
    session_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    iniciada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_ahora)
    terminada_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    costo_usd: Mapped[float | None] = mapped_column(Float, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)


class EventoCorrida(Base):
    """Traza persistida de una corrida.

    SSE no tiene replay: un cliente que se conecta tarde o se reconecta lee
    primero esta tabla y luego sigue en vivo.
    """

    __tablename__ = "evento_corrida"

    id: Mapped[uuid.UUID] = _pk()
    corrida_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("corrida.id"), index=True)
    orden: Mapped[int] = mapped_column(Integer)
    tipo: Mapped[str] = mapped_column(String(30))
    contenido: Mapped[str] = mapped_column(Text)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_ahora)


class Propuesta(Base):
    """Accion que un agente sugiere y que una persona debe resolver.

    `accion_propuesta` guarda lo que dijo el agente; `accion_aprobada` guarda lo
    que finalmente autorizo la persona. Se guardan por separado para que la
    auditoria muestre que cambio un humano.
    """

    __tablename__ = "propuesta"

    id: Mapped[uuid.UUID] = _pk()
    episodio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("episodio.id"), index=True)
    corrida_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("corrida.id"), nullable=True
    )
    agente: Mapped[str] = mapped_column(String(30))
    motivo: Mapped[str] = mapped_column(Text)
    accion_propuesta: Mapped[str] = mapped_column(Text)
    accion_aprobada: Mapped[str | None] = mapped_column(Text, nullable=True)
    nota: Mapped[str | None] = mapped_column(Text, nullable=True)
    estado: Mapped[str] = mapped_column(String(20), default="pendiente", index=True)
    resolutor: Mapped[str | None] = mapped_column(String(100), nullable=True)
    resuelta_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class Incidencia(Base):
    __tablename__ = "incidencia"

    id: Mapped[uuid.UUID] = _pk()
    fuente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("fuente.id"), index=True)
    episodio_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("episodio.id"), nullable=True
    )
    corrida_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("corrida.id"), nullable=True
    )
    motivo: Mapped[str] = mapped_column(Text)
    estado: Mapped[str] = mapped_column(String(20), default="abierta", index=True)

    fuente: Mapped["Fuente"] = relationship(lazy="selectin")

    @property
    def fuente_slug(self) -> str:
        """Slug de la fuente a la que se atribuye la incidencia."""
        return self.fuente.slug


class TablaMaestraTipo(Base):
    """Zona de aterrizaje de TABLA_MAESTRA_TIPO.sql.

    Refleja el archivo sin corregir nada: los tipos son laxos a proposito.
    Corregir aqui borraria la evidencia de que el dato venia mal. Ninguna
    pantalla la consulta; existe para reproducir la normalizacion sin volver al
    archivo y para responder de donde salio cada dato.
    """

    __tablename__ = "tabla_maestra_tipo"

    row_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # `clave_natural` no es columna generada: convertir una fecha a texto
    # depende de DateStyle y Postgres rechaza expresiones no inmutables en
    # columnas generadas. La arma el cargador, unico escritor de staging.
    clave_natural: Mapped[str] = mapped_column(Text, unique=True, index=True)

    rut_paciente: Mapped[str | None] = mapped_column(Text, nullable=True)
    nombre_paciente: Mapped[str | None] = mapped_column(Text, nullable=True)
    telefono_contacto: Mapped[str | None] = mapped_column(Text, nullable=True)
    codigo_diagnostico: Mapped[str | None] = mapped_column(Text, nullable=True)
    diagnostico: Mapped[str | None] = mapped_column(Text, nullable=True)
    sospecha_diag: Mapped[str | None] = mapped_column(Text, nullable=True)
    motivo_resumen: Mapped[str | None] = mapped_column(Text, nullable=True)
    prioridad: Mapped[str | None] = mapped_column(Text, nullable=True)
    ges: Mapped[str | None] = mapped_column(Text, nullable=True)
    especialidad_destino: Mapped[str | None] = mapped_column(Text, nullable=True)
    estado_revision: Mapped[str | None] = mapped_column(Text, nullable=True)
    fecha_ingreso_lista: Mapped[date | None] = mapped_column(Date, nullable=True)
    fecha_ultima_actualizacion: Mapped[date | None] = mapped_column(Date, nullable=True)
    dias_en_espera: Mapped[int | None] = mapped_column(Integer, nullable=True)
    alerta_vencimiento: Mapped[str | None] = mapped_column(Text, nullable=True)
    establecimiento_origen: Mapped[str | None] = mapped_column(Text, nullable=True)
    comuna_paciente: Mapped[str | None] = mapped_column(Text, nullable=True)
    region: Mapped[str | None] = mapped_column(Text, nullable=True)
    sexo: Mapped[int | None] = mapped_column(Integer, nullable=True)
    edad_rango: Mapped[str | None] = mapped_column(Text, nullable=True)
    prevision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    origen_dato: Mapped[str | None] = mapped_column(Text, nullable=True)
    usuario_creacion: Mapped[str | None] = mapped_column(Text, nullable=True)
    fecha_creacion_registro: Mapped[date | None] = mapped_column(Date, nullable=True)
    usuario_ultima_modificacion: Mapped[str | None] = mapped_column(Text, nullable=True)
