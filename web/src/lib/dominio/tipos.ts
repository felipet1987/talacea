export type Riesgo = "rojo" | "ambar" | "verde";

/**
 * Identificador de una fuente de datos. Es una cadena libre y no una unión
 * cerrada porque las fuentes se conectan en tiempo de ejecución: el catálogo
 * vive en el store, no en el tipo.
 */
export type IdFuente = string;
export type TipoHito =
  | "derivacion"
  | "priorizacion"
  | "agendamiento"
  | "atencion"
  | "egreso";
export type EstadoPropuesta = "pendiente" | "aprobada" | "rechazada";
export type NombreAgente = "contralor" | "recolector";
export type EstadoIncidencia = "abierta" | "resuelta";

/** Umbral, en días, bajo el cual un episodio GES por vencer se considera rojo. */
export const DIAS_GES_POR_VENCER = 5;
/** Umbral, en días, sobre el cual un episodio sin movimiento se considera ámbar. */
export const DIAS_SIN_MOVIMIENTO = 30;

/**
 * Días de espera sobre los cuales un caso se considera crítico.
 *
 * Es un umbral global y no uno por especialidad: esperar un año en Dermatología
 * y en Oncología no es lo mismo, pero hoy ninguna fuente dice qué plazo le toca
 * a cada una, y suponerlo sería inventar un dato normativo sin origen.
 */
export const DIAS_ESPERA_CRITICA = 365;

export const HITOS: readonly TipoHito[] = [
  "derivacion",
  "priorizacion",
  "agendamiento",
  "atencion",
  "egreso",
];

export const ETIQUETA_HITO: Record<TipoHito, string> = {
  derivacion: "Derivación",
  priorizacion: "Priorización",
  agendamiento: "Agendamiento",
  atencion: "Atención",
  egreso: "Egreso",
};

export interface Paciente {
  id: string;
  nombre: string;
  /** Número de RUT sin dígito verificador; el DV se calcula al presentar. */
  rut: number;
  edad: number;
  prevision: string;
}

export interface Hito {
  id: string;
  episodioId: string;
  tipo: TipoHito;
  /** `null` cuando el hito todavía no ocurrió. */
  fecha: string | null;
  /** Fuentes que respaldan este hito. Vacío significa vacío de trazabilidad. */
  fuentes: IdFuente[];
  /** `true` cuando dos fuentes reportan datos que no coinciden. */
  inconsistente: boolean;
  observacion: string | null;
}

export interface Episodio {
  id: string;
  pacienteId: string;
  especialidad: string;
  establecimiento: string;
  fechaIngreso: string;
  fechaUltimoMovimiento: string;
  esGes: boolean;
  /** Plazo GES en días. `null` cuando el episodio no es GES. */
  plazoGesDias: number | null;
  hitos: Hito[];
}

export interface Propuesta {
  id: string;
  episodioId: string;
  agente: NombreAgente;
  /** Por qué el agente levanta el caso. */
  motivo: string;
  /** Lo que propuso el agente. Nunca se modifica. */
  accionPropuesta: string;
  /** Lo que finalmente se aprobó. `null` mientras está pendiente. */
  accionAprobada: string | null;
  estado: EstadoPropuesta;
  resolutor: string | null;
  fechaResolucion: string | null;
  nota: string | null;
}

export interface Fuente {
  id: IdFuente;
  /** Nombre corto, para encabezados de tabla donde el espacio es escaso. */
  nombre: string;
  /** Nombre completo, para leerlo fuera de una tabla. */
  etiqueta: string;
  salud: Riesgo;
  /** Minutos desde la última lectura. `null` si nunca se ha leído de ella. */
  ultimaLecturaMin: number | null;
  registros: number;
  detalle: string;
}

export interface Incidencia {
  id: string;
  fuenteId: IdFuente;
  episodioId: string;
  motivo: string;
  estado: EstadoIncidencia;
}

export interface EstadoGes {
  aplica: boolean;
  /** Día actual dentro del plazo GES. `0` si no aplica. */
  diaActual: number;
  plazo: number;
  vencido: boolean;
}

