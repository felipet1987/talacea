import { UMBRAL_DESVIACION, type Interconsulta, type Riesgo } from "./tipos";

export interface ConteoDecisiones {
  aceptadas: number;
  rechazadas: number;
  escaladas: number;
  /** Total con decisión tomada. Es el denominador de la tasa de rechazo. */
  revisadas: number;
}

/**
 * Traduce el puntaje del modelo a los tres niveles de la escala compartida.
 *
 * Se llama **sospecha** y no prioridad: mide cuán probable es la condición que
 * el modelo sospecha, no la urgencia con que el caso debe atenderse. La lista
 * de espera sí habla de prioridad —espera acumulada, tiempo sin movimiento— y
 * son dos ejes distintos. Comparten los tres colores porque comparten la
 * escala, pero nunca el sustantivo.
 */
export function nivelSospecha(probabilidad: number): Riesgo {
  if (probabilidad > 0.6) return "rojo";
  if (probabilidad > 0.4) return "ambar";
  return "verde";
}

export function contarDecisiones(ics: Interconsulta[]): ConteoDecisiones {
  const cuenta = (d: Interconsulta["decision"]) =>
    ics.filter((ic) => ic.decision === d).length;

  const aceptadas = cuenta("aceptada");
  const rechazadas = cuenta("rechazada");
  const escaladas = cuenta("escalada");

  return {
    aceptadas,
    rechazadas,
    escaladas,
    revisadas: aceptadas + rechazadas + escaladas,
  };
}

/**
 * Proporción de recomendaciones que el médico contralor rechazó. Es la señal
 * de desviación: si el modelo se desalinea, las personas lo contradicen más.
 */
export function tasaRechazo(ics: Interconsulta[]): number {
  const { rechazadas, revisadas } = contarDecisiones(ics);
  if (revisadas === 0) return 0;
  return rechazadas / revisadas;
}

export function hayDesviacion(tasa: number): boolean {
  return tasa > UMBRAL_DESVIACION;
}
