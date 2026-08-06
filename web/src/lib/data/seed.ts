import { fechaRelativa } from "@/lib/fecha";
import type {
  DecisionInterconsulta,
  Episodio,
  FactorShap,
  Fuente,
  Hito,
  Incidencia,
  IdFuente,
  Interconsulta,
  MetricasModelo,
  MotivoDerivacion,
  Paciente,
  Propuesta,
  RegistroAuditoria,
  TipoHito,
  Urgencia,
} from "@/lib/dominio/tipos";

/** Quién revisa las interconsultas. En un sistema real vendría de la sesión. */
export const MEDICO_CONTRALOR = "Médico contralor (Oncología)";

export interface DatosSeed {
  pacientes: Paciente[];
  episodios: Episodio[];
  propuestas: Propuesta[];
  fuentes: Fuente[];
  incidencias: Incidencia[];
  auditoria: RegistroAuditoria[];
  interconsultas: Interconsulta[];
  metricasModelo: MetricasModelo;
}

const PACIENTES: Omit<Paciente, "id">[] = [
  { nombre: "María Soledad González Rojas", rut: 12345678, edad: 67, prevision: "FONASA B" },
  { nombre: "Juan Carlos Pérez Muñoz", rut: 9876543, edad: 54, prevision: "FONASA A" },
  { nombre: "Rosa Elena Contreras Silva", rut: 15234891, edad: 72, prevision: "FONASA C" },
  { nombre: "Luis Alberto Fuentes Vera", rut: 8123456, edad: 61, prevision: "FONASA B" },
  { nombre: "Carmen Gloria Aravena Díaz", rut: 17456123, edad: 45, prevision: "FONASA D" },
  { nombre: "Pedro Antonio Sepúlveda Lara", rut: 11987654, edad: 58, prevision: "FONASA B" },
  { nombre: "Ana Luisa Morales Tapia", rut: 16234567, edad: 39, prevision: "FONASA C" },
  { nombre: "Jorge Enrique Cárdenas Soto", rut: 7654321, edad: 70, prevision: "FONASA A" },
  { nombre: "Patricia Andrea Núñez Bravo", rut: 14567890, edad: 49, prevision: "FONASA B" },
  { nombre: "Manuel Ignacio Riquelme Paz", rut: 13456789, edad: 63, prevision: "FONASA C" },
  { nombre: "Elena Beatriz Salazar Ortiz", rut: 18765432, edad: 34, prevision: "FONASA D" },
  { nombre: "Ricardo Andrés Valdés Moya", rut: 10234567, edad: 66, prevision: "FONASA B" },
  // Los cuatro últimos son los de las interconsultas pendientes. Se agregan al
  // final y no al principio: la asignación de episodios usa el índice, así que
  // insertarlos antes correría todos los casos existentes.
  { nombre: "Sergio Iván Moraga Tapia", rut: 9345612, edad: 58, prevision: "FONASA B" },
  { nombre: "Marcela Andrea Godoy Reyes", rut: 16789234, edad: 42, prevision: "FONASA C" },
  { nombre: "Raúl Vicente Espinoza Muñoz", rut: 6234891, edad: 71, prevision: "FONASA A" },
  { nombre: "Daniela Paz Herrera Campos", rut: 19234567, edad: 29, prevision: "FONASA D" },
];

const ESTABLECIMIENTOS = [
  "Hospital Regional",
  "Hospital B",
  "CESFAM Norte",
  "Hospital del Salvador",
];

/**
 * Cada plantilla fija el perfil de un episodio. `diasIngreso` y
 * `diasUltimoMovimiento` son días hacia atrás desde hoy, de modo que el riesgo
 * resultante sea el que dice `riesgoEsperado` (verificado por los tests).
 */
interface PlantillaEpisodio {
  especialidad: string;
  diasIngreso: number;
  diasUltimoMovimiento: number;
  /** Hitos alcanzados, con las fuentes que los respaldan. */
  hitos: Array<{
    tipo: TipoHito;
    diasAtras: number | null;
    fuentes: IdFuente[];
    inconsistente?: boolean;
    observacion?: string;
  }>;
}

