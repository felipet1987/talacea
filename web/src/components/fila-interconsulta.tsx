import Link from "next/link";
import { Chip } from "@/components/ui/chip";
import { Semaforo } from "@/components/ui/semaforo";
import {
  ETIQUETA_DECISION,
  ETIQUETA_MOTIVO,
  ETIQUETA_URGENCIA,
  type Riesgo,
} from "@/lib/dominio/tipos";
import { porcentaje } from "@/lib/numero";
import type { ItemInterconsulta } from "@/lib/store/consultas";

/** Grado de sospecha del modelo. No es la prioridad del caso en la lista. */
const ETIQUETA_SOSPECHA: Record<Riesgo, string> = {
  rojo: "Sospecha alta",
  ambar: "Sospecha media",
  verde: "Sospecha baja",
};

const TONO_DECISION = {
  aceptada: "verde",
  rechazada: "rojo",
  escalada: "ambar",
} as const;

const BORDE_NIVEL: Record<Riesgo, string> = {
  rojo: "border-l-4 border-l-rojo",
  ambar: "border-l-4 border-l-ambar",
  verde: "border-l-4 border-l-verde",
};

export function FilaInterconsulta({ item }: { item: ItemInterconsulta }) {
  const { interconsulta: ic, paciente, nivel } = item;
  const pendiente = ic.estado === "pendiente";

  return (
    <article
      className={`rounded-lg border border-borde bg-superficie ${BORDE_NIVEL[nivel]}`}
    >
      <Link
        href={`/agentes/priorizador/${ic.id}`}
        className="block p-4 hover:bg-tinta/5"
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold">{paciente.nombre}</span>
          {pendiente ? (
            <Chip tono="ambar">Pendiente</Chip>
          ) : (
            <Chip tono={TONO_DECISION[ic.decision!]}>
              {ETIQUETA_DECISION[ic.decision!]}
            </Chip>
          )}
        </div>

        <p className="mb-3 text-sm opacity-80">{ic.motivoConsulta}</p>

        <div className="flex flex-wrap items-baseline gap-3">
          <span className="text-2xl font-semibold tabular-nums">
            {porcentaje(ic.prediccion.probabilidadSospecha)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs">
            <Semaforo riesgo={nivel} />
            {ETIQUETA_SOSPECHA[nivel]}
          </span>
          <span className="text-xs opacity-60">
            {ETIQUETA_MOTIVO[ic.motivo]} · {ETIQUETA_URGENCIA[ic.prediccion.urgencia]} ·{" "}
            {ic.especialidad}
          </span>
        </div>
      </Link>
    </article>
  );
}
