import type { ReactNode } from "react";

export function Tabla({
  encabezados,
  children,
}: {
  encabezados: string[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-tinta text-left">
            {/* La clave lleva el índice: dos encabezados sin rótulo colisionarían
                entre sí si se usara solo el texto. */}
            {encabezados.map((e, i) => (
              <th
                key={`${i}-${e}`}
                scope="col"
                className="px-2 py-1.5 text-xs font-semibold tracking-wide uppercase opacity-60"
              >
                {e}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Fila({
  children,
  destacada = false,
}: {
  children: ReactNode;
  destacada?: boolean;
}) {
  return (
    <tr className={`border-b border-borde ${destacada ? "bg-rojo/5" : ""}`}>
      {children}
    </tr>
  );
}

export function Celda({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <td className={`px-2 py-2 align-middle ${className}`}>{children}</td>;
}