const PLANTILLAS: PlantillaEpisodio[] = [
  // Rojo: espera crítica, con vacío en agendamiento.
  {
    especialidad: "Traumatología",
    // Espera de más de dos años: con el umbral en 365 días, el seed necesita
    // casos críticos por espera acumulada y no por un plazo normativo que ya no existe.
    diasIngreso: 820,
    diasUltimoMovimiento: 42,
    hitos: [
      { tipo: "derivacion", diasAtras: 820, fuentes: ["SIGTE", "HIS"] },
      { tipo: "priorizacion", diasAtras: 800, fuentes: ["SIGTE"] },
      { tipo: "agendamiento", diasAtras: null, fuentes: [] },
    ],
  },
  // Rojo: espera crítica con fechas inconsistentes entre fuentes.
  {
    especialidad: "Neurocirugía",
    // Espera de más de dos años: con el umbral en 365 días, el seed necesita
    // casos críticos por espera acumulada y no por un plazo normativo que ya no existe.
    diasIngreso: 1100,
    diasUltimoMovimiento: 12,
    hitos: [
      { tipo: "derivacion", diasAtras: 1100, fuentes: ["HIS", "SIGTE"] },
      { tipo: "priorizacion", diasAtras: 1080, fuentes: ["HIS"] },
      {
        tipo: "agendamiento",
        diasAtras: 40,
        fuentes: ["HIS", "EXCEL_SOME"],
        inconsistente: true,
        observacion: "HIS y la planilla SOME reportan fechas distintas",
      },
    ],
  },
  // Verde: urgencia oncológica sin agendamiento, pero recién derivada. El
  // criterio mira la espera acumulada, no la gravedad clínica del caso.
  {
    especialidad: "Hematología",
    diasIngreso: 27,
    diasUltimoMovimiento: 5,
    hitos: [
      { tipo: "derivacion", diasAtras: 27, fuentes: ["HIS"] },
      { tipo: "priorizacion", diasAtras: 20, fuentes: ["HIS", "SIGTE"] },
    ],
  },
  // Ámbar: sin movimiento hace 42 días.
  {
    especialidad: "Oftalmología",
    diasIngreso: 210,
    diasUltimoMovimiento: 42,
    hitos: [
      { tipo: "derivacion", diasAtras: 210, fuentes: ["SIGTE"] },
      { tipo: "priorizacion", diasAtras: 190, fuentes: ["SIGTE", "HIS"] },
      { tipo: "agendamiento", diasAtras: 42, fuentes: ["EXCEL_SOME"] },
    ],
  },
  // Rojo: espera muy larga, con un solo respaldo documental.
  {
    especialidad: "Urología",
    // Seis años de espera: la disparidad entre especialidades es el fenómeno
    // que el tablero existe para hacer visible, y con 480 días no se veía.
    diasIngreso: 2190,
    diasUltimoMovimiento: 65,
    hitos: [
      { tipo: "derivacion", diasAtras: 2190, fuentes: ["PDF"] },
      { tipo: "priorizacion", diasAtras: 2100, fuentes: ["SIGTE"] },
    ],
  },
  // Rojo: espera muy larga, con duplicado detectado.
  {
    especialidad: "Cirugía General",
    diasIngreso: 1460,
    diasUltimoMovimiento: 38,
    hitos: [
      { tipo: "derivacion", diasAtras: 1460, fuentes: ["HIS", "EXCEL_SOME"] },
      { tipo: "priorizacion", diasAtras: 1400, fuentes: ["HIS"] },
    ],
  },
  // Verde: recién ingresado y en movimiento.
  {
    especialidad: "Cardiología",
    diasIngreso: 18,
    diasUltimoMovimiento: 3,
    hitos: [
      { tipo: "derivacion", diasAtras: 18, fuentes: ["HIS", "SIGTE"] },
      { tipo: "priorizacion", diasAtras: 10, fuentes: ["SIGTE"] },
      { tipo: "agendamiento", diasAtras: 3, fuentes: ["HIS"] },
    ],
  },
  // Verde: ruta completa hasta el egreso, después de una espera larguísima.
  //
  // Es el caso que obliga a distinguir «cuánto lleva» de «cuánto esperó»:
  // ingresó hace más de cuatro años, se atendió hace siete meses y egresó poco
  // después. `diasEspera` sigue creciendo desde el ingreso, así que sin este
  // episodio en el seed ninguna pantalla mostraría lo que pasa cuando un
  // egresado supera el umbral crítico. El egreso queda además muy por encima
  // del umbral de movimiento, para que se vea que un caso cerrado no puede
  // contarse como «sin movimiento».
  {
    especialidad: "Nefrología",
    diasIngreso: 1500,
    diasUltimoMovimiento: 200,
    hitos: [
      { tipo: "derivacion", diasAtras: 1500, fuentes: ["HIS", "SIGTE"] },
      { tipo: "priorizacion", diasAtras: 1440, fuentes: ["SIGTE"] },
      { tipo: "agendamiento", diasAtras: 260, fuentes: ["HIS", "EXCEL_SOME"] },
      { tipo: "atencion", diasAtras: 210, fuentes: ["HIS"] },
      { tipo: "egreso", diasAtras: 200, fuentes: ["HIS", "PDF"] },
    ],
  },
  // Verde: en espera de hora, todo al día.
  {
    especialidad: "Oftalmología",
    diasIngreso: 55,
    diasUltimoMovimiento: 9,
    hitos: [
      { tipo: "derivacion", diasAtras: 55, fuentes: ["SIGTE"] },
      { tipo: "priorizacion", diasAtras: 40, fuentes: ["SIGTE", "HIS"] },
      { tipo: "agendamiento", diasAtras: 9, fuentes: ["EXCEL_SOME"] },
    ],
  },
  // Verde: traumatología recién ingresada y con movimiento.
  {
    especialidad: "Traumatología",
    diasIngreso: 30,
    diasUltimoMovimiento: 4,
    hitos: [
      { tipo: "derivacion", diasAtras: 30, fuentes: ["HIS"] },
      { tipo: "priorizacion", diasAtras: 12, fuentes: ["HIS", "SIGTE"] },
    ],
  },
  // Ámbar: informe en PDF ilegible, sin respaldo estructurado.
  {
    especialidad: "Cirugía Vascular",
    diasIngreso: 260,
    diasUltimoMovimiento: 50,
    hitos: [
      { tipo: "derivacion", diasAtras: 260, fuentes: ["PDF"] },
      { tipo: "priorizacion", diasAtras: null, fuentes: [] },
    ],
  },
  // Verde: urgencia obstétrica sin agendamiento, pero recién derivada.
  {
    especialidad: "Obstetricia",
    diasIngreso: 26,
    diasUltimoMovimiento: 8,
    hitos: [
      { tipo: "derivacion", diasAtras: 26, fuentes: ["HIS", "SIGTE"] },
      { tipo: "priorizacion", diasAtras: 22, fuentes: ["HIS"] },
    ],
  },
];

