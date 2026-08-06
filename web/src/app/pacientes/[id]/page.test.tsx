import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { reiniciarStore } from "@/lib/store/store";
import PacientePage from "./page";

const HOY = new Date("2026-08-05T12:00:00Z");

beforeEach(() => reiniciarStore(HOY));

/** La página es un componente de servidor asíncrono: se resuelve y luego se pinta. */
async function pintar(id: string) {
  render(await PacientePage({ params: Promise.resolve({ id }) }));
}

describe("PacientePage", () => {
  it("cuenta como registrados solo los hitos con respaldo en alguna fuente", async () => {
    // epi-1 tiene tres hitos, pero el de agendamiento no lo respalda ninguna
    // fuente: el título no puede contradecir al 40% de cobertura de más abajo.
    await pintar("pac-1");

    expect(screen.getByText("Recorrido · 2 hitos registrados")).toBeInTheDocument();
    expect(
      screen.queryByText("Recorrido · 3 hitos registrados"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/40% de la ruta tiene respaldo en alguna fuente/),
    ).toBeInTheDocument();
  });

  it("concuerda en singular cuando hay un solo hito registrado", async () => {
    // epi-11: derivación respaldada por PDF y priorización sin ninguna fuente.
    await pintar("pac-11");
    expect(screen.getByText("Recorrido · 1 hito registrado")).toBeInTheDocument();
  });

  it("marca al episodio egresado en vez de enunciar la espera en presente", async () => {
    await pintar("pac-8");

    expect(screen.getByText("Egresado")).toBeInTheDocument();
    expect(screen.queryByText(/de espera/)).not.toBeInTheDocument();
  });

  it("no afirma que el egresado esperó lo que su contador lleva acumulado", async () => {
    // epi-8 ingresó hace 1500 días y egresó hace 200: decir «4,1 años en
    // total» sería falso, y la cifra empeora cada día que pasa tras el alta.
    await pintar("pac-8");

    expect(screen.getByText("4,1 años desde el ingreso")).toBeInTheDocument();
    expect(screen.queryByText(/en total/)).not.toBeInTheDocument();
  });
});

describe("priorización previa en la ficha", () => {
  it("muestra el puntaje del modelo cuando el episodio vino de una interconsulta", async () => {
    // pac-1 es el paciente de la primera interconsulta aceptada del seed.
    await pintar("pac-1");

    expect(screen.getByText(/sospecha estimada por el modelo/i)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /ver la revisión completa/i }),
    ).toHaveAttribute("href", "/agentes/priorizador/ic-1");
  });
});
