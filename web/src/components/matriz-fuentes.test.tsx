import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { coberturaFuentes } from "@/lib/dominio/cobertura";
import type { Fuente, Hito } from "@/lib/dominio/tipos";
import { MatrizFuentes } from "./matriz-fuentes";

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

const FUENTES: Fuente[] = [
  { id: "HIS", nombre: "HIS", etiqueta: "HIS · ficha clínica", salud: "verde", ultimaLecturaMin: 4, registros: 1204, detalle: "" },
  { id: "SIGTE", nombre: "SIGTE", etiqueta: "SIGTE / RNLE", salud: "verde", ultimaLecturaMin: 22, registros: 318, detalle: "" },
  { id: "EXCEL_SOME", nombre: "Excel", etiqueta: "Correo + Excel SOME", salud: "ambar", ultimaLecturaMin: 95, registros: 87, detalle: "" },
  { id: "PDF", nombre: "PDF", etiqueta: "PDF escaneados", salud: "rojo", ultimaLecturaMin: 180, registros: 42, detalle: "" },
];

describe("MatrizFuentes", () => {
  it("marca con texto accesible las celdas presentes y ausentes", () => {
    const cobertura = coberturaFuentes([hito({ tipo: "derivacion", fuentes: ["HIS"] })], FUENTES);
    render(<MatrizFuentes cobertura={cobertura} />);
    expect(screen.getAllByLabelText("registrado").length).toBe(1);
    expect(screen.getAllByLabelText("sin registro").length).toBe(19);
  });

  it("destaca la fila inconsistente y explica el motivo", () => {
    const cobertura = coberturaFuentes([
      hito({
        tipo: "agendamiento",
        fuentes: ["HIS", "EXCEL_SOME"],
        inconsistente: true,
        observacion: "fechas distintas entre fuentes",
      }),
    ], FUENTES);
    render(<MatrizFuentes cobertura={cobertura} />);
    expect(screen.getByText(/fechas distintas entre fuentes/i)).toBeInTheDocument();
  });
});
