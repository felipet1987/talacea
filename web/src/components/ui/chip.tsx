import type { ReactNode } from "react";

const TONO = {
  neutro: "border-tinta/40 text-tinta/70",
  agente: "border-agente text-agente",
  rojo: "border-rojo text-rojo",
  ambar: "border-ambar text-ambar",
  verde: "border-verde text-verde",
} as const;

export function Chip({
  children,
  tono = "neutro",
}: {
  children: ReactNode;
  tono?: keyof typeof TONO;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs whitespace-nowrap ${TONO[tono]}`}
    >
      {children}
    </span>
  );
}
