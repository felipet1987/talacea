/**
 * Tablas del backend.
 *
 * Los identificadores UUID se generan en la aplicacion, no en la base: asi las
 * herramientas de los agentes devuelven el id sin un round-trip adicional. Por
 * eso ninguna columna `id` lleva `defaultRandom()`.
 */
import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const paciente = pgTable(
  "paciente",
  {
    id: uuid("id").primaryKey(),
    nombre: varchar("nombre", { length: 200 }).notNull(),
    /**
     * Token o RUT canonico. La maestra entrega 'ANON-0000001', que no es
     * numerico: por eso la columna es texto y no un entero con dv aparte.
     */
    rut: varchar("rut", { length: 20 }).notNull(),
    /** Tramo etario ('70-79'), que es lo que la fuente reporta. */
    edadRango: varchar("edad_rango", { length: 20 }).notNull(),
    /** 98 de las 500 filas de la maestra vienen sin prevision. */
    prevision: varchar("prevision", { length: 50 }),
    telefono: varchar("telefono", { length: 30 }),
    comuna: varchar("comuna", { length: 100 }),
    region: varchar("region", { length: 100 }),
    /**
     * Codigo sin traducir: el archivo no trae diccionario (303 filas en '2',
     * 197 en '1'), y una etiqueta inventada en una ficha clinica es peor que
     * un numero.
     */
    sexo: varchar("sexo", { length: 10 }),
  },
  (t) => [uniqueIndex("ix_paciente_rut").on(t.rut)],
);

export const fuente = pgTable(
  "fuente",
  {
    id: uuid("id").primaryKey(),
    nombre: varchar("nombre", { length: 100 }).notNull(),
    /**
     * Identidad estable, derivada del nombre una sola vez. Es lo que se publica
     * y lo que se lee en la matriz de trazabilidad: un UUID no le dice nada a
     * quien mira una respuesta. La llave primaria sigue siendo `id`.
     */
    slug: varchar("slug", { length: 100 }).notNull(),
    /** Nombre largo, para leerlo fuera de una tabla. */
    etiqueta: varchar("etiqueta", { length: 150 }).notNull(),
    detalle: text("detalle").notNull(),
    salud: varchar("salud", { length: 20 }).notNull(),
    ultimaLectura: timestamp("ultima_lectura", { withTimezone: true }),
    registrosLeidos: integer("registros_leidos").notNull(),
  },
  (t) => [
    unique("fuente_nombre_key").on(t.nombre),
    uniqueIndex("ix_fuente_slug").on(t.slug),
  ],
);

export const episodio = pgTable(
  "episodio",
  {
    id: uuid("id").primaryKey(),
    pacienteId: uuid("paciente_id")
      .notNull()
      .references(() => paciente.id),
    especialidad: varchar("especialidad", { length: 200 }).notNull(),
    establecimiento: varchar("establecimiento", { length: 150 }).notNull(),
    fechaIngreso: date("fecha_ingreso").notNull(),
    esGes: boolean("es_ges").notNull(),
    plazoGesDias: integer("plazo_ges_dias"),
    fechaUltimoMovimiento: date("fecha_ultimo_movimiento").notNull(),
    estadoRuta: varchar("estado_ruta", { length: 50 }).notNull(),

    codigoDiagnostico: varchar("codigo_diagnostico", { length: 20 }),
    diagnostico: text("diagnostico"),
    sospechaDiag: text("sospecha_diag"),
    motivoResumen: text("motivo_resumen"),
    prioridad: varchar("prioridad", { length: 50 }),
    estadoRevision: varchar("estado_revision", { length: 60 }),
    origenDato: varchar("origen_dato", { length: 50 }),
    usuarioCreacion: varchar("usuario_creacion", { length: 60 }),
    fechaCreacionRegistro: date("fecha_creacion_registro"),
    usuarioUltimaModificacion: varchar("usuario_ultima_modificacion", { length: 60 }),

    /**
     * Hilo hacia la fila cruda de staging. Es una referencia logica indexada y
     * NO una FK: staging se trunca y recarga en cada corrida, y una FK real
     * haria fallar ese TRUNCATE, acoplando el ciclo de vida de la zona de
     * aterrizaje al de los datos ya normalizados.
     */
    claveMaestra: varchar("clave_maestra", { length: 400 }),
  },
  (t) => [
    index("ix_episodio_paciente_id").on(t.pacienteId),
    index("ix_episodio_especialidad").on(t.especialidad),
    index("ix_episodio_prioridad").on(t.prioridad),
    uniqueIndex("ix_episodio_clave_maestra").on(t.claveMaestra),
  ],
);

export const hito = pgTable(
  "hito",
  {
    id: uuid("id").primaryKey(),
    episodioId: uuid("episodio_id")
      .notNull()
      .references(() => episodio.id),
    tipo: varchar("tipo", { length: 50 }).notNull(),
    /**
     * `null` = el hito todavia no ocurre. Es lo que hace visible un vacio de
     * trazabilidad: un hito ausente y un hito pendiente no son lo mismo.
     */
    fecha: date("fecha"),
    /**
     * Referencia por id y no por nombre: renombrar una fuente no debe
     * huerfanizar los hitos que respalda.
     */
    fuenteId: uuid("fuente_id")
      .notNull()
      .references(() => fuente.id),
    observacion: text("observacion"),
  },
  (t) => [
    index("ix_hito_episodio_id").on(t.episodioId),
    index("ix_hito_fuente_id").on(t.fuenteId),
    // Un mismo hito reportado por la misma fuente es el mismo hito, aunque la
    // normalizacion vuelva a correr: es la clave de upsert de la ingesta.
    unique("uq_hito_episodio_tipo_fuente").on(t.episodioId, t.tipo, t.fuenteId),
  ],
);

