import { describe, expect, it } from "vitest";
import { flujoMensualMock } from "./flujo-mock";

const HOY = new Date("2026-08-05T12:00:00Z");

describe("flujoMensualMock", () => {
  it("entrega doce meses terminando en el mes de hoy", () => {
    const serie = flujoMensualMock(HOY);
    expect(serie).toHaveLength(12);
    expect(serie[11].mes).toBe("ago");
    expect(serie[0].mes).toBe("sep");
  });

  it("mantiene las tres fronteras anidadas", () => {
    for (const punto of flujoMensualMock(HOY)) {
      expect(punto.ingresosAcumulados).toBeGreaterThanOrEqual(punto.agendadosAcumulados);
      expect(punto.agendadosAcumulados).toBeGreaterThanOrEqual(punto.egresosAcumulados);
    }
  });

  it("los acumulados nunca decrecen", () => {
    const serie = flujoMensualMock(HOY);
    for (let i = 1; i < serie.length; i++) {
      expect(serie[i].ingresosAcumulados).toBeGreaterThanOrEqual(
        serie[i - 1].ingresosAcumulados,
      );
      expect(serie[i].egresosAcumulados).toBeGreaterThanOrEqual(
        serie[i - 1].egresosAcumulados,
      );
    }
  });

  it("la cola crece: al final hay más ingresados que egresados", () => {
    const ultimo = flujoMensualMock(HOY)[11];
    expect(ultimo.ingresosAcumulados).toBeGreaterThan(ultimo.egresosAcumulados);
  });

  it("ninguna serie mensual queda en cero", () => {
    for (const punto of flujoMensualMock(HOY)) {
      expect(punto.ingresos).toBeGreaterThan(0);
      expect(punto.agendamientos).toBeGreaterThan(0);
      expect(punto.egresos).toBeGreaterThan(0);
    }
  });

  it("es determinista", () => {
    expect(flujoMensualMock(HOY)).toEqual(flujoMensualMock(HOY));
  });

  it("no repite meses al cerrar el año desde un día 31", () => {
    const meses = flujoMensualMock(new Date("2026-01-31T12:00:00Z")).map((p) => p.mes);
    expect(new Set(meses).size).toBe(12);
  });
});
