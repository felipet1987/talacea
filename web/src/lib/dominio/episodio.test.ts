import { describe, expect, it } from "vitest";
import { episodioCerrado } from "./episodio";
import type { Episodio, Hito, TipoHito } from "./tipos";

function hito(tipo: TipoHito, fuentes: Hito["fuentes"]): Hito {
  return {
    id: `h-${tipo}`,
    episodioId: "e1",
    tipo,
    fecha: "2026-07-30",
    fuentes,
    inconsistente: false,
    observacion: null,
  };
}

function episodio(hitos: Hito[]): Episodio {
  return {
    id: "e1",
    pacienteId: "p1",
    especialidad: "Nefrología",
    establecimiento: "Hospital Regional",
    fechaIngreso: "2026-03-01",
    fechaUltimoMovimiento: "2026-07-30",
    esGes: false,
    plazoGesDias: null,
    hitos,
  };
}

describe("episodioCerrado", () => {
  it("está cerrado cuando el egreso tiene al menos una fuente", () => {
    expect(
      episodioCerrado(episodio([hito("atencion", ["HIS"]), hito("egreso", ["HIS"])])),
    ).toBe(true);
  });

  it("no está cerrado cuando el egreso no tiene ninguna fuente", () => {
    expect(episodioCerrado(episodio([hito("egreso", [])]))).toBe(false);
  });

  it("no está cerrado cuando no hay hito de egreso", () => {
    expect(episodioCerrado(episodio([hito("derivacion", ["SIGTE"])]))).toBe(false);
  });
});