export type DecisionInterconsulta = "aceptada" | "rechazada" | "escalada";
export type EstadoInterconsulta = "pendiente" | "revisada";
export type Urgencia = "urgente" | "semi-urgente" | "no-urgente";

/**
 * Por qué se deriva la interconsulta.
 *
 * Una interconsulta no es siempre por sospecha de cáncer: el modelo puntúa la
 * probabilidad de la condición sospechada, sea cual sea, y el motivo es el que
 * dice cuál. Sin esta dimensión, la cola mezclaría poblaciones clínicas
 * distintas bajo un mismo puntaje y no habría forma de leer si el modelo se
 * desvía en una y no en otra.
 */
export type MotivoDerivacion =
  | "cancer"
  | "cardiovascular"
  | "respiratorio"
  | "salud-mental"
  | "musculoesqueletico";

export const ETIQUETA_MOTIVO: Record<MotivoDerivacion, string> = {
  cancer: "Sospecha de cáncer",
  cardiovascular: "Cardiovascular",
  respiratorio: "Respiratorio",
  "salud-mental": "Salud mental",
  musculoesqueletico: "Musculoesquelético",
};

/** Tasa de rechazo médico sobre la cual se sospecha desviación del modelo. */
export const UMBRAL_DESVIACION = 0.2;

export const ETIQUETA_DECISION: Record<DecisionInterconsulta, string> = {
  aceptada: "Aceptada",
  rechazada: "Rechazada",
  escalada: "Escalada",
};

export const ETIQUETA_URGENCIA: Record<Urgencia, string> = {
  urgente: "Urgente",
  "semi-urgente": "Semi-urgente",
  "no-urgente": "No urgente",
};

/** Contribución de una variable a la predicción. El signo es la dirección. */
export interface FactorShap {
  variable: string;
  peso: number;
}

export interface PrediccionModelo {
  /** Probabilidad de la condición sospechada, entre 0 y 1. */
  probabilidadSospecha: number;
  urgencia: Urgencia;
  diagnosticos: Array<{ nombre: string; probabilidad: number }>;
  factores: FactorShap[];
}

export interface Interconsulta {
  id: string;
  pacienteId: string;
  /** Por qué se deriva: es lo que da sentido al puntaje del modelo. */
  motivo: MotivoDerivacion;
  motivoConsulta: string;
  comorbilidades: string;
  laboratorio: {
    hemoglobina: number;
    leucocitos: number;
    creatinina: number;
  };
  /**
   * Datos del episodio que se creará al aceptar. Viven aquí porque sin ellos
   * no se puede construir un `Episodio` válido en ese momento.
   *
   * No hay `plazoGesDias`: el episodio nace sin plazo GES y se asigna después.
   * Declararlo aquí sería inventar un dato normativo que la interconsulta no
   * trae de ninguna fuente.
   */
  especialidad: string;
  establecimiento: string;
  prediccion: PrediccionModelo;
  estado: EstadoInterconsulta;
  decision: DecisionInterconsulta | null;
  fechaIngreso: string;
  fechaRevision: string | null;
  justificacion: string | null;
  /** Episodio generado al aceptar. `null` mientras no se acepte. */
  episodioId: string | null;
}

/**
 * Propiedades del modelo, no de su uso. Los contadores de decisiones no viven
 * aquí: se derivan de las interconsultas revisadas.
 */
export interface MetricasModelo {
  aucRoc: number;
  sensibilidad: number;
  especificidad: number;
  ultimoReentrenamiento: string;
  proximoReentrenamiento: string;
}

export type OrigenAuditoria = "propuesta" | "interconsulta";

/**
 * Asiento de la bitácora: qué pasó, cuándo y quién lo hizo. El detalle propio
 * de cada origen no se aplana aquí; se lee del objeto que `referenciaId`
 * apunta, para que la fila de propuesta no pierda lo que hoy muestra.
 */
export interface RegistroAuditoria {
  id: string;
  /** Fecha en formato YYYY-MM-DD. */
  fecha: string;
  origen: OrigenAuditoria;
  /** Id de la propuesta o de la interconsulta que originó el registro. */
  referenciaId: string;
  accion: string;
  autor: string;
  detalle: string;
}