/** Propuestas del Contralor, indexadas por el episodio al que se refieren. */
const PROPUESTAS_PENDIENTES: Array<{
  indice: number;
  motivo: string;
  accion: string;
}> = [
  { indice: 0, motivo: "Más de dos años de espera y sin hora agendada", accion: "Agendar en Hospital B · asignar a médico responsable" },
  { indice: 1, motivo: "Espera sobre el umbral crítico y fechas inconsistentes entre HIS y SOME", accion: "Escalar a jefatura de servicio · resolver discrepancia de fecha" },
  { indice: 2, motivo: "Urgencia oncológica sin agendamiento a los 27 días de espera", accion: "Agendar dentro de la semana en Hospital Regional" },
  { indice: 3, motivo: "42 días sin movimiento tras el agendamiento", accion: "Confirmar hora con el paciente · registrar contacto" },
  { indice: 4, motivo: "Seis años de espera con un solo respaldo documental", accion: "Solicitar antecedentes al establecimiento de origen" },
  { indice: 5, motivo: "Cuatro años de espera sin gestión registrada desde la priorización", accion: "Reevaluar prioridad con el equipo quirúrgico" },
  { indice: 10, motivo: "Informe en PDF ilegible: la priorización no se pudo registrar", accion: "Solicitar reenvío del informe · priorizar manualmente" },
  { indice: 11, motivo: "Urgencia obstétrica sin agendamiento a los 26 días de espera", accion: "Agendar control con matrona esta semana" },
];

