import Link from "next/link";
import { TarjetaPropuesta } from "@/components/tarjeta-propuesta";
import { obtenerCola } from "@/lib/store/consultas";

export default function ContralorPage() {
  const items = obtenerCola({});
  const rojos = items.filter((i) => i.riesgo === "rojo");

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Agente Contralor · alertas</h1>
        <p className="text-xs opacity-60">
          {items.length} {items.length === 1 ? "caso levantado" : "casos levantados"} ·{" "}
          {rojos.length} en rojo. Ninguna acción se ejecuta sin aprobación.
        </p>
      </div>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-borde p-6 text-center text-sm opacity-60">
          El Contralor no tiene alertas abiertas.{" "}
          <Link href="/aprobaciones" className="underline">
            Ver el registro de auditoría
          </Link>
        </p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {items.map((item) => (
            <TarjetaPropuesta key={item.propuesta.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
