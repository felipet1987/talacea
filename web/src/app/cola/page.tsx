import { FiltrosRiesgo } from "@/components/filtros-riesgo";
import { TarjetaPropuesta } from "@/components/tarjeta-propuesta";
import type { Riesgo } from "@/lib/dominio/tipos";
import { obtenerCola } from "@/lib/store/consultas";

const RIESGOS: Riesgo[] = ["rojo", "ambar", "verde"];

function esRiesgo(valor: string | undefined): valor is Riesgo {
  return valor !== undefined && RIESGOS.includes(valor as Riesgo);
}

export default async function ColaPage({
  searchParams,
}: {
  searchParams: Promise<{ riesgo?: string }>;
}) {
  const { riesgo } = await searchParams;
  const filtro = esRiesgo(riesgo) ? riesgo : undefined;

  const todo = obtenerCola({});
  const items = filtro ? todo.filter((i) => i.riesgo === filtro) : todo;

  const conteos = {
    rojo: todo.filter((i) => i.riesgo === "rojo").length,
    ambar: todo.filter((i) => i.riesgo === "ambar").length,
    verde: todo.filter((i) => i.riesgo === "verde").length,
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Mi cola</h1>
        <p className="text-xs opacity-60">
          Priorizada por el Contralor · {todo.length} propuestas pendientes
        </p>
      </div>

      <FiltrosRiesgo activo={filtro} conteos={conteos} />

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-borde p-6 text-center text-sm opacity-60">
          No hay propuestas pendientes con este filtro.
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