/** Propuestas ya resueltas, para que el registro de auditoría no nazca vacío. */
const PROPUESTAS_RESUELTAS: Array<{
  indice: number;
  motivo: string;
  accion: string;
  accionAprobada: string | null;
  estado: "aprobada" | "rechazada";
  diasAtras: number;
  nota: string | null;
}> = [
  {
    indice: 6,
    motivo: "Hora agendada sin confirmación del paciente",
    accion: "Confirmar asistencia por teléfono",
    accionAprobada: "Confirmar asistencia por teléfono",
    estado: "aprobada",
    diasAtras: 8,
    nota: null,
  },
  {
    indice: 7,
    motivo: "Episodio con ruta completa: cerrar seguimiento",
    accion: "Cerrar episodio",
    accionAprobada: "Cerrar episodio y notificar al CESFAM de origen",
    estado: "aprobada",
    // Después del egreso del episodio 8, que ocurrió hace 200 días: una
    // propuesta de cierre no puede resolverse antes de que el caso cierre.
    diasAtras: 195,
    nota: "Se agrega la notificación al CESFAM, que la propuesta no contemplaba.",
  },
  {
    indice: 8,
    motivo: "Sugerencia de reagendar por baja asistencia histórica",
    accion: "Reagendar en horario de tarde",
    accionAprobada: null,
    estado: "rechazada",
    diasAtras: 3,
    nota: "El paciente ya confirmó la hora de la mañana.",
  },
];

/** El `id` es el mismo que los hitos usan para referenciar su respaldo. */
const FUENTES_SEED: Fuente[] = [
  { id: "HIS", nombre: "HIS", etiqueta: "HIS · ficha clínica", salud: "verde", ultimaLecturaMin: 4, registros: 1204, detalle: "Lectura completa sin errores" },
  { id: "SIGTE", nombre: "SIGTE", etiqueta: "SIGTE / RNLE", salud: "verde", ultimaLecturaMin: 22, registros: 318, detalle: "Lectura completa sin errores" },
  { id: "EXCEL_SOME", nombre: "Excel", etiqueta: "Correo + Excel SOME", salud: "ambar", ultimaLecturaMin: 95, registros: 87, detalle: "3 planillas con columnas nuevas" },
  { id: "PDF", nombre: "PDF", etiqueta: "PDF escaneados", salud: "rojo", ultimaLecturaMin: 180, registros: 42, detalle: "17 documentos ilegibles" },
];

const INCIDENCIAS_SEED: Array<{ fuente: IdFuente; indice: number; motivo: string }> = [
  { fuente: "EXCEL_SOME", indice: 5, motivo: "RUT no coincide con el registro del HIS" },
  { fuente: "EXCEL_SOME", indice: 5, motivo: "Posible duplicado" },
  { fuente: "PDF", indice: 10, motivo: "Fecha ilegible en el informe escaneado" },
  { fuente: "PDF", indice: 4, motivo: "Documento sin RUT legible" },
  { fuente: "HIS", indice: 1, motivo: "Fecha de agendamiento distinta entre fuentes" },
];

const METRICAS_MODELO: MetricasModelo = {
  aucRoc: 0.782,
  sensibilidad: 0.85,
  especificidad: 0.71,
  ultimoReentrenamiento: "28-07-2026",
  proximoReentrenamiento: "28-08-2026",
};

