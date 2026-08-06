/**
 * Datos de demostración con la forma del contrato.
 *
 * Traduce el seed en memoria —el mismo que ya alimenta `/cola`, `/aprobaciones`
 * y las pantallas de agentes— a los tipos que publica la API, para que las
 * pantallas que hoy dependen de FastAPI puedan mostrarse sin backend.
 *
 * La traducción no es cosmética: el contrato aplana paciente y episodio en un
 * solo objeto, expone el RUT como texto canónico y la edad como tramo, y nulifica
 * los campos GES cuando el episodio no es GES. El dominio interno modela esas
 * tres cosas de otra manera, así que cada diferencia se resuelve aquí y no en
 * las pantallas.
 *
 * Es un sustituto de la API, no del esquema: `mock.test.ts` valida cada salida
 * contra los esquemas zod de `contrato.ts`, de modo que un cambio del contrato
 * rompe estos datos igual que rompería al cliente HTTP.
 */

import { flujoMensualMock } from "@/lib/data/flujo-mock";
import { coberturaFuentes } from "@/lib/dominio/cobertura";
import { episodioCerrado } from "@/lib/dominio/episodio";
import {
  clasificarRiesgo,
  diasEspera,
  diasSinMovimiento,
  estadoGes,
} from "@/lib/dominio/riesgo";
import { calcularDv } from "@/lib/dominio/rut";
import type {
  Episodio as EpisodioDominio,
  Fuente as FuenteDominio,
  Incidencia as IncidenciaDominio,
  Paciente as PacienteDominio,
  Propuesta as PropuestaDominio,
} from "@/lib/dominio/tipos";
import { DIAS_SIN_MOVIMIENTO } from "@/lib/dominio/tipos";
import { obtenerStore, type Store } from "@/lib/store/store";
import type {
  Cobertura,
  Episodio,
  Ficha,
  Fuente,
  Incidencia,
  ItemCola,
  Listas,
  Metricas,
  Paciente,
  Propuesta,
  Riesgo,
} from "./contrato";

/** Estado de ruta de un episodio ya egresado. Lo replica `cerrado`. */
const ESTADO_CERRADO = "egresado";

function tramoEtario(edad: number): string {
  const desde = Math.floor(edad / 10) * 10;
  return `${desde}-${desde + 9}`;
}

function aPaciente(paciente: PacienteDominio): Paciente {
  return {
    id: paciente.id,
    nombre: paciente.nombre,
    // El contrato publica el RUT canónico —cuerpo y dígito, sin separadores—;
    // el punteado es cosa de la presentación.
    rut: `${paciente.rut}${calcularDv(paciente.rut)}`,
    edadRango: tramoEtario(paciente.edad),
    prevision: paciente.prevision,
  };
}

/**
 * Último hito con fecha registrada, o `en_espera` si ninguno ocurrió todavía.
 *
 * Un episodio cerrado se rotula `egresado` y no con el tipo del hito, porque el
 * contrato deriva `cerrado` de este campo y las dos respuestas deben coincidir.
 */
function estadoRuta(episodio: EpisodioDominio): string {
  if (episodioCerrado(episodio)) return ESTADO_CERRADO;
  const conFecha = episodio.hitos.filter((h) => h.fecha !== null);
  return conFecha.length > 0 ? conFecha[conFecha.length - 1].tipo : "en_espera";
}

function aEpisodio(
  episodio: EpisodioDominio,
  pacientes: PacienteDominio[],
  hoy: Date,
): Episodio {
  const ges = estadoGes(episodio, hoy);
  return {
    id: episodio.id,
    paciente: aPaciente(pacientes.find((p) => p.id === episodio.pacienteId)!),
    especialidad: episodio.especialidad,
    establecimiento: episodio.establecimiento,
    fechaIngreso: episodio.fechaIngreso,
    fechaUltimoMovimiento: episodio.fechaUltimoMovimiento,
    esGes: episodio.esGes,
    plazoGesDias: episodio.plazoGesDias,
    diasEspera: diasEspera(episodio, hoy),
    diasSinMovimiento: diasSinMovimiento(episodio, hoy),
    riesgo: clasificarRiesgo(episodio, hoy),
    ges: {
      aplica: ges.aplica,
      // El dominio usa 0 como relleno cuando no aplica; el contrato exige `null`,
      // porque el día 0 de un plazo GES es un valor legítimo.
      diaActual: ges.aplica ? ges.diaActual : null,
      plazo: ges.aplica ? ges.plazo : null,
      vencido: ges.vencido,
    },
    estadoRuta: estadoRuta(episodio),
    cerrado: episodioCerrado(episodio),
  };
}

function aPropuesta(propuesta: PropuestaDominio): Propuesta {
  return {
    id: propuesta.id,
    episodioId: propuesta.episodioId,
    agente: propuesta.agente,
    motivo: propuesta.motivo,
    accionPropuesta: propuesta.accionPropuesta,
    accionAprobada: propuesta.accionAprobada,
    nota: propuesta.nota,
    estado: propuesta.estado,
    resolutor: propuesta.resolutor,
    resueltaEn: propuesta.fechaResolucion,
  };
}

function aFuente(fuente: FuenteDominio, hoy: Date): Fuente {
  return {
    id: fuente.id,
    nombre: fuente.nombre,
    // El seed no distingue identidad de slug: el id ya es el token estable que
    // referencian hitos e incidencias.
    slug: fuente.id,
    etiqueta: fuente.etiqueta,
    detalle: fuente.detalle,
    salud: fuente.salud,
    // El dominio guarda minutos transcurridos; el contrato, el instante absoluto.
    ultimaLectura:
      fuente.ultimaLecturaMin === null
        ? null
        : new Date(hoy.getTime() - fuente.ultimaLecturaMin * 60_000).toISOString(),
    registrosLeidos: fuente.registros,
  };
}

