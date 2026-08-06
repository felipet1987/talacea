import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { clasificarRiesgo } from "@/lib/dominio/riesgo";
import type { Episodio } from "@/lib/dominio/tipos";
import ReglasPage from "./page";

const HOY = new Date("2026-08-05T12:00:00Z");

/** Egresado hace mucho, y con una espera acumulada sobre el umbral crítico. */
const EGRESADO: Episodio = {
  id: "epi-x",
  pacienteId: "pac-x",
  especialidad: "Nefrología",
  establecimiento: "Hospital Regional",
  fechaIngreso: "2022-06-23",
  fechaUltimoMovimiento: "2026-01-17",
  hitos: [
    {
      id: "epi-x-hito-1",
      episodioId: "epi-x",
      tipo: "egreso",
      fecha: "2026-01-17",
      fuentes: ["HIS"],
      inconsistente: false,
      observacion: null,
    },
  ],
};

describe("ReglasPage", () => {
  it("declara el egreso como la primera regla, que es como se evalúa", () => {
    // La pantalla se presenta como el registro auditable de las reglas
    // vigentes: la de mayor precedencia no puede faltar de la lista.
    render(<ReglasPage />);

    const reglas = screen.getAllByRole("listitem");
    expect(within(reglas[0]).getByText("Episodio egresado")).toBeInTheDocument();
    expect(within(reglas[0]).getByLabelText("Riesgo verde")).toBeInTheDocument();
    expect(clasificarRiesgo(EGRESADO, HOY)).toBe("verde");
  });

  it("no afirma que el egresado deje de clasificarse ni salga de las listas", () => {
    render(<ReglasPage />);

    expect(screen.queryByText(/deja de clasificarse/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sale de la lista/)).not.toBeInTheDocument();
    expect(
      screen.getByText(/deja de contarse como en espera/),
    ).toBeInTheDocument();
  });
});
