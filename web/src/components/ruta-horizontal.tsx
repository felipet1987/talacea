import type { Cobertura } from "@/lib/dominio/cobertura";
import { ETIQUETA_HITO } from "@/lib/dominio/tipos";

export function RutaHorizontal({ cobertura }: { cobertura: Cobertura }) {
  return (
    <ol className="flex items-start gap-1.5">
      {cobertura.filas.map((fila, i) => (
        <li key={fila.tipo} className="flex flex-1 items-start gap-1.5">
          <div className="flex flex-1 flex-col items-center gap-1.5">
            <span
              aria-hidden
              className={`h-3.5 w-3.5 rounded-full ${
                fila.inconsistente
                  ? "bg-rojo"
                  : fila.presente
                    ? "bg-verde"
                    : "border-2 border-borde bg-superficie"
              }`}
            />
            <span
              className={`text-center text-xs ${fila.presente ? "" : "opacity-50"}`}
            >
              {ETIQUETA_HITO[fila.tipo]}
              <span className="sr-only">
                {fila.inconsistente
                  ? " registrado, con datos que no coinciden entre fuentes"
                  : fila.presente
                    ? " registrado"
                    : " sin registro"}
              </span>
            </span>
          </div>

          {i < cobertura.filas.length - 1 && (
            <span
              aria-hidden
              className={`mt-1.5 h-px flex-1 ${
                cobertura.filas[i + 1].presente ? "bg-tinta" : "bg-borde"
              }`}
            />
          )}
        </li>
      ))}
    </ol>
  );
}
