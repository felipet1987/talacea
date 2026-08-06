import { coberturaFuentes, type Cobertura } from "@/lib/dominio/cobertura";
import { filtrarCola, type FiltrosCola } from "@/lib/dominio/cola";
import { episodioCerrado } from "@/lib/dominio/episodio";
import {
  clasificarRiesgo,
  diasEspera,
  diasSinMovimiento,
  estadoGes,
} from "@/lib/dominio/riesgo";
import {
  contarDecisiones,
  hayDesviacion,
  nivelSospecha,
  tasaRechazo,
  type ConteoDecisiones,
} from "@/lib/dominio/prioridad";
import {
  DIAS_SIN_MOVIMIENTO,
  type Episodio,
  type EstadoGes,
  type Fuente,
  type Incidencia,
  type Interconsulta,
  type MetricasModelo,
  type OrigenAuditoria,
  type Paciente,
  type Propuesta,
  type RegistroAuditoria,
  type Riesgo,
  type TipoHito,
} from "@/lib/dominio/tipos";
import { obtenerStore } from "./store";

export interface ItemCola {
  episodio: Episodio;
  paciente: Paciente;
  riesgo: Riesgo;
  diasEspera: number;
  diasSinMovimiento: number;
  ges: EstadoGes;
  propuesta: Propuesta | null;
  /** `true` cuando el episodio ya egresó: dejó de estar en espera. */
  cerrado: boolean;
}

export interface PuntoFlujo {
  mes: string;
  ingresos: number;
  agendamientos: number;
  egresos: number;
  /**
   * Totales acumulados al cierre del mes, contados desde el origen del dataset
   * y no desde el inicio de la ventana: la carga anterior a los doce meses
   * también forma parte de la cola. Son las tres fronteras del diagrama de flujo
   * acumulado, y la distancia entre ellas es la cantidad en cada estado:
   * sin agendar, agendados y egresados.
   */
  ingresosAcumulados: number;
  agendadosAcumulados: number;
  egresosAcumulados: number;
}

export interface Metricas {
  enEspera: number;
  fueraDePlazo: number;
  sinMovimiento: number;
  trazabilidadOk: number;
  flujoMensual: PuntoFlujo[];
}

export interface ResumenEspecialidad {
  nombre: string;
  total: number;
  rojos: number;
}

export interface DetallePaciente {
  paciente: Paciente;
  episodio: Episodio;
  riesgo: Riesgo;
  diasEspera: number;
  diasSinMovimiento: number;
  ges: EstadoGes;
  cobertura: Cobertura;
  propuestas: Propuesta[];
  /** `true` cuando el episodio ya egresó: dejó de estar en espera. */
  cerrado: boolean;
  /** Interconsulta que originó el episodio, si vino de la priorización. */
  interconsulta: Interconsulta | null;
}

export interface FuenteConIncidencias extends Fuente {
  incidencias: Incidencia[];
}

const ORDEN_RIESGO: Record<Riesgo, number> = { rojo: 0, ambar: 1, verde: 2 };

const MESES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];

function construirItem(
  episodio: Episodio,
  pacientes: Paciente[],
  propuestas: Propuesta[],
  hoy: Date,
): ItemCola {
  return {
    episodio,
    paciente: pacientes.find((p) => p.id === episodio.pacienteId)!,
    riesgo: clasificarRiesgo(episodio, hoy),
    diasEspera: diasEspera(episodio, hoy),
    diasSinMovimiento: diasSinMovimiento(episodio, hoy),
    ges: estadoGes(episodio, hoy),
    propuesta:
      propuestas.find(
        (p) => p.episodioId === episodio.id && p.estado === "pendiente",
      ) ?? null,
    cerrado: episodioCerrado(episodio),
  };
}

function ordenarPorRiesgo<T extends ItemCola>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const porRiesgo = ORDEN_RIESGO[a.riesgo] - ORDEN_RIESGO[b.riesgo];
    if (porRiesgo !== 0) return porRiesgo;
    // A igual riesgo, primero el que lleva más tiempo esperando.
    return b.diasEspera - a.diasEspera;
  });
}

interface FechasDeEstado {
  ingreso: string;
  agendamiento: string | null;
  egreso: string | null;
}

/**
 * Fecha en que un episodio alcanzó cada estado del flujo, en formato YYYY-MM-DD.
 *
 * Un diagrama de flujo acumulado exige fronteras anidadas: nadie egresa sin
 * haber estado agendado, ni queda agendado antes de ingresar. El dataset real
 * no siempre lo cumple —hay hitos sin fecha y episodios que egresan sin
 * agendamiento registrado—, así que la fecha de agendamiento se ajusta al rango
 * válido. Sin ese ajuste alguna banda tendría grosor negativo y el diagrama
 * mostraría más egresados que ingresados.
 */
