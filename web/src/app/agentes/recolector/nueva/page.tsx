import Link from "next/link";
import { FormularioFuente } from "@/components/formulario-fuente";

export default function NuevaFuentePage() {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/agentes/recolector" className="text-xs opacity-60 hover:underline">
          ← Fuentes
        </Link>
        <h1 className="mt-1 text-lg font-semibold">Conectar una fuente</h1>
        <p className="text-xs opacity-60">
          El Recolector leerá de ella junto con las demás y cruzará sus registros
          con la ruta de cada paciente.
        </p>
      </div>

      <FormularioFuente />
    </div>
  );
}
