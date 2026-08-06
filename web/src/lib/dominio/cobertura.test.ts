import { describe, expect, it } from "vitest";
import type { Fuente, Hito } from "./tipos";
import { coberturaFuentes } from "./cobertura";

function hito(cambios: Partial<Hito> & Pick<Hito, "tipo">): Hito {
  return {
    id: `h-${cambios.tipo}`,
    episodioId: "e1",
    fecha: "2026-03-12",
    fuentes: [],
    inconsistente: false,
    observacion: null,
    ...cambios,
  };
}

/** Las cuatro fuentes canónicas del prototipo, como catálogo del store. */
const FUENTES: Fuente[] = [
  { id: "HIS", nombre: "HIS", etiqueta: "HIS · ficha clínica", salud: "verde", ultimaLecturaMin: 4, registros: 1204, detalle: "" },
  { id: "SIGTE", nombre: "SIGTE", etiqueta: "SIGTE / RNLE", salud: "verde", ultimaLecturaMin: 22, registros: 318, detalle: "" },
  { id: "EXCEL_SOME", nombre: "Excel", etiqueta: "Correo + Excel SOME", salud: "ambar", ultimaLecturaMin: 95, registros: 87, detalle: "" },
  { id: "PDF", nombre: "PDF", etiqueta: "PDF escaneados", salud: "rojo", ultimaLecturaMin: 180, registros: 42, detalle: "" },
];

describe("coberturaFuentes", () => {
  it("devuelve una fila por cada hito de la ruta, en orden", () => {
    const cobertura = coberturaFuentes([hito({ tipo: "atencion" })], FUENTES);
    expect(cobertura.filas.map((f) => f.tipo)).toEqual([
      "derivacion",
      "priorizacion",
      "agendamiento",
      "atencion",
      "egreso",
    ]);
  });

  it("marca qué fuentes respaldan cada hito", () => {
    const cobertura = coberturaFuentes([
      hito({ tipo: "derivacion", fuentes: ["HIS", "SIGTE"] }),
    ], FUENTES);
    const fila = cobertura.filas.find((f) => f.tipo === "derivacion")!;
    expect(fila.celdas).toEqual({
      HIS: true,
      SIGTE: true,
      EXCEL_SOME: false,
      PDF: false,
    });
  });

  it("un hito ausente no tiene ninguna fuente ni fecha", () => {
    const cobertura = coberturaFuentes([], FUENTES);
    const fila = cobertura.filas.find((f) => f.tipo === "egreso")!;
    expect(fila.presente).toBe(false);
    expect(fila.fecha).toBeNull();
  });

  it("cuenta las inconsistencias entre fuentes", () => {
    const cobertura = coberturaFuentes([
      hito({ tipo: "derivacion", fuentes: ["HIS"] }),
      hito({ tipo: "agendamiento", fuentes: ["HIS", "EXCEL_SOME"], inconsistente: true }),
    ], FUENTES);
    expect(cobertura.inconsistencias).toBe(1);
  });

  it("calcula el porcentaje de hitos con al menos una fuente", () => {
    const cobertura = coberturaFuentes([
      hito({ tipo: "derivacion", fuentes: ["HIS"] }),
      hito({ tipo: "priorizacion", fuentes: ["SIGTE"] }),
    ], FUENTES);
    // 2 de 5 hitos respaldados.
    expect(cobertura.porcentaje).toBe(40);
  });
  it("una fuente recién conectada aparece como columna vacía", () => {
    const nueva: Fuente = {
      id: "LAB",
      nombre: "Lab",
      etiqueta: "Laboratorio clínico",
      salud: "verde",
      ultimaLecturaMin: 1,
      registros: 0,
      detalle: "",
    };
    const cobertura = coberturaFuentes(
      [hito({ tipo: "derivacion", fuentes: ["HIS"] })],
      [...FUENTES, nueva],
    );
    expect(cobertura.columnas.map((c) => c.id)).toContain("LAB");
    expect(cobertura.filas.every((f) => f.celdas.LAB === false)).toBe(true);
  });

  it("conserva como columna una fuente citada por un hito pero ausente del catálogo", () => {
    // Perder en silencio el respaldo de un hito es justo lo que esta vista evita.
    const cobertura = coberturaFuentes(
      [hito({ tipo: "derivacion", fuentes: ["SISTEMA_ANTIGUO"] })],
      FUENTES,
    );
    const fila = cobertura.filas.find((f) => f.tipo === "derivacion")!;
    expect(fila.celdas.SISTEMA_ANTIGUO).toBe(true);
    expect(fila.presente).toBe(true);
    expect(cobertura.columnas.find((c) => c.id === "SISTEMA_ANTIGUO")?.etiqueta)
      .toContain("fuera del catálogo");
  });
});
