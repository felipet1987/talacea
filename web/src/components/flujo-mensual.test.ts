/**
 * El gráfico es SVG calculado a mano, así que lo que se verifica aquí es su
 * geometría: que las bandas no se crucen, que nada se salga del lienzo y que
 * las etiquetas tengan espacio. Las constantes replican las de
 * `flujo-mensual.tsx`; si allá cambian, estas pruebas dejan de describirlo.
 */

import { describe, expect, it } from "vitest";
import { flujoMensualMock } from "@/lib/data/flujo-mock";

const ANCHO = 720, ALTO = 240;
const M = { arriba: 12, derecha: 12, abajo: 26, izquierda: 44 };
const CUERPO = ALTO - M.arriba - M.abajo;

describe("geometría del diagrama de flujo acumulado", () => {
  const serie = flujoMensualMock(new Date("2026-08-05T12:00:00Z"));
  const techo = Math.max(...serie.map((p) => p.ingresosAcumulados));
  const y = (v: number) => M.arriba + CUERPO - (v / techo) * CUERPO;

  it("las tres fronteras no se cruzan en ningún mes", () => {
    for (const p of serie) {
      expect(y(p.ingresosAcumulados)).toBeLessThanOrEqual(y(p.agendadosAcumulados));
      expect(y(p.agendadosAcumulados)).toBeLessThanOrEqual(y(p.egresosAcumulados));
    }
  });

  it("todo queda dentro del área dibujable", () => {
    for (const p of serie) {
      for (const v of [p.ingresosAcumulados, p.agendadosAcumulados, p.egresosAcumulados]) {
        expect(y(v)).toBeGreaterThanOrEqual(M.arriba);
        expect(y(v)).toBeLessThanOrEqual(M.arriba + CUERPO);
      }
    }
  });

  it("las etiquetas de mes no se pisan: hay holgura de sobra entre ellas", () => {
    const paso = (ANCHO - M.izquierda - M.derecha) / (serie.length - 1);
    // Tres letras a 10px ocupan ~18px; el paso debe superarlo con margen.
    expect(paso).toBeGreaterThan(30);
  });

  it("la banda superior engorda: la cola crece, que es lo que se quiere leer", () => {
    const grosor = (p: (typeof serie)[number]) =>
      p.ingresosAcumulados - p.agendadosAcumulados;
    expect(grosor(serie[11])).toBeGreaterThan(grosor(serie[0]));
  });
});
