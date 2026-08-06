import Link from "next/link";
import { FilaEpisodio } from "@/components/fila-episodio";
import { PanelAgentes } from "@/components/panel-agentes";
import { Tabla } from "@/components/ui/tabla";
import { obtenerListas } from "@/lib/api/cliente";

export default async function ListasPage({
  searchParams,
}: {
  searchParams: Promise<{ especialidad?: string; caso?: string }>;
}) {
  const { especialidad, caso } = await searchParams;
  // El panel lateral ya no necesita el catalogo de fuentes: la trazabilidad
  // vive en la ficha, que es donde el contrato envia los hitos.
  const { especialidades, items } = await obtenerListas(especialidad);

  const seleccionado = items.find((i) => i.id === caso) ?? items[0] ?? null;

  /** Enlace al panel de un caso, conservando el filtro de especialidad activo. */
  const enlaceCaso = (episodioId: string) => {
    const parametros = new URLSearchParams();
    if (especialidad) parametros.set("especialidad", especialidad);
    parametros.set("caso", episodioId);
    return `/listas?${parametros.toString()}`;
  };

  return (
    <div className="flex gap-0">
      <div className="min-w-0 flex-1 pr-4">
        <h1 className="mb-1 text-lg font-semibold">
          {especialidad ?? "Todas las especialidades"} · {items.length} casos
        </h1>

        <div className="mb-4 flex flex-wrap gap-1.5">
          <Link
            href="/listas"
            className={`rounded-full border px-2.5 py-0.5 text-xs ${
              especialidad ? "border-tinta/40 opacity-70" : "border-tinta bg-tinta text-papel"
            }`}
          >
            Todas
          </Link>
          {especialidades.map((e) => (
            <Link
              key={e.nombre}
              href={`/listas?especialidad=${encodeURIComponent(e.nombre)}`}
              className={`rounded-full border px-2.5 py-0.5 text-xs ${
                especialidad === e.nombre
                  ? "border-tinta bg-tinta text-papel"
                  : "border-tinta/40 opacity-70"
              }`}
            >
              {e.nombre} ({e.enEspera}
              {e.rojos > 0 ? ` · ${e.rojos} ${e.rojos === 1 ? "rojo" : "rojos"}` : ""})
            </Link>
          ))}
        </div>

        <Tabla
          encabezados={["Nivel", "Paciente", "Especialidad", "Espera", "Plazo", "Por qué"]}
        >
          {items.map((item) => (
            <FilaEpisodio
              key={item.id}
              item={item}
              accion={
                <Link
                  href={enlaceCaso(item.id)}
                  aria-label={`Ver por qué se priorizó a ${item.paciente.nombre}`}
                  className={`underline ${
                    item.id === seleccionado?.id ? "" : "opacity-60"
                  }`}
                >
                  ¿por qué?
                </Link>
              }
            />
          ))}
        </Tabla>
      </div>

      <PanelAgentes item={seleccionado} />
    </div>
  );
}
