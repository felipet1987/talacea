/**
 * Formato numérico es-CL: coma decimal y punto de miles.
 *
 * Se arma con `Intl` y no con `toFixed().replace('.', ',')`, que en cuanto
 * aparece un separador de miles produce un resultado incorrecto. El signo de
 * porcentaje se pega a mano porque el estilo `percent` de es-CL antepone un
 * espacio duro que aquí no se quiere.
 */
export function decimal(valor: number, decimales: number): string {
  return new Intl.NumberFormat("es-CL", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(valor);
}

/** Recibe una fracción entre 0 y 1: `porcentaje(0.72)` es `"72%"`. */
export function porcentaje(valor: number, decimales = 0): string {
  return `${decimal(valor * 100, decimales)}%`;
}
