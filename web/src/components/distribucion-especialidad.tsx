import {
  esperaLegible,
  type ResumenEspecialidadEspera,
} from "@/lib/dominio/espera";

/**
 * Cuántos esperan en cada especialidad, y en qué prioridad.
 *
 * Barras horizontales y no verticales: los nombres de especialidad son largos
 * y en vertical habría que rotarlos hasta volverlos ilegibles.
 *
 * Se reutilizan los tres colores del semáforo porque prioridad *es* un estado,
 * que es para lo que esa paleta existe. Cada segmento lleva su cifra en el
 * `aria-label` de la fila, así que la identidad nunca viaja solo en el color.
 */

const SEGMENTOS = [
  { clave: "alta" as const, etiqueta: "alta", color: "bg-rojo" },
  { clave: "media" as const, etiqueta: "media", color: "bg-ambar" },
  { clave: "baja" as const, etiqueta: "baja", color: "bg-verde" },
];

/**
 * Las cifras se pintan además de las barras: el color no puede ser el único
 * canal. Quien no distingue rojo de verde necesita leer el número.
 */
const TEXTO_SEGMENTO = {
  alta: "text-rojo",
  media: "text-ambar",
  baja: "text-verde",
} as const;

export function DistribucionEspecialidad({
  filas,
  activa,
}: {
  filas: ResumenEspecialidadEspera[];
  activa?: string;
}) {
  if (filas.length === 0) return null;

  // La escala la fija la especialidad más cargada: así los anchos se comparan
  // entre sí y no contra el ancho del contenedor.
  const techo = Math.max(...filas.map((f) => f.total));

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {filas.map((fila) => {
          const seleccionada = fila.nombre === activa;
          return (
            <li
              key={fila.nombre}
              className={`grid grid-cols-[9rem_1fr_auto_5rem] items-center gap-3 ${
                activa !== undefined && !seleccionada ? "opacity-40" : ""
              }`}
              aria-label={`${fila.nombre}: ${fila.alta} de prioridad alta, ${fila.media} media, ${fila.baja} baja. La espera más larga es de ${esperaLegible(fila.esperaMaximaDias)}.`}
            >
              <span
                className={`truncate text-xs ${seleccionada ? "font-semibold" : ""}`}
              >
                {fila.nombre}
              </span>

              <span aria-hidden className="flex h-3 items-center gap-0.5">
                {SEGMENTOS.map((segmento) => {
                  const valor = fila[segmento.clave];
                  if (valor === 0) return null;
                  return (
                    <span
                      key={segmento.clave}
                      className={`h-3 rounded-sm ${segmento.color}`}
                      style={{ width: `${(valor / techo) * 100}%` }}
                    />
                  );
                })}
              </span>

              <span className="flex gap-1.5 text-xs tabular-nums">
                {SEGMENTOS.map((segmento) => (
                  <span
                    key={segmento.clave}
                    className={`w-4 text-right ${TEXTO_SEGMENTO[segmento.clave]}`}
                    title={`Prioridad ${segmento.etiqueta}`}
                  >
                    {fila[segmento.clave]}
                  </span>
                ))}
              </span>

              <span className="text-right text-xs tabular-nums opacity-70">
                {esperaLegible(fila.esperaMaximaDias)}
              </span>
            </li>
          );
        })}
      </ul>

      <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-borde pt-2 text-xs opacity-60">
        {SEGMENTOS.map((segmento) => (
          <span key={segmento.clave} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className={`inline-block h-2 w-2 rounded-sm ${segmento.color}`}
            />
            Prioridad {segmento.etiqueta}
          </span>
        ))}
        <span>A la derecha, la espera más larga de cada especialidad.</span>
      </p>
    </div>
  );
}
