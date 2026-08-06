/**
 * Serie mensual de demostración para el diagrama de flujo acumulado.
 *
 * El flujo real lo calcula `obtenerMetricas` desde los hitos de cada episodio,
 * pero las fuentes conectadas hoy no reportan agendamiento ni egreso: nueve de
 * los doce meses del seed salen en cero, y un gráfico así se lee como un error
 * del sistema y no como el hallazgo que es.
 *
 * Esta serie existe para poder mirar la pantalla mientras esa fuente no exista.
 * Es dato inventado y la pantalla lo dice; se borra el día que haya hitos de
 * agendamiento y egreso de verdad.
 */

import type { PuntoFlujo } from "@/lib/store/consultas";

const MESES = [
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "sep", "oct", "nov", "dic",
];

/**
 * Doce meses de actividad, del más antiguo al más reciente.
 *
 * Los ingresos superan sostenidamente a los egresos: es una lista de espera que
 * crece, que es el fenómeno que la pantalla existe para mostrar. El agendamiento
 * va por delante del egreso y por detrás del ingreso, como exige un diagrama de
 * flujo acumulado.
 */
const ACTIVIDAD: Array<[ingresos: number, agendamientos: number, egresos: number]> = [
  [34, 27, 21],
  [41, 30, 24],
  [38, 33, 26],
  [45, 31, 22],
  [52, 38, 29],
  [47, 40, 31],
  [55, 42, 30],
  [61, 45, 34],
  [58, 47, 36],
  [64, 44, 33],
  [71, 52, 38],
  [66, 49, 35],
];

/** Carga acumulada antes de la ventana: la cola no nace en cero en el mes uno. */
const ARRASTRE = { ingresos: 480, agendados: 352, egresos: 268 };

/**
 * Construye la serie terminando en el mes de `hoy`.
 *
 * Las tres fronteras se mantienen anidadas —ingresos ≥ agendados ≥ egresos— por
 * construcción: si dejaran de estarlo, alguna banda del diagrama tendría grosor
 * negativo y mostraría más egresados que ingresados.
 */
export function flujoMensualMock(hoy: Date): PuntoFlujo[] {
  let ingresosAcumulados = ARRASTRE.ingresos;
  let agendadosAcumulados = ARRASTRE.agendados;
  let egresosAcumulados = ARRASTRE.egresos;

  return ACTIVIDAD.map(([ingresos, agendamientos, egresos], i) => {
    // El día se fija en 1 antes de restar meses: con `setUTCMonth` sobre un día
    // 29-31 el mes destino desborda al siguiente y la serie repite meses.
    const fecha = new Date(
      Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - (ACTIVIDAD.length - 1 - i), 1),
    );

    ingresosAcumulados += ingresos;
    agendadosAcumulados += agendamientos;
    egresosAcumulados += egresos;

    return {
      mes: MESES[fecha.getUTCMonth()],
      ingresos,
      agendamientos,
      egresos,
      ingresosAcumulados,
      agendadosAcumulados,
      egresosAcumulados,
    };
  });
}
