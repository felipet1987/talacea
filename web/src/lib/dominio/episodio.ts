import type { Episodio } from "./tipos";

/**
 * Un episodio está cerrado cuando su hito de egreso quedó efectivamente
 * registrado, es decir, cuando al menos una fuente lo respalda. Un egreso sin
 * ninguna fuente es un vacío de trazabilidad, no un cierre: el paciente sigue
 * contando como en espera hasta que alguna fuente lo confirme.
 */
export function episodioCerrado(episodio: Episodio): boolean {
  return episodio.hitos.some((h) => h.tipo === "egreso" && h.fuentes.length > 0);
}
