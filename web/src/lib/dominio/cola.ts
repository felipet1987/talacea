import { clasificarRiesgo } from "./riesgo";
import type { Episodio, Riesgo } from "./tipos";

export interface FiltrosCola {
  riesgo?: Riesgo;
  especialidad?: string;
}

/**
 * Filtra cualquier colección cuyos elementos envuelvan un episodio. Genérico
 * para servir tanto a la cola de trabajo como al listado por especialidad.
 */
export function filtrarCola<T extends { episodio: Episodio }>(
  items: T[],
  filtros: FiltrosCola,
  hoy: Date,
): T[] {
  return items.filter((item) => {
    if (filtros.riesgo && clasificarRiesgo(item.episodio, hoy) !== filtros.riesgo) {
      return false;
    }
    if (filtros.especialidad && item.episodio.especialidad !== filtros.especialidad) {
      return false;
    }
    return true;
  });
}
