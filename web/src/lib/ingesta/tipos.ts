/**
 * Formas que viajan entre las piezas de la ingesta.
 *
 * Las fechas son cadenas `YYYY-MM-DD`, que es lo que devuelven las columnas
 * `date` de Drizzle. Comparar esas cadenas lexicograficamente da el mismo orden
 * que comparar fechas, y evita la clase entera de errores de zona horaria que
 * aparece al convertirlas.
 */

/** Una fila de staging, con los tipos ya convertidos por el driver. */
export interface FilaMaestra {
  /** NOT NULL en staging: el cargador es su unico escritor y siempre la puebla. */
  claveNatural: string;
  rutPaciente: string | null;
  nombrePaciente: string | null;
  telefonoContacto: string | null;
  codigoDiagnostico: string | null;
  diagnostico: string | null;
  sospechaDiag: string | null;
  motivoResumen: string | null;
  prioridad: string | null;
  ges: string | null;
  especialidadDestino: string | null;
  estadoRevision: string | null;
  fechaIngresoLista: string | null;
  fechaUltimaActualizacion: string | null;
  diasEnEspera: number | null;
  alertaVencimiento: string | null;
  establecimientoOrigen: string | null;
  comunaPaciente: string | null;
  region: string | null;
  sexo: number | null;
  edadRango: string | null;
  prevision: number | null;
  origenDato: string | null;
  usuarioCreacion: string | null;
  fechaCreacionRegistro: string | null;
  usuarioUltimaModificacion: string | null;
}

export interface PacienteNormalizado {
  rut: string;
  nombre: string;
  edadRango: string;
  prevision: string | null;
  telefono: string | null;
  comuna: string | null;
  region: string | null;
  sexo: string | null;
}

export interface EpisodioNormalizado {
  claveMaestra: string;
  especialidad: string;
  establecimiento: string;
  fechaIngreso: string;
  fechaUltimoMovimiento: string;
  esGes: boolean;
  plazoGesDias: number | null;
  estadoRuta: string;
  codigoDiagnostico: string | null;
  diagnostico: string | null;
  sospechaDiag: string | null;
  motivoResumen: string | null;
  prioridad: string | null;
  estadoRevision: string | null;
  origenDato: string | null;
  usuarioCreacion: string | null;
  fechaCreacionRegistro: string | null;
  usuarioUltimaModificacion: string | null;
}

export interface HitoNormalizado {
  tipo: string;
  fecha: string;
  /** Slug de la fuente que respalda el hito. La ingesta lo traduce a id. */
  fuente: string;
  observacion: string | null;
}

export interface Normalizado {
  paciente: PacienteNormalizado;
  episodio: EpisodioNormalizado;
  hitos: HitoNormalizado[];
}

/** Una fila que no se puede normalizar. Genera incidencia, no excepcion. */
export interface FilaInvalida {
  claveNatural: string;
  motivo: string;
}

export function esFilaInvalida(
  resultado: Normalizado | FilaInvalida,
): resultado is FilaInvalida {
  return "motivo" in resultado;
}
