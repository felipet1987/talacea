import { MEDICO_CONTRALOR } from "@/lib/data/seed";
import type {
  DecisionInterconsulta,
  Episodio,
  Fuente,
  IdFuente,
  Incidencia,
  Interconsulta,
  Propuesta,
  RegistroAuditoria,
} from "@/lib/dominio/tipos";
import { obtenerStore } from "./store";

export interface EntradaFuente {
  /** Nombre corto, el que cabe en el encabezado de la matriz. */
  nombre: string;
  /** Nombre completo, para leerlo fuera de una tabla. */
  etiqueta: string;
  /** Qué entrega la fuente. Opcional. */
  detalle?: string;
}

/**
 * Deriva el identificador desde el nombre corto: mayúsculas, sin acentos y con
 * guion bajo en lugar de espacios, igual que los cuatro del catálogo inicial.
 */
export function idDesdeNombre(nombre: string): IdFuente {
  return nombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export interface EntradaResolucion {
  estado: "aprobada" | "rechazada";
  /** Acción editada por la persona. Si falta, se aprueba la del agente. */
  accion?: string;
  nota?: string;
}

/** Quién resuelve. En un sistema real vendría de la sesión autenticada. */
const RESOLUTOR = "Gestora de lista de espera";

/**
 * Único punto de escritura de la bitácora. Todas las mutaciones que toman una
 * decisión pasan por aquí, para que ninguna quede sin asiento.
 */
function registrarAuditoria(entrada: Omit<RegistroAuditoria, "id">): RegistroAuditoria {
  const store = obtenerStore();
  // El correlativo lleva prefijo propio: los ids del seed usan otros —`aud-N`
  // para las propuestas y `aud-ic-N` para las interconsultas—, así que contar
  // el largo del arreglo podría chocar con uno ya existente.
  const registro: RegistroAuditoria = {
    id: `aud-run-${store.auditoria.length + 1}`,
    ...entrada,
  };
  store.auditoria.push(registro);
  return registro;
}

/**
 * Resuelve una propuesta pendiente. Devuelve `null` si no existe o si ya
 * estaba resuelta: una propuesta no se resuelve dos veces.
 */
export function resolverPropuesta(
  id: string,
  entrada: EntradaResolucion,
): Propuesta | null {
  const store = obtenerStore();
  const propuesta = store.propuestas.find((p) => p.id === id);

  if (!propuesta || propuesta.estado !== "pendiente") return null;

  propuesta.estado = entrada.estado;
  propuesta.accionAprobada =
    entrada.estado === "aprobada"
      ? (entrada.accion ?? propuesta.accionPropuesta)
      : null;
  propuesta.nota = entrada.nota ?? null;
  propuesta.resolutor = RESOLUTOR;
  propuesta.fechaResolucion = store.creadoEn.toISOString().slice(0, 10);

  registrarAuditoria({
    fecha: propuesta.fechaResolucion,
    origen: "propuesta",
    referenciaId: propuesta.id,
    accion: `Propuesta ${propuesta.id} ${propuesta.estado}`,
    autor: RESOLUTOR,
    detalle: propuesta.nota ?? propuesta.accionPropuesta,
  });

  return propuesta;
}

export function resolverIncidencia(id: string): Incidencia | null {
  const store = obtenerStore();
  const incidencia = store.incidencias.find((i) => i.id === id);

  if (!incidencia || incidencia.estado !== "abierta") return null;

  incidencia.estado = "resuelta";
  return incidencia;
}

/**
 * Agrega una fuente al catálogo del Recolector. Devuelve `null` si ya existe
 * una con el mismo identificador: dos fuentes distintas con el mismo id harían
 * que los hitos de una aparecieran como respaldo de la otra.
 *
 * La fuente nace sin lectura: no se le inventa un estado saludable que todavía
 * no probó. Aparece en ámbar hasta que el Recolector lea de ella por primera vez.
 */
export function agregarFuente(entrada: EntradaFuente): Fuente | null {
  const store = obtenerStore();
  const id = idDesdeNombre(entrada.nombre);

  if (!id || store.fuentes.some((f) => f.id === id)) return null;

  const fuente: Fuente = {
    id,
    nombre: entrada.nombre.trim(),
    etiqueta: entrada.etiqueta.trim(),
    salud: "ambar",
    ultimaLecturaMin: null,
    registros: 0,
    detalle: entrada.detalle?.trim() || "Conectada, sin primera lectura",
  };

  store.fuentes.push(fuente);
  return fuente;
}

export interface EntradaRevision {
  decision: DecisionInterconsulta;
  /** Observaciones del médico. Opcional. */
  justificacion?: string;
}

const VERBO: Record<DecisionInterconsulta, string> = {
  aceptada: "aceptó",
  rechazada: "rechazó",
  escalada: "escaló",
};

/**
 * Crea el episodio que la interconsulta aceptada origina.
 *
 * Nace **sin plazo GES**: la interconsulta no trae de ninguna fuente el plazo
 * que le correspondería, y suponerle uno haría que el caso empezara a contar
 * contra un vencimiento inventado. Entra como episodio común y el plazo se
 * asigna después, cuando exista el dato.
 */
function crearEpisodioDesdeInterconsulta(
  interconsulta: Interconsulta,
  fecha: string,
): Episodio {
  // El id se deriva del de la interconsulta y no del largo del arreglo: así
  // no colisiona con los `epi-N` del seed.
  const id = `epi-${interconsulta.id}`;

  return {
    id,
    pacienteId: interconsulta.pacienteId,
    especialidad: interconsulta.especialidad,
    establecimiento: interconsulta.establecimiento,
    fechaIngreso: interconsulta.fechaIngreso,
    fechaUltimoMovimiento: fecha,
    esGes: false,
    plazoGesDias: null,
    hitos: [
      {
        id: `${id}-hito-1`,
        episodioId: id,
        tipo: "derivacion",
        fecha: interconsulta.fechaIngreso,
        fuentes: ["HIS"],
        inconsistente: false,
        observacion: "Aceptada en la priorización de interconsultas",
      },
    ],
  };
}

/**
 * Registra la decisión del médico contralor sobre una interconsulta. Devuelve
 * `null` si no existe o si ya fue revisada: una interconsulta no se revisa
 * dos veces.
 */
export function revisarInterconsulta(
  id: string,
  entrada: EntradaRevision,
): Interconsulta | null {
  const store = obtenerStore();
  const interconsulta = store.interconsultas.find((ic) => ic.id === id);

  if (!interconsulta || interconsulta.estado !== "pendiente") return null;

  const fecha = store.creadoEn.toISOString().slice(0, 10);

  interconsulta.estado = "revisada";
  interconsulta.decision = entrada.decision;
  interconsulta.fechaRevision = fecha;
  interconsulta.justificacion = entrada.justificacion ?? null;

  if (entrada.decision === "aceptada") {
    const episodio = crearEpisodioDesdeInterconsulta(interconsulta, fecha);
    store.episodios.push(episodio);
    interconsulta.episodioId = episodio.id;
  }

  registrarAuditoria({
    fecha,
    origen: "interconsulta",
    referenciaId: interconsulta.id,
    accion: `Interconsulta ${interconsulta.id} revisada: ${interconsulta.decision}`,
    autor: MEDICO_CONTRALOR,
    detalle:
      entrada.justificacion ??
      `El médico contralor ${VERBO[entrada.decision]} la recomendación del modelo`,
  });

  return interconsulta;
}
