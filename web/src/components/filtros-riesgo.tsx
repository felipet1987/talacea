import Link from "next/link";
import type { Riesgo } from "@/lib/dominio/tipos";

const OPCIONES: Array<{ valor: Riesgo; etiqueta: string; clase: string }> = [
  { valor: "rojo", etiqueta: "Rojo", clase: "border-rojo text-rojo" },
  { valor: "ambar", etiqueta: "Ámbar", clase: "border-ambar text-ambar" },
  { valor: "verde", etiqueta: "Verde", clase: "border-verde text-verde" },
];

export function FiltrosRiesgo({
  activo,
  conteos,
}: {
  activo?: Riesgo;
  conteos: Record<Riesgo, number>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link
        href="/cola"
        aria-current={activo ? undefined : "page"}
        className={`rounded-full border px-2.5 py-0.5 text-xs ${
          activo ? "border-tinta/40 opacity-70" : "border-tinta bg-tinta text-papel"
        }`}
      >
        Todo
      </Link>

      {OPCIONES.map((o) => (
        <Link
          key={o.valor}
          href={`/cola?riesgo=${o.valor}`}
          aria-current={activo === o.valor ? "page" : undefined}
          className={`rounded-full border px-2.5 py-0.5 text-xs ${o.clase} ${
            activo === o.valor ? "font-semibold" : "opacity-70"
          }`}
        >
          {o.etiqueta} {conteos[o.valor]}
        </Link>
      ))}
    </div>
  );
}
