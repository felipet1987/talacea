import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ResumenEspecialidadEspera } from "@/lib/dominio/espera";
import { DistribucionEspecialidad } from "./distribucion-especialidad";

const FILAS: ResumenEspecialidadEspera[] = [
  {
    nombre: "Urología",
    alta: 0,
    media: 2,
    baja: 1,
    total: 3,
    esperaMaximaDias: 2190,
    esperaMedianaDias: 100,
  },
  {
    nombre: "Neurocirugía",
    alta: 1,
    media: 0,
    baja: 0,
    total: 1,
    esperaMaximaDias: 96,
    esperaMedianaDias: 96,
  },
];

describe("DistribucionEspecialidad", () => {
  it("dibuja una fila por especialidad, con su nombre y su total", () => {
    render(<DistribucionEspecialidad filas={FILAS} />);
    expect(screen.getByText("Urología")).toBeInTheDocument();
    expect(screen.getByText("Neurocirugía")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("muestra la espera más larga de cada especialidad en su unidad legible", () => {
    render(<DistribucionEspecialidad filas={FILAS} />);
    expect(screen.getByText("6 años")).toBeInTheDocument();
    expect(screen.getByText("96 días")).toBeInTheDocument();
  });

  it("pinta las cifras de cada prioridad, no solo las barras", () => {
    render(<DistribucionEspecialidad filas={FILAS} />);
    // Urología: 0 alta, 2 media, 1 baja. Sin estos números, quien no distingue
    // rojo de verde no puede leer la distribución.
    const urologia = screen.getByLabelText(/^Urología:/);
    expect(urologia).toHaveTextContent("0");
    expect(urologia).toHaveTextContent("2");
    expect(urologia).toHaveTextContent("1");
  });

  it("mantiene el resumen accesible de la fila", () => {
    render(<DistribucionEspecialidad filas={FILAS} />);
    expect(
      screen.getByLabelText(/urología: 0 de prioridad alta, 2 media, 1 baja/i),
    ).toBeInTheDocument();
  });

  it("destaca la especialidad activa con algo más que la opacidad", () => {
    render(<DistribucionEspecialidad filas={FILAS} activa="Urología" />);
    expect(screen.getByText("Urología")).toHaveClass("font-semibold");
    expect(screen.getByText("Neurocirugía")).not.toHaveClass("font-semibold");
  });

  it("sin especialidad activa ninguna queda destacada", () => {
    render(<DistribucionEspecialidad filas={FILAS} />);
    expect(screen.getByText("Urología")).not.toHaveClass("font-semibold");
  });

  it("sin filas no dibuja nada en vez de un eje vacío", () => {
    const { container } = render(<DistribucionEspecialidad filas={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
