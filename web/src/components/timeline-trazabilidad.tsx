import { Chip } from "@/components/ui/chip";
import { ETIQUETA_HITO, type Fuente, type Hito } from "@/lib/dominio/tipos";
import { fechaCorta } from "@/lib/fecha";

export function TimelineTrazabilidad({
  hitos,
  fuentes,
  diasSinMovimiento,
  propuesta,
}: {
  hitos: Hito[];
  fuentes: Fuente[];
  diasSinMovimiento: number;
  propuesta?: string;
}) {
  // Una fuente puede haber salido del catálogo sin que el hito deje de citarla:
  // en ese caso se muestra su identificador antes que nada.
  const etiqueta = (id: string) =>
    fuentes.find((f) => f.id === id)?.etiqueta ?? id;

  return (
    <ol className="flex flex-col">
      {hitos.map((hito, i) => {
        const vacio = hito.fuentes.length === 0;
        const ultimo = i === hitos.length - 1;

        return (
          <li key={hito.id} className="grid grid-cols-[16px_1fr] gap-3">
            <div className="flex flex-col items-center">
              <span
                className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                  vacio ? "border-2 border-rojo bg-superficie" : "bg-tinta"
                }`}
              />
              {!ultimo && (
                <span
                  className={`w-px flex-1 ${vacio ? "bg-rojo/50" : "bg-tinta"}`}
                  style={
                    vacio
                      ? {
                          backgroundImage:
                            "repeating-linear-gradient(var(--color-rojo) 0 4px, transparent 4px 8px)",
                          backgroundColor: "transparent",
                        }
                      : undefined
                  }
                />
              )}
            </div>

            <div className="pb-5">
              {vacio ? (
                <>
                  {/* El hueco se nombra: sin el nombre del hito no se sabe qué falta. */}
                  <p className="text-sm font-medium">{ETIQUETA_HITO[hito.tipo]}</p>
                  <p className="text-xs text-rojo">
                    ninguna fuente registró este hito · {diasSinMovimiento} días sin
                    movimiento
                  </p>
                  {propuesta && (
                    <div className="mt-1.5">
                      <Chip tono="agente">Contralor propone: {propuesta}</Chip>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className="text-sm font-medium">{ETIQUETA_HITO[hito.tipo]}</p>
                  <p className="text-xs opacity-60">
                    {hito.fuentes.map(etiqueta).join(" · ")}
                    {hito.fecha ? ` · ${fechaCorta(hito.fecha)}` : ""}
                  </p>
                  {hito.observacion && (
                    <p className="mt-1 text-xs text-rojo">{hito.observacion}</p>
                  )}
                </>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
