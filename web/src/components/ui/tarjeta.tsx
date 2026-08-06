import type { ReactNode } from "react";
import type { Riesgo } from "@/lib/dominio/tipos";

const ACENTO: Record<Riesgo, string> = {
  rojo: "border-l-4 border-l-rojo",
  ambar: "border-l-4 border-l-ambar",
  verde: "border-l-4 border-l-verde",
};

export function Tarjeta({
  children,
  titulo,
  acento,
  className = "",
}: {
  children: ReactNode;
  titulo?: ReactNode;
  acento?: Riesgo;
  className?: string;
}) {
  return (
    <section
      className={`rounded-lg border border-borde bg-superficie ${acento ? ACENTO[acento] : ""} ${className}`}
    >
      {titulo && (
        <header className="border-b border-borde px-4 py-2 text-xs font-semibold tracking-wide uppercase">
          {titulo}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}
