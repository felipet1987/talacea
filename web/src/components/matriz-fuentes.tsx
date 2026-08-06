import { Chip } from "@/components/ui/chip";
import type { Cobertura } from "@/lib/dominio/cobertura";
import { ETIQUETA_HITO } from "@/lib/dominio/tipos";

export function MatrizFuentes({ cobertura }: { cobertura: Cobertura }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-tinta text-left">
            <th className="px-2 py-1.5 text-xs font-semibold uppercase opacity-60">
              Hito
            </th>
            {cobertura.columnas.map((f) => (
              <th
                key={f.id}
                scope="col"
                title={f.etiqueta}
                className="w-16 px-2 py-1.5 text-xs font-semibold uppercase opacity-60"
              >
                {f.nombre}
              </th>
            ))}
            <th className="px-2 py-1.5 text-xs font-semibold uppercase opacity-60">
              Observación del contralor
            </th>
          </tr>
        </thead>
        <tbody>
          {cobertura.filas.map((fila) => (
            <tr
              key={fila.tipo}
              className={`border-b border-borde ${fila.inconsistente ? "bg-rojo/5" : ""}`}
            >
              <td className="px-2 py-2">{ETIQUETA_HITO[fila.tipo]}</td>

              {cobertura.columnas.map((f) => (
                <td key={f.id} className="px-2 py-2 text-center">
                  {fila.celdas[f.id] ? (
                    <span aria-label="registrado" className="text-verde">
                      ✓
                    </span>
                  ) : (
                    <span aria-label="sin registro" className="opacity-25">
                      —
                    </span>
                  )}
                </td>
              ))}

              <td className="px-2 py-2 text-xs">
                {fila.inconsistente && fila.observacion ? (
                  <Chip tono="rojo">{fila.observacion}</Chip>
                ) : fila.presente ? (
                  ""
                ) : (
                  <span className="opacity-50">sin registro en ninguna fuente</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
