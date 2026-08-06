import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ItemColaPendiente } from "@/lib/store/consultas";
import { TarjetaPropuesta } from "./tarjeta-propuesta";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const ITEM: ItemColaPendiente = {
  episodio: {
    id: "epi-1",
    pacienteId: "pac-1",
    especialidad: "Traumatología",
    establecimiento: "Hospital A",
    fechaIngreso: "2026-06-08",
    fechaUltimoMovimiento: "2026-06-24",
    esGes: true,
    plazoGesDias: 60,
    hitos: [],
  },
  paciente: {
    id: "pac-1",
    nombre: "María Soledad González Rojas",
    rut: 12345678,
    edad: 67,
    prevision: "FONASA B",
  },
  riesgo: "rojo",
  diasEspera: 58,
  diasSinMovimiento: 42,
  ges: { aplica: true, diaActual: 58, plazo: 60, vencido: false },
  propuesta: {
    id: "prop-1",
    episodioId: "epi-1",
    agente: "contralor",
    motivo: "GES en día 58 de 60 y sin hora agendada",
    accionPropuesta: "Agendar en Hospital B",
    accionAprobada: null,
    estado: "pendiente",
    resolutor: null,
    fechaResolucion: null,
    nota: null,
  },
  cerrado: false,
};

afterEach(() => vi.restoreAllMocks());

describe("TarjetaPropuesta", () => {
  it("muestra el motivo y la acción propuesta por el agente", () => {
    render(<TarjetaPropuesta item={ITEM} />);
    // Se busca por un fragmento exclusivo del motivo: el encabezado de la
    // tarjeta también muestra "día 58 de 60" y la coincidencia sería ambigua.
    expect(screen.getByText(/sin hora agendada/i)).toBeInTheDocument();
    expect(screen.getByText(/agendar en hospital b/i)).toBeInTheDocument();
  });

  it("aprueba enviando el estado y refresca la vista", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    render(<TarjetaPropuesta item={ITEM} />);
    await userEvent.click(screen.getByRole("button", { name: /aprobar/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/propuestas/prop-1");
    expect(JSON.parse(String(init?.body))).toEqual({ estado: "aprobada" });
  });

  it("al editar envía la acción modificada", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    render(<TarjetaPropuesta item={ITEM} />);
    await userEvent.click(screen.getByRole("button", { name: /editar/i }));

    const campo = screen.getByRole("textbox", { name: /acción/i });
    await userEvent.clear(campo);
    await userEvent.type(campo, "Agendar en Hospital Regional");
    await userEvent.click(screen.getByRole("button", { name: /aprobar/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const cuerpo = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(cuerpo).toEqual({
      estado: "aprobada",
      accion: "Agendar en Hospital Regional",
    });
  });

  it("si la petición falla muestra el error y deja los botones disponibles", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "La propuesta ya fue resuelta" }), {
        status: 409,
      }),
    );

    render(<TarjetaPropuesta item={ITEM} />);
    await userEvent.click(screen.getByRole("button", { name: /aprobar/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/ya fue resuelta/i);
    expect(screen.getByRole("button", { name: /aprobar/i })).toBeEnabled();
  });

  it("si la red se cae muestra un error legible", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));

    render(<TarjetaPropuesta item={ITEM} />);
    await userEvent.click(screen.getByRole("button", { name: /aprobar/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/no se pudo/i);
  });
});
