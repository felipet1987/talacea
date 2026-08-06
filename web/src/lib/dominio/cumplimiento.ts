/**
 * Agregación de cumplimiento GES para la reportería.
 *
 * Opera sobre una forma mínima —lo que la fila necesita y nada más— en vez de
 * sobre el `Episodio` del contrato: así el mismo cálculo sirve tanto si el dato
 * viene de la API como del dominio interno, y la prueba no tiene que construir
 * un episodio completo para verificar un porcentaje.
 */

export interface EpisodioCumplimiento {
  especialidad: string;
  establecimiento: string;
  /** `true` cuando el episodio ya egresó: dejó de estar en espera. */
  cerrado: boolean;
  ges: { aplica: boolean; vencido: boolean };
}

export interface FilaCumplimiento {
  nombre: string;
  /** Episodios GES todavía en espera. Es el denominador del cumplimiento. */
  gesEnEspera: number;
  vencidos: number;
  enPlazo: number;
  /**
   * Porcentaje de episodios GES en espera que siguen dentro de plazo.
   *
   * `null` —y no 100— cuando el grupo no tiene ningún episodio GES en espera:
   * un grupo sin casos que garantizar no cumple perfectamente, simplemente no
   * tiene nada que medir, y pintarlo como 100% lo mostraría mejor que a uno
   * que sí garantizó y cumplió.
   */
  cumplimiento: number | null;
}

/** Ordena por incumplimiento: primero lo que más vencidos acumula. */
function porUrgencia(a: FilaCumplimiento, b: FilaCumplimiento): number {
  if (a.vencidos !== b.vencidos) return b.vencidos - a.vencidos;
  return a.nombre.localeCompare(b.nombre, "es");
}

function agrupar(
  episodios: EpisodioCumplimiento[],
  clave: (e: EpisodioCumplimiento) => string,
): FilaCumplimiento[] {
  const nombres = [...new Set(episodios.map(clave))].sort((a, b) =>
    a.localeCompare(b, "es"),
  );

  return nombres
    .map((nombre) => {
      // Solo cuenta lo que sigue esperando: un episodio egresado ya no puede
      // vencer un plazo, y dejarlo dentro diluiría el incumplimiento vigente.
      const grupo = episodios.filter(
        (e) => clave(e) === nombre && !e.cerrado && e.ges.aplica,
      );
      const vencidos = grupo.filter((e) => e.ges.vencido).length;
      const gesEnEspera = grupo.length;

      return {
        nombre,
        gesEnEspera,
        vencidos,
        enPlazo: gesEnEspera - vencidos,
        cumplimiento:
          gesEnEspera === 0
            ? null
            : Math.round(((gesEnEspera - vencidos) / gesEnEspera) * 100),
      };
    })
    .sort(porUrgencia);
}

export function cumplimientoPorEspecialidad(
  episodios: EpisodioCumplimiento[],
): FilaCumplimiento[] {
  return agrupar(episodios, (e) => e.especialidad);
}

export function cumplimientoPorEstablecimiento(
  episodios: EpisodioCumplimiento[],
): FilaCumplimiento[] {
  return agrupar(episodios, (e) => e.establecimiento);
}

/** Cumplimiento del conjunto, con la misma regla que cada fila. */
export function cumplimientoGlobal(
  episodios: EpisodioCumplimiento[],
): FilaCumplimiento {
  return agrupar(episodios, () => "Red asistencial")[0];
}
