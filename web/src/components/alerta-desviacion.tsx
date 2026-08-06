import { UMBRAL_DESVIACION } from "@/lib/dominio/tipos";
import { porcentaje } from "@/lib/numero";

export function AlertaDesviacion({ tasa }: { tasa: number }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-ambar border-l-4 border-l-ambar bg-ambar/5 p-4"
    >
      <p className="text-sm font-semibold">Posible desviación del modelo</p>
      <p className="mt-1 text-sm opacity-80">
        La tasa de rechazo médico ({porcentaje(tasa, 1)}) supera el umbral definido de{" "}
        {porcentaje(UMBRAL_DESVIACION)}. Conviene revisar el modelo antes de seguir
        apoyándose en su puntaje.
      </p>
    </div>
  );
}
