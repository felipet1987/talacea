"use client";

import type { ButtonHTMLAttributes } from "react";

const TONO = {
  neutro: "border-tinta/40 text-tinta hover:bg-tinta/5",
  agente: "border-agente text-agente hover:bg-agente-fondo",
  rojo: "border-rojo text-rojo hover:bg-rojo/5",
} as const;

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  tono?: keyof typeof TONO;
}

export function Boton({ tono = "neutro", className = "", ...props }: Props) {
  return (
    <button
      {...props}
      className={`rounded border px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${TONO[tono]} ${className}`}
    />
  );
}
