import type { FactorShap } from "@/lib/dominio/tipos";
import { decimal } from "@/lib/numero";

/**
 * Contribución de cada variable a la predicción. La dirección viaja por tres
 * canales: el signo del número, el lado hacia el que crece la barra desde el
 * eje central, y el texto del `aria-label`. El color es el cuarto, no el único.
 */
export function FactoresShap({ factores }: { factores: FactorShap[] }) {
  // Se ordena por magnitud: lo que más pesa va arriba, empuje hacia donde
  // empuje. El máximo fija la escala para que las barras sean comparables.
  const ordenados = [...factores].sort((a, b) => Math.abs(b.peso) - Math.abs(a.peso));
  const maximo = Math.max(...ordenados.map((f) => Math.abs(f.peso)), 0.01);

  return (
    <div>
      <ul className="flex flex-col gap-2">
        {ordenados.map((factor) => {
          const aumenta = factor.peso > 0;
          const ancho = (Math.abs(factor.peso) / maximo) * 50;
          return (
            <li
              key={factor.variable}
              className="grid grid-cols-[1fr_7rem_3rem] items-center gap-2"
              aria-label={`${factor.variable} ${aumenta ? "aumenta" : "disminuye"} el riesgo en ${decimal(Math.abs(factor.peso), 2)}`}
            >
              <span className="truncate text-xs">{factor.variable}</span>
              <span aria-hidden className="relative flex h-2 items-center">
                <span className="absolute inset-y-0 left-1/2 w-px bg-borde" />
                <span
                  className={`absolute h-2 rounded-sm ${aumenta ? "bg-rojo" : "bg-verde"}`}
                  style={
                    aumenta
                      ? { left: "50%", width: `${ancho}%` }
                      : { right: "50%", width: `${ancho}%` }
                  }
                />
              </span>
              <span className="text-right font-mono text-xs tabular-nums opacity-70">
                {aumenta ? "+" : "−"}
                {decimal(Math.abs(factor.peso), 2)}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 border-t border-borde pt-2 text-xs opacity-60">
        A la derecha, lo que aumenta el riesgo. A la izquierda, lo que lo disminuye.
      </p>
    </div>
  );
}
