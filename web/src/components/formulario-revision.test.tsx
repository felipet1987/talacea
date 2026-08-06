import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FormularioRevision } from "./formulario-revision";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => vi.restoreAllMocks());

function respuestaOk() {
  return vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
}

describe("FormularioRevision", () => {
  it("acepta enviando la decisión y refresca la vista", async () => {
    const fetchMock = respuestaOk();
    render(<FormularioRevision interconsultaId="ic-p-1" />);

    await userEvent.click(screen.getByRole("button", { name: /aceptar/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/interconsultas/ic-p-1");
    expect(JSON.parse(String(init?.body))).toEqual({ decision: "aceptada" });
  });

  it("envía la justificación escrita", async () => {
    const fetchMock = respuestaOk();
    render(<FormularioRevision interconsultaId="ic-p-2" />);

    await userEvent.type(
      screen.getByRole("textbox", { name: /observaciones/i }),
      "Sin factores de riesgo",
    );
    await userEvent.click(screen.getByRole("button", { name: /rechazar/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      decision: "rechazada",
      justificacion: "Sin factores de riesgo",
    });
  });

  it("escalar sin texto deja igual constancia del motivo", async () => {
    const fetchMock = respuestaOk();
    render(<FormularioRevision interconsultaId="ic-p-3" />);

    await userEvent.click(screen.getByRole("button", { name: /escalar/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      decision: "escalada",
      justificacion: "Escalada para segunda opinión",
    });
  });

  it("si la petición falla muestra el error y deja los botones disponibles", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "La interconsulta ya fue revisada" }), {
        status: 409,
      }),
    );
    render(<FormularioRevision interconsultaId="ic-p-1" />);

    await userEvent.click(screen.getByRole("button", { name: /aceptar/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/ya fue revisada/i);
    expect(screen.getByRole("button", { name: /aceptar/i })).toBeEnabled();
  });

  it("si la red se cae muestra un error legible", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    render(<FormularioRevision interconsultaId="ic-p-1" />);

    await userEvent.click(screen.getByRole("button", { name: /aceptar/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/no se pudo/i);
  });
});
