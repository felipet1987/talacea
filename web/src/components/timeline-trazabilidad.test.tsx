import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Fuente, Hito } from "@/lib/dominio/tipos";
import { TimelineTrazabilidad } from "./timeline-trazabilidad";

const HITOS: Hito[] = [
  {
    id: "h1",
    episodioId: "e1",
    tipo: "derivacion",
    fecha: "2026-03-12",
    fuentes: ["SIGTE"],
    inconsistente: false,
    observacion: null,
  },
  {
    id: "h2",
    episodioId: "e1",
    tipo: "agendamiento",
    fecha: null,
    fuentes: [],
    inconsistente: false,
    observacion: null,
  },
];

const FUENTES: Fuente[] = [
  { id: "HIS", nombre: "HIS", etiqueta: "HIS · ficha clínica", salud: "verde", ultimaLecturaMin: 4, registros: 1204, detalle: "" },
  { id: "SIGTE", nombre: "SIGTE", etiqueta: "SIGTE / RNLE", salud: "verde", ultimaLecturaMin: 22, registros: 318, detalle: "" },
  { id: "EXCEL_SOME", nombre: "Excel", etiqueta: "Correo + Excel SOME", salud: "ambar", ultimaLecturaMin: 95, registros: 87, detalle: "" },
  { id: "PDF", nombre: "PDF", etiqueta: "PDF escaneados", salud: "rojo", ultimaLecturaMin: 180, registros: 42, detalle: "" },
];

describe("TimelineTrazabilidad", () => {
  it("muestra la fuente y la fecha de cada hito registrado", () => {
    render(<TimelineTrazabilidad hitos={HITOS} fuentes={FUENTES} diasSinMovimiento={10} />);
    expect(screen.getByText(/SIGTE/)).toBeInTheDocument();
    expect(screen.getByText(/12 mar 2026/)).toBeInTheDocument();
  });

  it("nombra el hito que falta y lo marca como vacío de trazabilidad", () => {
    render(<TimelineTrazabilidad hitos={HITOS} fuentes={FUENTES} diasSinMovimiento={42} />);
    expect(screen.getByText("Agendamiento")).toBeInTheDocument();
    expect(
      screen.getByText(/ninguna fuente registró este hito · 42 días sin movimiento/i),
    ).toBeInTheDocument();
  });

  it("distingue dos hitos vacíos por su nombre, no solo por los días", () => {
    const segundoVacio = { ...HITOS[1], id: "h3", tipo: "atencion" as const };
    render(
      <TimelineTrazabilidad hitos={[...HITOS, segundoVacio]} fuentes={FUENTES} diasSinMovimiento={42} />,
    );
    expect(screen.getByText("Agendamiento")).toBeInTheDocument();
    expect(screen.getByText("Atención")).toBeInTheDocument();
  });

  it("muestra la propuesta del contralor cuando la hay", () => {
    render(
      <TimelineTrazabilidad
        hitos={HITOS}
        fuentes={FUENTES}
        diasSinMovimiento={42}
        propuesta="Escalar a jefatura"
      />,
    );
    expect(screen.getByText(/escalar a jefatura/i)).toBeInTheDocument();
  });

  it("no muestra el bloque de vacío cuando todos los hitos tienen fuente", () => {
    render(<TimelineTrazabilidad hitos={[HITOS[0]]} fuentes={FUENTES} diasSinMovimiento={3} />);
    expect(screen.queryByText(/ninguna fuente registró/i)).not.toBeInTheDocument();
  });
});
