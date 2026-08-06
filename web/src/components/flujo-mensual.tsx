"use client";

import { useState } from "react";
import type { PuntoFlujo } from "@/lib/api/contrato";

/**
 * Diagrama de flujo acumulado de la lista de espera.
 *
 * Las tres series son fronteras anidadas —ingresados ≥ agendados ≥ egresados—,
 * y lo que se lee no son las líneas sino el **grosor entre ellas**: cuánta gente
 * hay parada en cada estado. Si la banda superior engorda mes a mes, la cola
 * crece aunque se esté agendando y egresando todos los meses.
 *
 * La rampa es secuencial de un solo tono y no las tres del semáforo: aquí los
 * estados son un avance por la ruta, no niveles de gravedad, y reutilizar rojo
 * o ámbar haría que el mismo color significara dos cosas distintas en dos
 * pantallas. Los pasos están validados contra la superficie clara.
 */

const BANDAS = [
  {
    clave: "espera" as const,
    etiqueta: "En espera de agendamiento",
    color: "#b9a2f2",
  },
  {
    clave: "agendados" as const,
    etiqueta: "Agendados, sin egresar",
    color: "#8272cd",
  },
  { clave: "egresados" as const, etiqueta: "Egresados", color: "#5342a8" },
];

const ANCHO = 720;
const ALTO = 240;
const MARGEN = { arriba: 12, derecha: 12, abajo: 26, izquierda: 44 };
const TRAZO = ANCHO - MARGEN.izquierda - MARGEN.derecha;
const CUERPO = ALTO - MARGEN.arriba - MARGEN.abajo;

interface Tramo {
  espera: number;
  agendados: number;
  egresados: number;
}

function tramos(punto: PuntoFlujo): Tramo {
  return {
    espera: punto.ingresosAcumulados - punto.agendadosAcumulados,
    agendados: punto.agendadosAcumulados - punto.egresosAcumulados,
    egresados: punto.egresosAcumulados,
  };
}

export function FlujoMensual({ serie }: { serie: PuntoFlujo[] }) {
  const [activo, setActivo] = useState<number | null>(null);

  if (serie.length === 0) return null;

  const techo = Math.max(...serie.map((p) => p.ingresosAcumulados));
  const x = (i: number) =>
    MARGEN.izquierda + (i / (serie.length - 1)) * TRAZO;
  const y = (valor: number) =>
    MARGEN.arriba + CUERPO - (valor / techo) * CUERPO;

  // Las bandas se apilan de abajo hacia arriba: egresados, agendados, espera.
  const areas = [
    { ...BANDAS[2], desde: () => 0, hasta: (p: PuntoFlujo) => p.egresosAcumulados },
    {
      ...BANDAS[1],
      desde: (p: PuntoFlujo) => p.egresosAcumulados,
      hasta: (p: PuntoFlujo) => p.agendadosAcumulados,
    },
    {
      ...BANDAS[0],
      desde: (p: PuntoFlujo) => p.agendadosAcumulados,
      hasta: (p: PuntoFlujo) => p.ingresosAcumulados,
    },
  ];

  const ultimo = serie[serie.length - 1];
  const finales = tramos(ultimo);

  return (
    <div className="flex flex-col gap-3">
      {/* El resumen va en `aria-label` y no en un `<title>` dentro del SVG:
          React 19 trata `<title>` como metadata del documento y lo eleva al
          `<head>`, dejando el gráfico sin nombre accesible. */}
      <svg
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="w-full"
        role="img"
        aria-label={`Flujo acumulado de los últimos ${serie.length} meses. Al cierre: ${finales.espera} en espera de agendamiento, ${finales.agendados} agendados sin egresar y ${finales.egresados} egresados.`}
        onMouseLeave={() => setActivo(null)}
      >

        {/* Eje vertical: tres marcas bastan para dar escala sin competir. */}
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line
              x1={MARGEN.izquierda}
              x2={ANCHO - MARGEN.derecha}
              y1={y(techo * f)}
              y2={y(techo * f)}
              stroke="var(--color-borde)"
              strokeWidth={1}
            />
            <text
              x={MARGEN.izquierda - 8}
              y={y(techo * f) + 4}
              textAnchor="end"
              className="fill-current text-[10px] opacity-50"
            >
              {Math.round(techo * f)}
            </text>
          </g>
        ))}

        {areas.map((area) => {
          const arriba = serie
            .map((p, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(area.hasta(p))}`)
            .join(" ");
          const abajo = [...serie]
            .reverse()
            .map((p, i) => `L ${x(serie.length - 1 - i)} ${y(area.desde(p))}`)
            .join(" ");
          return (
            <path
              key={area.clave}
              d={`${arriba} ${abajo} Z`}
              fill={area.color}
              // Separador de 2px del color de la superficie entre bandas: sin él
              // dos violetas contiguos se leen como una sola masa.
              stroke="var(--color-superficie)"
              strokeWidth={2}
            />
          );
        })}

        {serie.map((punto, i) => (
          <g key={punto.mes + i}>
            <rect
              x={x(i) - TRAZO / (serie.length - 1) / 2}
              y={MARGEN.arriba}
              width={TRAZO / (serie.length - 1)}
              height={CUERPO}
              fill="transparent"
              onMouseEnter={() => setActivo(i)}
            />
            <text
              x={x(i)}
              y={ALTO - 8}
              textAnchor="middle"
              className={`fill-current text-[10px] ${activo === i ? "opacity-100" : "opacity-50"}`}
            >
              {punto.mes}
            </text>
          </g>
        ))}

        {activo !== null && (
          <line
            x1={x(activo)}
            x2={x(activo)}
            y1={MARGEN.arriba}
            y2={MARGEN.arriba + CUERPO}
            stroke="var(--color-tinta)"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        )}
      </svg>

      {activo !== null && (
        <p className="text-xs" role="status">
          <span className="font-semibold">{serie[activo].mes}</span>
          {BANDAS.map((banda) => (
            <span key={banda.clave} className="ml-3 inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="inline-block h-2 w-2 rounded-sm"
                style={{ background: banda.color }}
              />
              {banda.etiqueta}: {tramos(serie[activo])[banda.clave]}
            </span>
          ))}
        </p>
      )}

      {/* Leyenda con la cifra de cierre: la identidad nunca viaja solo en el
          color, y el número da el relieve que el paso claro necesita. */}
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
        {BANDAS.map((banda) => (
          <li key={banda.clave} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ background: banda.color }}
            />
            <span className="opacity-70">{banda.etiqueta}</span>
            <span className="font-semibold tabular-nums">
              {finales[banda.clave]}
            </span>
          </li>
        ))}
      </ul>

      <details className="text-xs">
        <summary className="cursor-pointer opacity-60">Ver los datos en tabla</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-tinta text-left">
                <th className="py-1 font-semibold">Mes</th>
                {BANDAS.map((b) => (
                  <th key={b.clave} className="py-1 font-semibold">
                    {b.etiqueta}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {serie.map((punto, i) => {
                const t = tramos(punto);
                return (
                  <tr key={punto.mes + i} className="border-t border-borde">
                    <td className="py-1">{punto.mes}</td>
                    <td className="py-1 tabular-nums">{t.espera}</td>
                    <td className="py-1 tabular-nums">{t.agendados}</td>
                    <td className="py-1 tabular-nums">{t.egresados}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
