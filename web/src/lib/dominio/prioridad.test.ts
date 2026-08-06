import { describe, expect, it } from "vitest";
import type { DecisionInterconsulta, Interconsulta } from "./tipos";
import { contarDecisiones, hayDesviacion, nivelSospecha, tasaRechazo } from "./prioridad";

/** Interconsulta mínima: solo importan el estado y la decisión. */
function ic(decision: DecisionInterconsulta | null): Interconsulta {
  return {
    id: "ic-x",
    pacienteId: "pac-1",
    motivo: "cancer" as const,
    motivoConsulta: "Motivo",
    comorbilidades: "Ninguna",
    laboratorio: { hemoglobina: 13, leucocitos: 7, creatinina: 1 },
    especialidad: "Oncología",
    establecimiento: "Hospital Regional",
    prediccion: {
      probabilidadSospecha: 0.5,
      urgencia: "semi-urgente",
      diagnosticos: [],
      factores: [],
    },
    estado: decision === null ? "pendiente" : "revisada",
    decision,
    fechaIngreso: "2026-08-01",
    fechaRevision: decision === null ? null : "2026-08-02",
    justificacion: null,
    episodioId: null,
  };
}

describe("nivelSospecha", () => {
  it("sobre 0,6 es rojo", () => {
    expect(nivelSospecha(0.72)).toBe("rojo");
  });

  it("entre 0,4 y 0,6 es ámbar", () => {
    expect(nivelSospecha(0.5)).toBe("ambar");
  });

  it("0,4 o menos es verde", () => {
    expect(nivelSospecha(0.4)).toBe("verde");
    expect(nivelSospecha(0.12)).toBe("verde");
  });

  it("los bordes son estrictos: 0,6 todavía es ámbar", () => {
    expect(nivelSospecha(0.6)).toBe("ambar");
  });
});

describe("contarDecisiones", () => {
  it("cuenta cada decisión y solo las revisadas", () => {
    const conteo = contarDecisiones([
      ic("aceptada"),
      ic("aceptada"),
      ic("rechazada"),
      ic("escalada"),
      ic(null),
    ]);
    expect(conteo).toEqual({
      aceptadas: 2,
      rechazadas: 1,
      escaladas: 1,
      revisadas: 4,
    });
  });
});

describe("tasaRechazo", () => {
  it("divide las rechazadas por las revisadas", () => {
    const ics = [ic("aceptada"), ic("aceptada"), ic("rechazada"), ic(null)];
    expect(tasaRechazo(ics)).toBeCloseTo(1 / 3);
  });

  it("sin revisadas devuelve cero en vez de dividir por cero", () => {
    expect(tasaRechazo([ic(null)])).toBe(0);
    expect(tasaRechazo([])).toBe(0);
  });
});

describe("hayDesviacion", () => {
  it("el umbral exacto todavía no es desviación", () => {
    expect(hayDesviacion(0.2)).toBe(false);
  });

  it("por sobre el umbral sí lo es", () => {
    expect(hayDesviacion(0.2308)).toBe(true);
  });
});
