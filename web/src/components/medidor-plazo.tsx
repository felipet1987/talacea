import type { Riesgo } from "@/lib/dominio/tipos";
import type { ResumenNavegacion } from "@/lib/store/consultas";

const COLOR: Record<Riesgo, string> = {
  rojo: "bg-rojo",
  ambar: "bg-ambar",
  verde: "bg-verde",
};

const ORDEN: Riesgo[] = ["rojo", "ambar", "verde"];

/**
 * La cola entera vista como una sola barra. Es lo primero que se lee al entrar:
 * cuánto de lo pendiente está contra el plazo, y cuál es el caso con menos
 * margen. La proporción es real, no decorativa.
 */
export function MedidorPlazo({ resumen }: { resumen: ResumenNavegacion }) {
  const { porRiesgo, masApremiante, pendientes } = resumen;

  if (pendientes === 0) {
    return (
      <p className="mb-4 text-xs opacity-60">
        No hay propuestas pendientes. La cola está al día.
      </p>
    );
  }

  const descripcion = ORDEN.filter((r) => porRiesgo[r] > 0)
    .map((r) => `${porRiesgo[r]} en ${r === "ambar" ? "ámbar" : r}`)
    .join(", ");

  return (
    <div className="mb-4">
      <div
        role="img"
        aria-label={`Cola pendiente: ${descripcion}`}
        className="flex h-1.5 w-full overflow-hidden rounded-full bg-tinta/10"
      >
        {ORDEN.map((riesgo) =>
          porRiesgo[riesgo] > 0 ? (
            <span
              key={riesgo}
              className={COLOR[riesgo]}
              style={{ width: `${(porRiesgo[riesgo] / pendientes) * 100}%` }}
            />
          ) : null,
        )}
      </div>

      {masApremiante && (
        <p className="mt-1.5 text-xs tabular-nums opacity-70">
          {masApremiante.especialidad},{" "}
          {masApremiante.esGes
            ? `día ${masApremiante.diaActual} de ${masApremiante.plazo}`
            : `${masApremiante.diasSinMovimiento} días sin movimiento`}
        </p>
      )}
    </div>
  );
}
