import type { Riesgo } from "@/lib/dominio/tipos";

const COLOR: Record<Riesgo, string> = {
  rojo: "bg-rojo",
  ambar: "bg-ambar",
  verde: "bg-verde",
};

export const ETIQUETA_RIESGO: Record<Riesgo, string> = {
  rojo: "Riesgo rojo",
  ambar: "Riesgo ámbar",
  verde: "Riesgo verde",
};

/** Nombre corto del nivel, para acompañar al punto en las filas de tabla. */
export const NIVEL_CORTO: Record<Riesgo, string> = {
  rojo: "Rojo",
  ambar: "Ámbar",
  verde: "Verde",
};

export function Semaforo({
  riesgo,
  tamano = "normal",
  conNivel = false,
}: {
  riesgo: Riesgo;
  tamano?: "normal" | "grande";
  /** Imprime el nombre del nivel junto al punto: el color deja de ser el único canal. */
  conNivel?: boolean;
}) {
  const lado = tamano === "grande" ? "h-3.5 w-3.5" : "h-2.5 w-2.5";

  const punto = (
    <span
      role="img"
      aria-label={ETIQUETA_RIESGO[riesgo]}
      className={`inline-block shrink-0 rounded-full ${lado} ${COLOR[riesgo]}`}
    />
  );

  if (!conNivel) return punto;

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {punto}
      {/* El texto duplica lo que ya dice el `aria-label`: se oculta al lector. */}
      <span aria-hidden className="text-xs">
        {NIVEL_CORTO[riesgo]}
      </span>
    </span>
  );
}
