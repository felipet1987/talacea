import { z } from "zod";

/**
 * Los esquemas del contrato entre `web` y `api`, y la única declaración de sus
 * tipos: el resto los deriva con `z.infer`. Declararlos dos veces —una como
 * interfaz y otra como esquema— hace que se separen en el primer cambio, que
 * es justo lo que este borde existe para impedir.
 *
 * La forma normativa vive en `api/docs/contrato-web-api.md` y su verificación
 * mecánica en `api/docs/openapi.json`.
 */

export const esquemaRiesgo = z.enum(["rojo", "ambar", "verde"]);

export const esquemaPaciente = z.object({
  id: z.string(),
  nombre: z.string(),
  /** Canónico si es un RUT chileno; tal cual si es un token anonimizado. */
  rut: z.string(),
  /** Tramo etario. Es texto y no admite aritmética. */
  edadRango: z.string(),
  prevision: z.string().nullable(),
});

export const esquemaEstadoGes = z.object({
  aplica: z.boolean(),
  /** `null` cuando el episodio no es GES. Nunca `0`: el día 0 es válido. */
  diaActual: z.number().nullable(),
  plazo: z.number().nullable(),
  vencido: z.boolean(),
});

export const esquemaEpisodio = z.object({
  id: z.string(),
  paciente: esquemaPaciente,
  especialidad: z.string(),
  establecimiento: z.string(),
  fechaIngreso: z.string(),
  fechaUltimoMovimiento: z.string(),
  esGes: z.boolean(),
  plazoGesDias: z.number().nullable(),
  diasEspera: z.number(),
  diasSinMovimiento: z.number(),
  riesgo: esquemaRiesgo,
  ges: esquemaEstadoGes,
  estadoRuta: z.string(),
  /** Derivado de `estadoRuta`: un episodio egresado ya no espera. */
  cerrado: z.boolean(),
});

export const esquemaCobertura = z.object({
  tipo: z.string(),
  /** `null` = el hito todavía no ocurre. */
  fecha: z.string().nullable(),
  /** Slugs de las fuentes que respaldan el hito. */
  fuentes: z.array(z.string()),
  inconsistente: z.boolean(),
  observacion: z.string().nullable(),
});

export const esquemaPropuesta = z.object({
  id: z.string(),
  episodioId: z.string(),
  agente: z.enum(["contralor", "recolector"]),
  motivo: z.string(),
  accionPropuesta: z.string(),
  accionAprobada: z.string().nullable(),
  nota: z.string().nullable(),
  estado: z.enum(["pendiente", "aprobada", "rechazada"]),
  resolutor: z.string().nullable(),
  resueltaEn: z.string().nullable(),
});

export const esquemaEpisodioFicha = esquemaEpisodio.extend({
  cobertura: z.array(esquemaCobertura),
  propuestas: z.array(esquemaPropuesta),
});

export const esquemaFicha = z.object({
  paciente: esquemaPaciente,
  episodios: z.array(esquemaEpisodioFicha),
});

export const esquemaItemCola = z.object({
  episodio: esquemaEpisodio,
  propuestas: z.array(esquemaPropuesta),
});

export const esquemaResumenEspecialidad = z.object({
  nombre: z.string(),
  /** Excluye los egresados. */
  enEspera: z.number(),
  cerrados: z.number(),
  rojos: z.number(),
});

export const esquemaListas = z.object({
  especialidades: z.array(esquemaResumenEspecialidad),
  items: z.array(esquemaEpisodio),
});

export const esquemaPuntoFlujo = z.object({
  mes: z.string(),
  ingresos: z.number(),
  agendamientos: z.number(),
  egresos: z.number(),
  /** Las tres fronteras del diagrama acumulado, anidadas de mayor a menor. */
  ingresosAcumulados: z.number(),
  agendadosAcumulados: z.number(),
  egresosAcumulados: z.number(),
});

export const esquemaMetricas = z.object({
  enEspera: z.number(),
  fueraDePlazo: z.number(),
  sinMovimiento: z.number(),
  /** Porcentaje promedio de cobertura, no un conteo. */
  trazabilidadOk: z.number(),
  propuestasPendientes: z.number(),
  /**
   * Opcional a propósito: la API todavía no publica esta serie, y exigirla
   * haría fallar la validación del contrato contra el backend real. Cuando
   * falta, la pantalla explica que no hay flujo que dibujar en vez de mostrar
   * un gráfico vacío.
   */
  flujoMensual: z.array(esquemaPuntoFlujo).optional(),
});

export const esquemaFuente = z.object({
  id: z.string(),
  nombre: z.string(),
  /** Identidad estable: es lo que referencian hitos e incidencias. */
  slug: z.string(),
  etiqueta: z.string(),
  detalle: z.string(),
  salud: esquemaRiesgo,
  /** Instante absoluto: el «hace N minutos» lo deriva la presentación. */
  ultimaLectura: z.string().nullable(),
  registrosLeidos: z.number(),
});

export const esquemaIncidencia = z.object({
  id: z.string(),
  fuenteId: z.string(),
  fuenteSlug: z.string(),
  /** `null` cuando el registro nunca llegó a ser episodio. */
  episodioId: z.string().nullable(),
  motivo: z.string(),
  estado: z.enum(["abierta", "resuelta"]),
});

export type Riesgo = z.infer<typeof esquemaRiesgo>;
export type Paciente = z.infer<typeof esquemaPaciente>;
export type EstadoGes = z.infer<typeof esquemaEstadoGes>;
export type Episodio = z.infer<typeof esquemaEpisodio>;
export type Cobertura = z.infer<typeof esquemaCobertura>;
export type Propuesta = z.infer<typeof esquemaPropuesta>;
export type EpisodioFicha = z.infer<typeof esquemaEpisodioFicha>;
export type Ficha = z.infer<typeof esquemaFicha>;
export type ItemCola = z.infer<typeof esquemaItemCola>;
export type ResumenEspecialidad = z.infer<typeof esquemaResumenEspecialidad>;
export type Listas = z.infer<typeof esquemaListas>;
export type PuntoFlujo = z.infer<typeof esquemaPuntoFlujo>;
export type Metricas = z.infer<typeof esquemaMetricas>;
export type Fuente = z.infer<typeof esquemaFuente>;
export type Incidencia = z.infer<typeof esquemaIncidencia>;
