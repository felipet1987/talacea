import { ConsolaFuentes } from "@/components/consola-fuentes";
import { obtenerFuentes } from "@/lib/store/consultas";

export default function RecolectorPage() {
  const { fuentes } = obtenerFuentes();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Agente Recolector · fuentes</h1>
        <p className="text-xs opacity-60">
          Estado de la ingesta y casos que el agente no pudo resolver solo
        </p>
      </div>

      <ConsolaFuentes fuentes={fuentes} />
    </div>
  );
}