/**
 * Interconsultas ya revisadas, ligadas por índice a los episodios existentes.
 * El reparto —ocho aceptadas, dos rechazadas, dos escaladas— deja la tasa de
 * rechazo en 2/12, justo bajo el umbral de 20%: al rechazar una recomendación
 * más desde la pantalla, pasa a 3/13 y la alerta de desviación aparece.
 */
const INTERCONSULTAS_REVISADAS: Array<{
  indice: number;
  motivoDerivacion: MotivoDerivacion;
  motivo: string;
  comorbilidades: string;
  probabilidad: number;
  decision: DecisionInterconsulta;
  diasIngreso: number;
  diasRevision: number;
  justificacion: string | null;
}> = [
  { indice: 0, motivoDerivacion: "cancer", motivo: "Nódulo mamario palpable de 2 cm", comorbilidades: "Hipertensión arterial", probabilidad: 0.81, decision: "aceptada", diasIngreso: 826, diasRevision: 825, justificacion: null },
  { indice: 1, motivoDerivacion: "cancer", motivo: "Rectorragia intermitente, 8 semanas", comorbilidades: "Diabetes mellitus tipo 2", probabilidad: 0.74, decision: "aceptada", diasIngreso: 1106, diasRevision: 1105, justificacion: null },
  { indice: 2, motivoDerivacion: "cancer", motivo: "Disfagia progresiva a sólidos", comorbilidades: "Reflujo gastroesofágico", probabilidad: 0.69, decision: "aceptada", diasIngreso: 32, diasRevision: 31, justificacion: null },
  { indice: 3, motivoDerivacion: "cancer", motivo: "Lesión pigmentada de bordes irregulares", comorbilidades: "Ninguna", probabilidad: 0.66, decision: "aceptada", diasIngreso: 58, diasRevision: 57, justificacion: null },
  { indice: 4, motivoDerivacion: "cancer", motivo: "Adenopatía cervical persistente, 6 semanas", comorbilidades: "Ex fumador", probabilidad: 0.71, decision: "aceptada", diasIngreso: 2200, diasRevision: 2199, justificacion: null },
  { indice: 5, motivoDerivacion: "cancer", motivo: "Hematuria macroscópica sin dolor", comorbilidades: "Hipertensión arterial", probabilidad: 0.77, decision: "aceptada", diasIngreso: 1470, diasRevision: 1469, justificacion: null },
  { indice: 6, motivoDerivacion: "cancer", motivo: "Tos con expectoración hemoptoica", comorbilidades: "EPOC", probabilidad: 0.63, decision: "aceptada", diasIngreso: 40, diasRevision: 39, justificacion: null },
  { indice: 7, motivoDerivacion: "cancer", motivo: "Masa abdominal palpable en hipocondrio derecho", comorbilidades: "Obesidad", probabilidad: 0.79, decision: "aceptada", diasIngreso: 1510, diasRevision: 1509, justificacion: null },
  { indice: 8, motivoDerivacion: "cancer", motivo: "Cefalea matinal de dos semanas", comorbilidades: "Migraña conocida", probabilidad: 0.44, decision: "rechazada", diasIngreso: 20, diasRevision: 19, justificacion: "Patrón compatible con la migraña que la paciente ya tiene en control. Se indica seguimiento en atención primaria." },
  { indice: 9, motivoDerivacion: "cancer", motivo: "Baja de peso de 3 kg en seis meses", comorbilidades: "Hipotiroidismo", probabilidad: 0.47, decision: "rechazada", diasIngreso: 26, diasRevision: 25, justificacion: "La baja de peso se explica por el ajuste reciente de levotiroxina." },
  { indice: 10, motivoDerivacion: "cancer", motivo: "Dolor lumbar con antecedente oncológico familiar", comorbilidades: "Artrosis", probabilidad: 0.55, decision: "escalada", diasIngreso: 14, diasRevision: 13, justificacion: "Escalada para segunda opinión: el antecedente familiar no está documentado." },
  { indice: 11, motivoDerivacion: "cancer", motivo: "Prurito persistente sin lesión cutánea", comorbilidades: "Insuficiencia renal crónica", probabilidad: 0.52, decision: "escalada", diasIngreso: 18, diasRevision: 17, justificacion: "Escalada para segunda opinión: conviene descartar causa renal antes de derivar." },
];