export const corrida = pgTable(
  "corrida",
  {
    id: uuid("id").primaryKey(),
    agente: varchar("agente", { length: 30 }).notNull(),
    estado: varchar("estado", { length: 20 }).notNull(),
    sessionId: varchar("session_id", { length: 100 }),
    iniciadaEn: timestamp("iniciada_en", { withTimezone: true }).notNull(),
    terminadaEn: timestamp("terminada_en", { withTimezone: true }),
    costoUsd: doublePrecision("costo_usd"),
    error: text("error"),
  },
  (t) => [index("ix_corrida_agente").on(t.agente)],
);

/**
 * Traza persistida de una corrida.
 *
 * SSE no tiene replay: un cliente que se conecta tarde o se reconecta lee esta
 * tabla. Es tambien la fuente del stream en vivo, que consulta desde
 * `orden > n`.
 */
export const eventoCorrida = pgTable(
  "evento_corrida",
  {
    id: uuid("id").primaryKey(),
    corridaId: uuid("corrida_id")
      .notNull()
      .references(() => corrida.id),
    orden: integer("orden").notNull(),
    tipo: varchar("tipo", { length: 30 }).notNull(),
    contenido: text("contenido").notNull(),
    creadoEn: timestamp("creado_en", { withTimezone: true }).notNull(),
  },
  (t) => [index("ix_evento_corrida_corrida_id").on(t.corridaId)],
);

/**
 * Accion que un agente sugiere y que una persona debe resolver.
 *
 * `accion_propuesta` guarda lo que dijo el agente; `accion_aprobada` guarda lo
 * que finalmente autorizo la persona. Se guardan por separado para que la
 * auditoria muestre que cambio un humano.
 */
export const propuesta = pgTable(
  "propuesta",
  {
    id: uuid("id").primaryKey(),
    episodioId: uuid("episodio_id")
      .notNull()
      .references(() => episodio.id),
    corridaId: uuid("corrida_id").references(() => corrida.id),
    agente: varchar("agente", { length: 30 }).notNull(),
    motivo: text("motivo").notNull(),
    accionPropuesta: text("accion_propuesta").notNull(),
    accionAprobada: text("accion_aprobada"),
    nota: text("nota"),
    estado: varchar("estado", { length: 20 }).notNull(),
    resolutor: varchar("resolutor", { length: 100 }),
    resueltaEn: timestamp("resuelta_en", { withTimezone: true }),
  },
  (t) => [
    index("ix_propuesta_episodio_id").on(t.episodioId),
    index("ix_propuesta_estado").on(t.estado),
  ],
);

export const incidencia = pgTable(
  "incidencia",
  {
    id: uuid("id").primaryKey(),
    fuenteId: uuid("fuente_id")
      .notNull()
      .references(() => fuente.id),
    episodioId: uuid("episodio_id").references(() => episodio.id),
    corridaId: uuid("corrida_id").references(() => corrida.id),
    motivo: text("motivo").notNull(),
    estado: varchar("estado", { length: 20 }).notNull(),
  },
  (t) => [
    index("ix_incidencia_fuente_id").on(t.fuenteId),
    index("ix_incidencia_estado").on(t.estado),
  ],
);

/**
 * Zona de aterrizaje de TABLA_MAESTRA_TIPO.sql.
 *
 * Refleja el archivo sin corregir nada: los tipos son laxos a proposito.
 * Corregir aqui borraria la evidencia de que el dato venia mal. Ninguna
 * pantalla la consulta; existe para reproducir la normalizacion sin volver al
 * archivo y para responder de donde salio cada dato.
 */
export const tablaMaestraTipo = pgTable(
  "tabla_maestra_tipo",
  {
    rowId: serial("row_id").primaryKey(),

    /**
     * No es columna generada: convertir una fecha a texto depende de DateStyle
     * y Postgres rechaza expresiones no inmutables en columnas generadas. La
     * arma el cargador, unico escritor de staging.
     */
    claveNatural: text("clave_natural").notNull(),

    rutPaciente: text("rut_paciente"),
    nombrePaciente: text("nombre_paciente"),
    telefonoContacto: text("telefono_contacto"),
    codigoDiagnostico: text("codigo_diagnostico"),
    diagnostico: text("diagnostico"),
    sospechaDiag: text("sospecha_diag"),
    motivoResumen: text("motivo_resumen"),
    prioridad: text("prioridad"),
    ges: text("ges"),
    especialidadDestino: text("especialidad_destino"),
    estadoRevision: text("estado_revision"),
    fechaIngresoLista: date("fecha_ingreso_lista"),
    fechaUltimaActualizacion: date("fecha_ultima_actualizacion"),
    diasEnEspera: integer("dias_en_espera"),
    alertaVencimiento: text("alerta_vencimiento"),
    establecimientoOrigen: text("establecimiento_origen"),
    comunaPaciente: text("comuna_paciente"),
    region: text("region"),
    sexo: integer("sexo"),
    edadRango: text("edad_rango"),
    prevision: integer("prevision"),
    origenDato: text("origen_dato"),
    usuarioCreacion: text("usuario_creacion"),
    fechaCreacionRegistro: date("fecha_creacion_registro"),
    usuarioUltimaModificacion: text("usuario_ultima_modificacion"),
  },
  (t) => [uniqueIndex("ix_tabla_maestra_tipo_clave_natural").on(t.claveNatural)],
);
