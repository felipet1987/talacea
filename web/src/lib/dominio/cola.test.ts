import { describe, expect, it } from "vitest";
import type { Episodio } from "./tipos";
import { filtrarCola } from "./cola";

const HOY = new Date("2026-08-05T12:00:00Z");

function item(id: string, cambios: Partial<Episodio> = {}) {
  return {
    id,
    episodio: {
      id,
      pacienteId: "p1",
      especialidad: "Traumatología",
      establecimiento: "Hospital A",
      fechaIngreso: "2026-08-01",
      fechaUltimoMovimiento: "2026-08-01",
      esGes: false,
      plazoGesDias: null,
      hitos: [],
      ...cambios,
    } satisfies Episodio,
  };
}

const ROJO = item("rojo", {
  esGes: true,
  plazoGesDias: 60,
  fechaIngreso: "2026-05-01",
});
const AMBAR = item("ambar", { fechaUltimoMovimiento: "2026-06-01" });
const VERDE = item("verde", { especialidad: "Oftalmología" });

describe("filtrarCola", () => {
  it("sin filtros devuelve todo", () => {
    expect(filtrarCola([ROJO, AMBAR, VERDE], {}, HOY)).toHaveLength(3);
  });

  it("filtra por riesgo", () => {
    const resultado = filtrarCola([ROJO, AMBAR, VERDE], { riesgo: "ambar" }, HOY);
    expect(resultado.map((i) => i.id)).toEqual(["ambar"]);
  });

  it("filtra por especialidad", () => {
    const resultado = filtrarCola(
      [ROJO, AMBAR, VERDE],
      { especialidad: "Oftalmología" },
      HOY,
    );
    expect(resultado.map((i) => i.id)).toEqual(["verde"]);
  });

  it("combina riesgo y especialidad", () => {
    const resultado = filtrarCola(
      [ROJO, AMBAR, VERDE],
      { riesgo: "rojo", especialidad: "Oftalmología" },
      HOY,
    );
    expect(resultado).toHaveLength(0);
  });
});