export function fechasDeEstado(episodio: Episodio): FechasDeEstado {
  const fechaDe = (tipo: TipoHito) =>
    episodio.hitos.find((h) => h.tipo === tipo)?.fecha ?? null;

  const ingreso = episodio.fechaIngreso;
  const egreso = fechaDe("egreso");
  let agendamiento = fechaDe("agendamiento");

  // Un egreso sin agendamiento previo lo implica: se rellena con el egreso.
  if (egreso !== null && (agendamiento === null || agendamiento > egreso)) {
    agendamiento = egreso;
  }
  if (agendamiento !== null && agendamiento < ingreso) agendamiento = ingreso;

  return { ingreso, agendamiento, egreso };
}

function todosLosItems(): ItemCola[] {
  const { episodios, pacientes, propuestas, creadoEn } = obtenerStore();
  return episodios.map((e) => construirItem(e, pacientes, propuestas, creadoEn));
}

export function obtenerMetricas(): Metricas {
  const { episodios, fuentes, creadoEn } = obtenerStore();
  const items = todosLosItems();

  const trazabilidades = episodios.map(
    (e) => coberturaFuentes(e.hitos, fuentes).porcentaje,
  );
  const promedio =
    trazabilidades.reduce((suma, p) => suma + p, 0) / (trazabilidades.length || 1);

  // Flujo mensual derivado de las fechas del propio dataset: cada episodio
  // aporta la fecha en que alcanzó cada estado —ingreso, agendamiento, egreso—
  // y esas tres fechas son las tres fronteras del diagrama de flujo acumulado.
  const flujoMensual: PuntoFlujo[] = [];

  const inicioVentana = new Date(
    Date.UTC(creadoEn.getUTCFullYear(), creadoEn.getUTCMonth() - 11, 1),
  )
    .toISOString()
    .slice(0, 7);

  const hitos = episodios.map(fechasDeEstado);
  const contar = (estado: keyof FechasDeEstado, cumple: (mes: string) => boolean) =>
    hitos.filter((f) => {
      const fecha = f[estado];
      return fecha !== null && cumple(fecha.slice(0, 7));
    }).length;

  // El acumulado arranca en la carga previa a la ventana, no en cero: si no,
  // el diagrama mostraría una cola más corta que la real desde el primer mes.
  let ingresosAcumulados = contar("ingreso", (mes) => mes < inicioVentana);
  let agendadosAcumulados = contar("agendamiento", (mes) => mes < inicioVentana);
  let egresosAcumulados = contar("egreso", (mes) => mes < inicioVentana);

  for (let atras = 11; atras >= 0; atras--) {
    // El día se fija en 1 antes de restar meses: con `setUTCMonth` sobre un día
    // 29-31 el mes destino desborda al siguiente y la serie repite y saltea meses.
    const fecha = new Date(
      Date.UTC(creadoEn.getUTCFullYear(), creadoEn.getUTCMonth() - atras, 1),
    );
    const clave = fecha.toISOString().slice(0, 7);
    const enElMes = (mes: string) => mes === clave;

    const ingresos = contar("ingreso", enElMes);
    const agendamientos = contar("agendamiento", enElMes);
    const egresos = contar("egreso", enElMes);

    ingresosAcumulados += ingresos;
    agendadosAcumulados += agendamientos;
    egresosAcumulados += egresos;

    flujoMensual.push({
      mes: MESES[fecha.getUTCMonth()],
      ingresos,
      agendamientos,
      egresos,
      ingresosAcumulados,
      agendadosAcumulados,
      egresosAcumulados,
    });
  }

  return {
    // Los episodios ya egresados salieron de la lista: no siguen esperando.
    enEspera: items.filter((i) => !i.cerrado).length,
    fueraDePlazo: items.filter((i) => i.ges.aplica && i.ges.vencido).length,
    sinMovimiento: items.filter((i) => i.diasSinMovimiento > DIAS_SIN_MOVIMIENTO)
      .length,
    trazabilidadOk: Math.round(promedio),
    flujoMensual,
  };
}

/** Item de la cola de trabajo: siempre trae una propuesta pendiente. */
export interface ItemColaPendiente extends ItemCola {
  propuesta: Propuesta;
}

