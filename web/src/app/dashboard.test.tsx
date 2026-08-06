import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DashboardPage from "./page";

vi.mock("@/lib/api/cliente", () => ({
  obtenerMetricas: vi.fn(),
  obtenerPacientes: vi.fn(),
}));

const { obtenerMetricas, obtenerPacientes } = await import("@/lib/api/cliente");

afterEach(() => vi.clearAllMocks());

const METRICAS = {
  enEspera: 500,
  sinMovimiento: 17,
  trazabilidadOk: 26,
  propuestasPendientes: 3,
};

/** El tablero es un componente de servidor: recibe los `searchParams` como promesa. */
const sinFiltro = { searchParams: Promise.resolve({}) };

let contador = 0;

type EpisodioDelContrato = Awaited<ReturnType<typeof obtenerPacientes>>[number];

/** Valor que muestra la tarjeta con esa etiqueta, y no cualquier número de la pantalla. */
function valorDelKpi(etiqueta: string): string | null {
  return screen.getByText(etiqueta).nextElementSibling?.textContent ?? null;
}

/** Episodio del contrato con lo justo para que el tablero lo pinte. */
function ep(
  especialidad: string,
  diasEspera: number,
  riesgo: "rojo" | "ambar" | "verde",
  cerrado = false,
) {
  contador += 1;
  return {
    id: `epi-${contador}`,
    paciente: {
      id: `pac-${contador}`,
      nombre: `Paciente ${contador}`,
      rut: "123456785",
      edadRango: "60-69",
      prevision: "FONASA B",
    },
    especialidad,
    establecimiento: "Hospital Regional",
    fechaIngreso: "2020-01-01",
    fechaUltimoMovimiento: "2026-08-01",
    diasEspera,
    diasSinMovimiento: 4,
    riesgo,
    estadoRuta: cerrado ? "egresado" : "en_espera",
    cerrado,
  } satisfies EpisodioDelContrato;
}