/** Las tres del prototipo más una cuarta de puntaje bajo. */
const INTERCONSULTAS_PENDIENTES: Array<{
  /** Índice dentro de los cuatro pacientes agregados al final del catálogo. */
  pacienteExtra: number;
  motivoDerivacion: MotivoDerivacion;
  motivo: string;
  comorbilidades: string;
  laboratorio: { hemoglobina: number; leucocitos: number; creatinina: number };
  especialidad: string;
  probabilidad: number;
  urgencia: Urgencia;
  diagnosticos: Array<{ nombre: string; probabilidad: number }>;
  factores: FactorShap[];
  diasIngreso: number;
}> = [
  {
    pacienteExtra: 0,
    motivoDerivacion: "cancer",
    motivo: "Hematuria persistente, 6 semanas",
    comorbilidades: "Hipertensión arterial, diabetes mellitus tipo 2",
    laboratorio: { hemoglobina: 9.8, leucocitos: 7.2, creatinina: 1.8 },
    especialidad: "Urología",
    probabilidad: 0.72,
    urgencia: "urgente",
    diagnosticos: [
      { nombre: "Cáncer de vejiga", probabilidad: 0.65 },
      { nombre: "Cáncer renal", probabilidad: 0.18 },
      { nombre: "Infección del tracto urinario", probabilidad: 0.17 },
    ],
    factores: [
      { variable: "Hematuria", peso: 0.35 },
      { variable: "Edad 58 años", peso: 0.18 },
      { variable: "Hemoglobina baja", peso: 0.15 },
      { variable: "Creatinina elevada", peso: 0.04 },
    ],
    diasIngreso: 4,
  },
  {
    pacienteExtra: 1,
    motivoDerivacion: "respiratorio",
    motivo: "Tos seca persistente, 4 semanas, no fumadora",
    comorbilidades: "Ninguna",
    laboratorio: { hemoglobina: 13.2, leucocitos: 6.8, creatinina: 0.9 },
    especialidad: "Broncopulmonar",
    // 0,45 y no el 0,38 del prototipo: con aquel valor las cuatro pendientes
    // quedaban dos en rojo y dos en verde, y la cola nunca mostraba el nivel
    // ámbar. Sigue siendo el caso semi-urgente, ahora dentro de su banda.
    probabilidad: 0.45,
    urgencia: "semi-urgente",
    diagnosticos: [
      { nombre: "Tos post-viral", probabilidad: 0.42 },
      { nombre: "Asma", probabilidad: 0.35 },
      { nombre: "Cáncer de pulmón", probabilidad: 0.18 },
      { nombre: "Reflujo gastroesofágico", probabilidad: 0.05 },
    ],
    factores: [
      { variable: "Tos persistente", peso: 0.22 },
      { variable: "Edad 42 años", peso: -0.08 },
      { variable: "No fumadora", peso: -0.12 },
      { variable: "Laboratorio normal", peso: -0.15 },
    ],
    diasIngreso: 3,
  },
  {
    pacienteExtra: 2,
    motivoDerivacion: "cancer",
    motivo: "Baja de peso de 8 kg en 3 meses, astenia",
    comorbilidades: "EPOC, ex fumador",
    laboratorio: { hemoglobina: 10.1, leucocitos: 8.9, creatinina: 1.2 },
    especialidad: "Broncopulmonar",
    probabilidad: 0.68,
    urgencia: "urgente",
    diagnosticos: [
      { nombre: "Cáncer de pulmón", probabilidad: 0.58 },
      { nombre: "Cáncer de páncreas", probabilidad: 0.16 },
      { nombre: "Cáncer gástrico", probabilidad: 0.12 },
      { nombre: "Síndrome consuntivo de otra causa", probabilidad: 0.14 },
    ],
    factores: [
      { variable: "Baja de peso", peso: 0.32 },
      { variable: "Edad 71 años", peso: 0.28 },
      { variable: "Antecedente tabáquico", peso: 0.18 },
      { variable: "Hemoglobina baja", peso: 0.12 },
    ],
    diasIngreso: 2,
  },
  {
    pacienteExtra: 3,
    motivoDerivacion: "cancer",
    motivo: "Nódulo tiroideo de 8 mm hallado en ecografía",
    comorbilidades: "Ninguna",
    laboratorio: { hemoglobina: 13.8, leucocitos: 6.1, creatinina: 0.8 },
    especialidad: "Endocrinología",
    probabilidad: 0.21,
    urgencia: "no-urgente",
    diagnosticos: [
      { nombre: "Nódulo tiroideo benigno", probabilidad: 0.72 },
      { nombre: "Tiroiditis", probabilidad: 0.15 },
      { nombre: "Cáncer de tiroides", probabilidad: 0.13 },
    ],
    factores: [
      { variable: "Nódulo menor a 1 cm", peso: -0.24 },
      { variable: "Edad 29 años", peso: -0.18 },
      { variable: "Sin antecedentes familiares", peso: -0.11 },
      { variable: "Hallazgo incidental", peso: 0.09 },
    ],
    diasIngreso: 6,
  },
];