export function obtenerCola(filtros: FiltrosCola): ItemColaPendiente[] {
  const { creadoEn } = obtenerStore();
  const conPropuesta = todosLosItems().filter(
    (i): i is ItemColaPendiente => i.propuesta !== null,
  );
  return ordenarPorRiesgo(filtrarCola(conPropuesta, filtros, creadoEn));
}

export function obtenerListas(especialidad?: string): {
  especialidades: ResumenEspecialidad[];
  items: ItemCola[];
} {
  const { creadoEn } = obtenerStore();
  const items = todosLosItems();

  const nombres = [...new Set(items.map((i) => i.episodio.especialidad))].sort();
  const especialidades = nombres.map((nombre) => {
    const delGrupo = items.filter((i) => i.episodio.especialidad === nombre);
    return {
      nombre,
      total: delGrupo.length,
      rojos: delGrupo.filter((i) => i.riesgo === "rojo").length,
    };
  });

  return {
    especialidades,
    items: ordenarPorRiesgo(filtrarCola(items, { especialidad }, creadoEn)),
  };
}

export function obtenerPacientes(): ItemCola[] {
  return ordenarPorRiesgo(todosLosItems());
}

export function obtenerDetallePaciente(pacienteId: string): DetallePaciente | null {
  const { pacientes, episodios, propuestas, fuentes, interconsultas, creadoEn } =
    obtenerStore();

  const paciente = pacientes.find((p) => p.id === pacienteId);
  if (!paciente) return null;

  const episodio = episodios.find((e) => e.pacienteId === pacienteId);
  if (!episodio) return null;

  return {
    paciente,
    episodio,
    riesgo: clasificarRiesgo(episodio, creadoEn),
    diasEspera: diasEspera(episodio, creadoEn),
    diasSinMovimiento: diasSinMovimiento(episodio, creadoEn),
    ges: estadoGes(episodio, creadoEn),
    cobertura: coberturaFuentes(episodio.hitos, fuentes),
    propuestas: propuestas.filter((p) => p.episodioId === episodio.id),
    cerrado: episodioCerrado(episodio),
    // Se busca por episodio y no por paciente: una persona podría tener más de
    // una interconsulta, y solo interesa la que dio origen a este episodio.
    interconsulta:
      interconsultas.find((ic) => ic.episodioId === episodio.id) ?? null,
  };
}

export function obtenerFuentes(): { fuentes: FuenteConIncidencias[] } {
  const { fuentes, incidencias } = obtenerStore();
  return {
    fuentes: fuentes.map((f) => ({
      ...f,
      incidencias: incidencias.filter(
        (i) => i.fuenteId === f.id && i.estado === "abierta",
      ),
    })),
  };
}

export function obtenerAprobaciones(): Propuesta[] {
  const { propuestas } = obtenerStore();
  return propuestas
    .filter((p) => p.estado !== "pendiente")
    .sort((a, b) => (b.fechaResolucion ?? "").localeCompare(a.fechaResolucion ?? ""));
}

export function contarPendientes(): number {
  return obtenerStore().propuestas.filter((p) => p.estado === "pendiente").length;
}

export interface ResumenNavegacion {
  /** Propuestas del Contralor sin resolver. */
  pendientes: number;
  /** Casos de la cola en cada nivel, para el medidor. */
  porRiesgo: Record<Riesgo, number>;
  /** Incidencias de ingesta que esperan mano humana. */
  incidencias: number;
  /** El caso con menos margen, o `null` si no queda nada urgente. */
  masApremiante: {
    especialidad: string;
    diaActual: number;
    plazo: number;
    diasSinMovimiento: number;
    esGes: boolean;
  } | null;
  /** Interconsultas del Priorizador que esperan decisión médica. */
  interconsultasPendientes: number;
  /** De esas, cuántas están en nivel rojo. */
  interconsultasUrgentes: number;
}

/**
 * Lo que la navegación necesita saber del estado del sistema. Va aparte de las
 * consultas de cada pantalla porque el layout la pide en cada render.
 */