describe("DashboardPage", () => {
  it("muestra las métricas del contrato", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([]);

    render(await DashboardPage(sinFiltro));

    expect(screen.getByText("26%")).toBeInTheDocument();
    expect(screen.getByText("17")).toBeInTheDocument();
  });

  it("cuenta los episodios cuya espera superó el umbral crítico", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([
      ep("Urología", 2190, "rojo"),
      ep("Neurocirugía", 400, "rojo"),
      ep("Cardiología", 30, "verde"),
    ]);

    render(await DashboardPage(sinFiltro));

    expect(screen.getByText(/más de 1 año esperando/i)).toBeInTheDocument();
    // Dos de los tres superan los 365 días; el de 30 no.
    expect(valorDelKpi("Espera crítica")).toBe("2");
  });

  it("no cuenta como espera crítica a los que ya egresaron", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([
      ep("Urología", 2190, "verde", true),
      ep("Neurocirugía", 400, "rojo"),
    ]);

    render(await DashboardPage(sinFiltro));

    // El egresado acumula seis años desde su ingreso, pero dejó de esperar.
    expect(valorDelKpi("Espera crítica")).toBe("1");
  });

  it("la tabla muestra los mismos casos que cuenta el subtítulo", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([
      ep("Nefrología", 1500, "verde", true),
      ep("Neurocirugía", 400, "rojo"),
    ]);

    render(await DashboardPage(sinFiltro));

    // El egresado no está en la lista de espera: ni lo cuenta el subtítulo ni
    // lo pinta la tabla. Contarlo en uno solo de los dos daba dos respuestas
    // distintas a «cuántos casos hay».
    expect(screen.getByText(/1 episodio en espera/)).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(2); // encabezado + un caso
    expect(screen.queryByText("Egresado")).not.toBeInTheDocument();
  });

  it("el filtro de rango no alcanza a los egresados", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([
      // Su contador cruzó los dos años después del alta: si el rango se
      // aplicara sobre él, entraría al tablero por el mero paso del tiempo.
      ep("Nefrología", 1500, "verde", true),
      ep("Neurocirugía", 800, "rojo"),
    ]);

    render(
      await DashboardPage({
        searchParams: Promise.resolve({ rango: "sobre-2-anios" }),
      }),
    );

    expect(screen.getByText(/1 episodio en espera/)).toBeInTheDocument();
    expect(screen.queryByText("Egresado")).not.toBeInTheDocument();
  });

  it("desagrega los que esperan en alta, media y baja prioridad", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([
      ep("Urología", 2190, "ambar"),
      ep("Urología", 40, "verde"),
      ep("Neurocirugía", 96, "rojo"),
    ]);

    render(await DashboardPage(sinFiltro));

    expect(screen.getByText("3")).toBeInTheDocument();
    expect(
      screen.getByText(/1 de prioridad alta · 1 media · 1 baja/),
    ).toBeInTheDocument();
  });

  it("ofrece filtrar por especialidad, con su espera más larga a la vista", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([
      ep("Urología", 2190, "ambar"),
      ep("Neurocirugía", 96, "rojo"),
    ]);

    render(await DashboardPage(sinFiltro));

    const urologia = screen.getByRole("link", { name: /urología/i });
    expect(urologia).toHaveAttribute("href", "/?especialidad=Urolog%C3%ADa");
    // La disparidad es el punto: seis años frente a noventa y seis días.
    expect(urologia).toHaveTextContent("6 años");
    expect(screen.getByRole("link", { name: /neurocirugía/i })).toHaveTextContent(
      "96 días",
    );
  });

  it("al filtrar, el desglose cuenta solo esa especialidad", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([
      ep("Urología", 2190, "ambar"),
      ep("Urología", 40, "verde"),
      ep("Neurocirugía", 96, "rojo"),
    ]);

    render(
      await DashboardPage({ searchParams: Promise.resolve({ especialidad: "Urología" }) }),
    );

    expect(screen.getByText(/0 de prioridad alta · 1 media · 1 baja/)).toBeInTheDocument();
    expect(screen.getByText(/el más antiguo lleva 6 años/)).toBeInTheDocument();
  });

  it("el flujo mensual queda pendiente de diseño, no como gráfico vacío", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([]);

    render(await DashboardPage(sinFiltro));

    expect(screen.getByText(/pendiente de diseño/i)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /ingresos y egresos/i })).not.toBeInTheDocument();
  });

  it("ofrece filtrar por rango de espera", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([ep("Urología", 2190, "ambar")]);

    render(await DashboardPage(sinFiltro));

    expect(screen.getByRole("link", { name: "Más de 5 años" })).toHaveAttribute(
      "href",
      "/?rango=sobre-5-anios",
    );
  });

  it("el rango acota el desglose sin cambiar los chips de especialidad", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([
      ep("Urología", 2190, "ambar"),
      ep("Neurocirugía", 96, "rojo"),
    ]);

    render(
      await DashboardPage({
        searchParams: Promise.resolve({ rango: "sobre-1-anio" }),
      }),
    );

    expect(screen.getByText(/0 de prioridad alta · 1 media · 0 baja/)).toBeInTheDocument();
    // Los chips siguen mostrando las dos especialidades: el filtro acota la
    // lista, no el catálogo de filtros.
    expect(screen.getByRole("link", { name: /neurocirugía/i })).toBeInTheDocument();
  });

  it("el subtítulo nombra los dos filtros activos", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([ep("Urología", 2190, "ambar")]);

    render(
      await DashboardPage({
        searchParams: Promise.resolve({
          especialidad: "Urología",
          rango: "sobre-2-anios",
        }),
      }),
    );

    expect(screen.getByText(/Urología · Más de 2 años/)).toBeInTheDocument();
  });

  it("un rango desconocido se comporta como «cualquier espera»", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([ep("Urología", 10, "verde")]);

    render(
      await DashboardPage({ searchParams: Promise.resolve({ rango: "inventado" }) }),
    );

    expect(screen.getByText(/0 de prioridad alta · 0 media · 1 baja/)).toBeInTheDocument();
  });

  it("si los filtros no dejan episodios lo dice, en vez de una tabla vacía", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([ep("Urología", 10, "verde")]);

    render(
      await DashboardPage({
        searchParams: Promise.resolve({ rango: "sobre-5-anios" }),
      }),
    );

    expect(screen.getByText(/ningún episodio cumple/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /quitar los filtros/i })).toHaveAttribute(
      "href",
      "/",
    );
  });
});
