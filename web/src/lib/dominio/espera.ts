/**
 * Resumen de la espera por especialidad.
 *
 * Un solo número de «en espera» esconde lo que más importa de una lista: que
 * unas especialidades resuelven en semanas y otras acumulan años. Este módulo
 * desagrega el total por prioridad y expone cuánto lleva esperando el caso más
 * antiguo de cada una, que es donde esa disparidad se ve.
 */

/** Prioridad de un episodio en espera, en el vocabulario de la lista. */
export type Prioridad = "alta" | "media" | "baja";

export const ETIQUETA_PRIORIDAD: Record<Prioridad, string> = {
  alta: "Alta",
  media: "Media",
  baja: "Baja",
};

/** El nivel de riesgo y la prioridad son el mismo eje con distinto nombre. */
export const PRIORIDAD_DE_RIESGO = {
  rojo: "alta",
  ambar: "media",
  verde: "baja",
} as const;

export interface EpisodioEspera {
  especialidad: string;
  diasEspera: number;
  riesgo: "rojo" | "ambar" | "verde";
  cerrado: boolean;
}

export interface ResumenPrioridad {
  alta: number;
  media: number;
  baja: number;
  total: number;
}

export interface ResumenEspecialidadEspera extends ResumenPrioridad {
  nombre: string;
  /** Días que lleva esperando el caso más antiguo que sigue en la lista. */
  esperaMaximaDias: number;
  /** Mediana de la espera. Resiste mejor que el promedio a un caso extremo. */
  esperaMedianaDias: number;
}

function contar(episodios: EpisodioEspera[]): ResumenPrioridad {
  const de = (r: EpisodioEspera["riesgo"]) =>
    episodios.filter((e) => e.riesgo === r).length;
  return {
    alta: de("rojo"),
    media: de("ambar"),
    baja: de("verde"),
    total: episodios.length,
  };
}

function mediana(valores: number[]): number {
  if (valores.length === 0) return 0;
  const orden = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(orden.length / 2);
  return orden.length % 2 === 1
    ? orden[medio]
    : Math.round((orden[medio - 1] + orden[medio]) / 2);
}

/** Un episodio egresado ya no espera: queda fuera de todo este cálculo. */
function enEspera(episodios: EpisodioEspera[]): EpisodioEspera[] {
  return episodios.filter((e) => !e.cerrado);
}

export function resumenPorPrioridad(episodios: EpisodioEspera[]): ResumenPrioridad {
  return contar(enEspera(episodios));
}

/** Especialidades ordenadas por la espera más larga: lo peor primero. */
export function resumenPorEspecialidad(
  episodios: EpisodioEspera[],
): ResumenEspecialidadEspera[] {
  const abiertos = enEspera(episodios);
  const nombres = [...new Set(abiertos.map((e) => e.especialidad))];

  return nombres
    .map((nombre) => {
      const grupo = abiertos.filter((e) => e.especialidad === nombre);
      const esperas = grupo.map((e) => e.diasEspera);
      return {
        nombre,
        ...contar(grupo),
        esperaMaximaDias: Math.max(...esperas),
        esperaMedianaDias: mediana(esperas),
      };
    })
    .sort(
      (a, b) =>
        b.esperaMaximaDias - a.esperaMaximaDias || a.nombre.localeCompare(b.nombre, "es"),
    );
}

/**
 * Espera en la unidad que la hace legible: años cuando supera el año, y días
 * cuando no. «730 días» y «2 años» son lo mismo, pero solo uno se entiende.
 */
export function esperaLegible(dias: number): string {
  if (dias < 365) return `${dias} ${dias === 1 ? "día" : "días"}`;
  const anios = dias / 365;
  const redondeado = Math.round(anios * 10) / 10;
  return `${String(redondeado).replace(".", ",")} ${redondeado === 1 ? "año" : "años"}`;
}

export type RangoEspera = "todos" | "sobre-1-anio" | "sobre-2-anios" | "sobre-5-anios";

/** Días que hay que superar para entrar en cada rango. `todos` no exige nada. */
export const MINIMO_DEL_RANGO: Record<RangoEspera, number> = {
  todos: 0,
  "sobre-1-anio": 365,
  "sobre-2-anios": 730,
  "sobre-5-anios": 1825,
};

export const ETIQUETA_RANGO: Record<RangoEspera, string> = {
  todos: "Cualquier espera",
  "sobre-1-anio": "Más de 1 año",
  "sobre-2-anios": "Más de 2 años",
  "sobre-5-anios": "Más de 5 años",
};

/**
 * Un valor desconocido cae en `todos` en vez de vaciar la lista: un filtro mal
 * escrito en la URL se leería como «no hay pacientes», que es lo contrario de
 * lo que pasa.
 */
export function esRango(valor: string | undefined): RangoEspera {
  return valor !== undefined && valor in MINIMO_DEL_RANGO
    ? (valor as RangoEspera)
    : "todos";
}

/**
 * Deja los episodios que superan el mínimo del rango.
 *
 * La comparación es estricta: «más de un año» excluye al que lleva exactamente
 * 365 días, porque eso es lo que dice la etiqueta.
 */
export function filtrarPorRango<T extends { diasEspera: number }>(
  episodios: T[],
  rango: RangoEspera,
): T[] {
  // `todos` no es un umbral de cero: es la ausencia de filtro. Con `> 0` un
  // episodio derivado hoy quedaría fuera del tablero sin que nadie lo pidiera.
  if (rango === "todos") return episodios;
  return episodios.filter((e) => e.diasEspera > MINIMO_DEL_RANGO[rango]);
}