export function obtenerResumenNavegacion(): ResumenNavegacion {
  const { incidencias } = obtenerStore();
  const cola = obtenerCola({});

  const porRiesgo: Record<Riesgo, number> = {
    rojo: cola.filter((i) => i.riesgo === "rojo").length,
    ambar: cola.filter((i) => i.riesgo === "ambar").length,
    verde: cola.filter((i) => i.riesgo === "verde").length,
  };

  // La cola ya viene ordenada por riesgo y, a igual riesgo, por espera: el
  // primero es el que menos margen tiene.
  const primero = cola[0] ?? null;

  const pendientesIc = obtenerInterconsultas().filter(
    (i) => i.interconsulta.estado === "pendiente",
  );

  return {
    interconsultasPendientes: pendientesIc.length,
    interconsultasUrgentes: pendientesIc.filter((i) => i.nivel === "rojo").length,
    pendientes: cola.length,
    porRiesgo,
    incidencias: incidencias.filter((i) => i.estado === "abierta").length,
    masApremiante: primero
      ? {
          especialidad: primero.episodio.especialidad,
          diaActual: primero.ges.diaActual,
          plazo: primero.ges.plazo,
          diasSinMovimiento: primero.diasSinMovimiento,
          esGes: primero.ges.aplica,
        }
      : null,
  };
}

export interface ItemInterconsulta {
  interconsulta: Interconsulta;
  paciente: Paciente;
  /** Nivel derivado del puntaje del modelo. */
  nivel: Riesgo;
}

export interface MetricasPriorizacion {
  modelo: MetricasModelo;
  conteo: ConteoDecisiones;
  tasaRechazo: number;
  desviacion: boolean;
  pendientes: number;
}

export type EntradaBitacora =
  | {
      registro: RegistroAuditoria;
      origen: "propuesta";
      propuesta: Propuesta;
    }
  | {
      registro: RegistroAuditoria;
      origen: "interconsulta";
      interconsulta: Interconsulta;
      paciente: Paciente;
    };

function construirItemInterconsulta(
  interconsulta: Interconsulta,
  pacientes: Paciente[],
): ItemInterconsulta {
  return {
    interconsulta,
    paciente: pacientes.find((p) => p.id === interconsulta.pacienteId)!,
    nivel: nivelSospecha(interconsulta.prediccion.probabilidadSospecha),
  };
}

/**
 * Cola del Priorizador: primero lo que espera decisión y, dentro de cada
 * grupo, el puntaje más alto arriba.
 */
export function obtenerInterconsultas(): ItemInterconsulta[] {
  const { interconsultas, pacientes } = obtenerStore();

  return interconsultas
    .map((ic) => construirItemInterconsulta(ic, pacientes))
    .sort((a, b) => {
      const pendienteA = a.interconsulta.estado === "pendiente" ? 0 : 1;
      const pendienteB = b.interconsulta.estado === "pendiente" ? 0 : 1;
      if (pendienteA !== pendienteB) return pendienteA - pendienteB;
      return (
        b.interconsulta.prediccion.probabilidadSospecha -
        a.interconsulta.prediccion.probabilidadSospecha
      );
    });
}

export function obtenerInterconsulta(id: string): ItemInterconsulta | null {
  const { interconsultas, pacientes } = obtenerStore();
  const interconsulta = interconsultas.find((ic) => ic.id === id);
  if (!interconsulta) return null;
  return construirItemInterconsulta(interconsulta, pacientes);
}

export function obtenerMetricasPriorizacion(): MetricasPriorizacion {
  const { interconsultas, metricasModelo } = obtenerStore();
  const tasa = tasaRechazo(interconsultas);

  return {
    modelo: metricasModelo,
    conteo: contarDecisiones(interconsultas),
    tasaRechazo: tasa,
    desviacion: hayDesviacion(tasa),
    pendientes: interconsultas.filter((ic) => ic.estado === "pendiente").length,
  };
}

/**
 * Bitácora con el objeto de cada asiento resuelto. La unión discriminada le da
 * a cada fila lo que necesita sin obligar al tipo del registro a cargar campos
 * que solo uno de los dos orígenes usa.
 */
export function obtenerBitacora(origen?: OrigenAuditoria): EntradaBitacora[] {
  const { auditoria, propuestas, interconsultas, pacientes } = obtenerStore();

  return auditoria
    .filter((r) => origen === undefined || r.origen === origen)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .flatMap((registro): EntradaBitacora[] => {
      if (registro.origen === "propuesta") {
        const propuesta = propuestas.find((p) => p.id === registro.referenciaId);
        // Un asiento sin su objeto no se puede renderizar: se omite en vez de
        // mostrar una fila a medias.
        return propuesta ? [{ registro, origen: "propuesta", propuesta }] : [];
      }

      const interconsulta = interconsultas.find((ic) => ic.id === registro.referenciaId);
      if (!interconsulta) return [];
      const paciente = pacientes.find((p) => p.id === interconsulta.pacienteId);
      if (!paciente) return [];
      return [{ registro, origen: "interconsulta", interconsulta, paciente }];
    });
}