function aIncidencia(incidencia: IncidenciaDominio): Incidencia {
  return {
    id: incidencia.id,
    fuenteId: incidencia.fuenteId,
    fuenteSlug: incidencia.fuenteId,
    episodioId: incidencia.episodioId,
    motivo: incidencia.motivo,
    estado: incidencia.estado,
  };
}

function aCobertura(episodio: EpisodioDominio, fuentes: FuenteDominio[]): Cobertura[] {
  return coberturaFuentes(episodio.hitos, fuentes).filas.map((fila) => ({
    tipo: fila.tipo,
    fecha: fila.fecha,
    fuentes: Object.entries(fila.celdas)
      .filter(([, respalda]) => respalda)
      .map(([id]) => id),
    inconsistente: fila.inconsistente,
    observacion: fila.observacion,
  }));
}

const ORDEN_RIESGO: Record<Riesgo, number> = { rojo: 0, ambar: 1, verde: 2 };

/** Mismo criterio que la cola del store: primero el riesgo, luego la espera. */
function ordenar(episodios: Episodio[]): Episodio[] {
  return [...episodios].sort(
    (a, b) =>
      ORDEN_RIESGO[a.riesgo] - ORDEN_RIESGO[b.riesgo] || b.diasEspera - a.diasEspera,
  );
}

function todos(store: Store): Episodio[] {
  return ordenar(
    store.episodios.map((e) => aEpisodio(e, store.pacientes, store.creadoEn)),
  );
}

export async function obtenerMetricas(): Promise<Metricas> {
  const store = obtenerStore();
  const episodios = todos(store);

  const porcentajes = store.episodios.map(
    (e) => coberturaFuentes(e.hitos, store.fuentes).porcentaje,
  );
  const promedio =
    porcentajes.reduce((suma, p) => suma + p, 0) / (porcentajes.length || 1);

  return {
    // Un episodio egresado dejó de esperar: no cuenta en la lista.
    enEspera: episodios.filter((e) => !e.cerrado).length,
    fueraDePlazo: episodios.filter((e) => e.ges.aplica && e.ges.vencido).length,
    sinMovimiento: episodios.filter((e) => e.diasSinMovimiento > DIAS_SIN_MOVIMIENTO)
      .length,
    trazabilidadOk: Math.round(promedio),
    propuestasPendientes: store.propuestas.filter((p) => p.estado === "pendiente")
      .length,
    // Serie de demostración: las fuentes conectadas no reportan agendamiento ni
    // egreso, así que el flujo real saldría casi todo en cero. Ver `flujo-mock.ts`.
    flujoMensual: flujoMensualMock(store.creadoEn),
  };
}

export async function obtenerPacientes(): Promise<Episodio[]> {
  return todos(obtenerStore());
}

export async function obtenerCola(riesgo?: Riesgo): Promise<ItemCola[]> {
  const store = obtenerStore();
  return todos(store)
    .filter((e) => riesgo === undefined || e.riesgo === riesgo)
    .map((episodio) => ({
      episodio,
      propuestas: store.propuestas
        .filter((p) => p.episodioId === episodio.id)
        .map(aPropuesta),
    }))
    // La cola es trabajo pendiente: un episodio sin propuestas no es un caso.
    .filter((item) => item.propuestas.length > 0);
}

export async function obtenerListas(especialidad?: string): Promise<Listas> {
  const episodios = todos(obtenerStore());
  const nombres = [...new Set(episodios.map((e) => e.especialidad))].sort();

  return {
    especialidades: nombres.map((nombre) => {
      const grupo = episodios.filter((e) => e.especialidad === nombre);
      return {
        nombre,
        enEspera: grupo.filter((e) => !e.cerrado).length,
        cerrados: grupo.filter((e) => e.cerrado).length,
        rojos: grupo.filter((e) => e.riesgo === "rojo").length,
      };
    }),
    items: episodios.filter(
      (e) => especialidad === undefined || e.especialidad === especialidad,
    ),
  };
}

export async function obtenerFicha(pacienteId: string): Promise<Ficha> {
  const store = obtenerStore();
  const paciente = store.pacientes.find((p) => p.id === pacienteId);
  if (!paciente) throw new Error(`No existe el paciente ${pacienteId}`);

  const suyos = store.episodios.filter((e) => e.pacienteId === pacienteId);
  return {
    paciente: aPaciente(paciente),
    episodios: suyos.map((episodio) => ({
      ...aEpisodio(episodio, store.pacientes, store.creadoEn),
      cobertura: aCobertura(episodio, store.fuentes),
      propuestas: store.propuestas
        .filter((p) => p.episodioId === episodio.id)
        .map(aPropuesta),
    })),
  };
}

export async function obtenerFuentes(): Promise<Fuente[]> {
  const store = obtenerStore();
  return store.fuentes.map((f) => aFuente(f, store.creadoEn));
}

export async function obtenerIncidencias(
  filtros: { estado?: string; fuenteId?: string } = {},
): Promise<Incidencia[]> {
  return obtenerStore()
    .incidencias.map(aIncidencia)
    .filter((i) => filtros.estado === undefined || i.estado === filtros.estado)
    .filter((i) => filtros.fuenteId === undefined || i.fuenteId === filtros.fuenteId);
}

export async function obtenerPropuestas(estado?: string): Promise<Propuesta[]> {
  return obtenerStore()
    .propuestas.map(aPropuesta)
    .filter((p) => estado === undefined || p.estado === estado);
}