export function crearSeed(hoy: Date): DatosSeed {
  const pacientes: Paciente[] = PACIENTES.map((p, i) => ({ ...p, id: `pac-${i + 1}` }));

  const episodios: Episodio[] = PLANTILLAS.map((plantilla, i) => {
    const episodioId = `epi-${i + 1}`;
    const hitos: Hito[] = plantilla.hitos.map((h, j) => ({
      id: `${episodioId}-hito-${j + 1}`,
      episodioId,
      tipo: h.tipo,
      fecha: h.diasAtras === null ? null : fechaRelativa(hoy, -h.diasAtras),
      fuentes: h.fuentes,
      inconsistente: h.inconsistente ?? false,
      observacion: h.observacion ?? null,
    }));

    return {
      id: episodioId,
      pacienteId: pacientes[i % pacientes.length].id,
      especialidad: plantilla.especialidad,
      establecimiento: ESTABLECIMIENTOS[i % ESTABLECIMIENTOS.length],
      fechaIngreso: fechaRelativa(hoy, -plantilla.diasIngreso),
      fechaUltimoMovimiento: fechaRelativa(hoy, -plantilla.diasUltimoMovimiento),
      hitos,
    };
  });

  const propuestas: Propuesta[] = [
    ...PROPUESTAS_PENDIENTES.map((p, i) => ({
      id: `prop-${i + 1}`,
      episodioId: episodios[p.indice].id,
      agente: "contralor" as const,
      motivo: p.motivo,
      accionPropuesta: p.accion,
      accionAprobada: null,
      estado: "pendiente" as const,
      resolutor: null,
      fechaResolucion: null,
      nota: null,
    })),
    ...PROPUESTAS_RESUELTAS.map((p, i) => ({
      id: `prop-r-${i + 1}`,
      episodioId: episodios[p.indice].id,
      agente: "contralor" as const,
      motivo: p.motivo,
      accionPropuesta: p.accion,
      accionAprobada: p.accionAprobada,
      estado: p.estado,
      resolutor: "Gestora de lista de espera",
      fechaResolucion: fechaRelativa(hoy, -p.diasAtras),
      nota: p.nota,
    })),
  ];

  const fuentes: Fuente[] = FUENTES_SEED.map((f) => ({ ...f }));

  const incidencias: Incidencia[] = INCIDENCIAS_SEED.map((inc, i) => ({
    id: `inc-${i + 1}`,
    fuenteId: inc.fuente,
    episodioId: episodios[inc.indice].id,
    motivo: inc.motivo,
    estado: "abierta" as const,
  }));

  // Un asiento por cada propuesta que nace resuelta: la bitácora no puede
  // mostrar menos historia de la que la app ya muestra en /aprobaciones.
  const auditoria: RegistroAuditoria[] = propuestas
    .filter((p) => p.estado !== "pendiente")
    .map((p, i) => ({
      id: `aud-${i + 1}`,
      fecha: p.fechaResolucion!,
      origen: "propuesta" as const,
      referenciaId: p.id,
      accion: `Propuesta ${p.id} ${p.estado}`,
      autor: p.resolutor!,
      detalle: p.nota ?? p.accionPropuesta,
    }));

  // Las revisadas se reparten en los episodios existentes: cada una es la
  // derivación que dio origen a ese episodio, con el puntaje que tuvo entonces.
  const revisadas: Interconsulta[] = INTERCONSULTAS_REVISADAS.map((r, i) => {
    const episodio = episodios[r.indice];
    return {
      id: `ic-${i + 1}`,
      pacienteId: episodio.pacienteId,
      motivo: r.motivoDerivacion,
      motivoConsulta: r.motivo,
      comorbilidades: r.comorbilidades,
      laboratorio: { hemoglobina: 11.4, leucocitos: 7.5, creatinina: 1.1 },
      especialidad: episodio.especialidad,
      establecimiento: episodio.establecimiento,
      prediccion: {
        probabilidadSospecha: r.probabilidad,
        urgencia: r.probabilidad > 0.6 ? ("urgente" as const) : ("semi-urgente" as const),
        diagnosticos: [],
        factores: [
          { variable: "Motivo de derivación", peso: 0.24 },
          {
            variable: `Edad ${pacientes.find((pa) => pa.id === episodio.pacienteId)!.edad} años`,
            peso: 0.12,
          },
          { variable: "Comorbilidad registrada", peso: -0.06 },
        ],
      },
      estado: "revisada" as const,
      decision: r.decision,
      fechaIngreso: fechaRelativa(hoy, -r.diasIngreso),
      fechaRevision: fechaRelativa(hoy, -r.diasRevision),
      justificacion: r.justificacion,
      episodioId: r.decision === "aceptada" ? episodio.id : null,
    };
  });

  const pendientes: Interconsulta[] = INTERCONSULTAS_PENDIENTES.map((p, i) => ({
    id: `ic-p-${i + 1}`,
    // Los cuatro pacientes de las pendientes son los últimos del catálogo.
    pacienteId: pacientes[pacientes.length - 4 + p.pacienteExtra].id,
    motivo: p.motivoDerivacion,
    motivoConsulta: p.motivo,
    comorbilidades: p.comorbilidades,
    laboratorio: p.laboratorio,
    especialidad: p.especialidad,
    establecimiento: "Hospital Regional",
    prediccion: {
      probabilidadSospecha: p.probabilidad,
      urgencia: p.urgencia,
      diagnosticos: p.diagnosticos,
      factores: p.factores,
    },
    estado: "pendiente" as const,
    decision: null,
    fechaIngreso: fechaRelativa(hoy, -p.diasIngreso),
    fechaRevision: null,
    justificacion: null,
    episodioId: null,
  }));

  const interconsultas = [...revisadas, ...pendientes];

  auditoria.push(
    ...revisadas.map((ic, i) => ({
      id: `aud-ic-${i + 1}`,
      fecha: ic.fechaRevision!,
      origen: "interconsulta" as const,
      referenciaId: ic.id,
      accion: `Interconsulta ${ic.id} revisada: ${ic.decision}`,
      autor: MEDICO_CONTRALOR,
      detalle:
        ic.justificacion ??
        `El médico contralor ${ic.decision === "aceptada" ? "aceptó" : ic.decision === "rechazada" ? "rechazó" : "escaló"} la recomendación del modelo`,
    })),
  );

  return {
    pacientes,
    episodios,
    propuestas,
    fuentes,
    incidencias,
    auditoria,
    interconsultas,
    metricasModelo: METRICAS_MODELO,
  };
}
