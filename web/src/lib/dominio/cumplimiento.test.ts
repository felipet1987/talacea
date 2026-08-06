import { describe, expect, it } from "vitest";
import {
  cumplimientoGlobal,
  cumplimientoPorEspecialidad,
  cumplimientoPorEstablecimiento,
  type EpisodioCumplimiento,
} from "./cumplimiento";

function ep(
  especialidad: string,
  establecimiento: string,
  opciones: { aplica?: boolean; vencido?: boolean; cerrado?: boolean } = {},
): EpisodioCumplimiento {
  return {
    especialidad,
    establecimiento,
    cerrado: opciones.cerrado ?? false,
    ges: { aplica: opciones.aplica ?? true, vencido: opciones.vencido ?? false },
  };
}

const HOSPITAL = "Hospital Regional";

describe("cumplimientoPorEspecialidad", () => {
  it("cuenta vencidos y en plazo por especialidad", () => {
    const filas = cumplimientoPorEspecialidad([
      ep("Urología", HOSPITAL, { vencido: true }),
      ep("Urología", HOSPITAL),
      ep("Neurocirugía", HOSPITAL),
    ]);

    const urologia = filas.find((f) => f.nombre === "Urología")!;
    expect(urologia.gesEnEspera).toBe(2);
    expect(urologia.vencidos).toBe(1);
    expect(urologia.enPlazo).toBe(1);
    expect(urologia.cumplimiento).toBe(50);
  });

  it("excluye los episodios egresados: ya no pueden vencer un plazo", () => {
    const filas = cumplimientoPorEspecialidad([
      ep("Urología", HOSPITAL, { vencido: true, cerrado: true }),
      ep("Urología", HOSPITAL),
    ]);

    expect(filas[0].gesEnEspera).toBe(1);
    expect(filas[0].vencidos).toBe(0);
    expect(filas[0].cumplimiento).toBe(100);
  });

  it("excluye los episodios que no son GES", () => {
    const filas = cumplimientoPorEspecialidad([
      ep("Urología", HOSPITAL, { aplica: false }),
      ep("Urología", HOSPITAL, { vencido: true }),
    ]);

    expect(filas[0].gesEnEspera).toBe(1);
    expect(filas[0].cumplimiento).toBe(0);
  });

  it("un grupo sin GES en espera no vale 100%, vale nada que medir", () => {
    const filas = cumplimientoPorEspecialidad([
      ep("Dermatología", HOSPITAL, { aplica: false }),
    ]);

    expect(filas[0].gesEnEspera).toBe(0);
    expect(filas[0].cumplimiento).toBeNull();
  });

  it("ordena primero lo que más vencidos acumula", () => {
    const filas = cumplimientoPorEspecialidad([
      ep("Urología", HOSPITAL),
      ep("Neurocirugía", HOSPITAL, { vencido: true }),
      ep("Neurocirugía", HOSPITAL, { vencido: true }),
      ep("Cardiología", HOSPITAL, { vencido: true }),
    ]);

    expect(filas.map((f) => f.nombre)).toEqual([
      "Neurocirugía",
      "Cardiología",
      "Urología",
    ]);
  });
});

describe("cumplimientoPorEstablecimiento", () => {
  it("agrupa por establecimiento y no por especialidad", () => {
    const filas = cumplimientoPorEstablecimiento([
      ep("Urología", "Hospital A", { vencido: true }),
      ep("Neurocirugía", "Hospital A"),
      ep("Urología", "Hospital B"),
    ]);

    expect(filas.map((f) => f.nombre).sort()).toEqual(["Hospital A", "Hospital B"]);
    expect(filas.find((f) => f.nombre === "Hospital A")!.gesEnEspera).toBe(2);
  });
});

describe("cumplimientoGlobal", () => {
  it("aplica la misma regla al conjunto", () => {
    const total = cumplimientoGlobal([
      ep("Urología", HOSPITAL, { vencido: true }),
      ep("Neurocirugía", "Hospital B"),
      ep("Cardiología", HOSPITAL, { cerrado: true, vencido: true }),
    ]);

    expect(total.gesEnEspera).toBe(2);
    expect(total.vencidos).toBe(1);
    expect(total.cumplimiento).toBe(50);
  });
});
