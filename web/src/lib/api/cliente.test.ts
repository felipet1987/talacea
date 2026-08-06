import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorApi, obtenerFicha, obtenerMetricas, resolverPropuesta } from "./cliente";

const METRICAS = {
  enEspera: 500,
  fueraDePlazo: 0,
  sinMovimiento: 17,
  trazabilidadOk: 26,
  propuestasPendientes: 3,
};

function responder(cuerpo: unknown, status = 200) {
  return vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(JSON.stringify(cuerpo), { status }));
}

afterEach(() => vi.restoreAllMocks());

describe("obtenerMetricas", () => {
  it("devuelve el cuerpo validado", async () => {
    responder(METRICAS);
    expect((await obtenerMetricas()).enEspera).toBe(500);
  });

  it("pega la ruta a la base de la API", async () => {
    const fetchMock = responder(METRICAS);
    await obtenerMetricas();
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/metricas$/);
  });

  it("no cachea: el store de api muta entre peticiones", async () => {
    const fetchMock = responder(METRICAS);
    await obtenerMetricas();
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ cache: "no-store" });
  });

  it("lanza ErrorApi si la respuesta no valida contra el esquema", async () => {
    responder({ enEspera: "quinientos" });
    await expect(obtenerMetricas()).rejects.toBeInstanceOf(ErrorApi);
  });

  it("lanza ErrorApi con el estado cuando la API responde con error", async () => {
    responder({ error: "no_encontrado", detalle: "x" }, 404);
    await expect(obtenerMetricas()).rejects.toMatchObject({ estado: 404 });
  });

  it("lanza ErrorApi si la API no responde", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNREFUSED"));
    await expect(obtenerMetricas()).rejects.toBeInstanceOf(ErrorApi);
  });
});

describe("obtenerFicha", () => {
  it("propaga el 404 como ErrorApi con su estado", async () => {
    responder({ error: "paciente_no_encontrado", detalle: "p9" }, 404);
    await expect(obtenerFicha("p9")).rejects.toMatchObject({ estado: 404 });
  });
});

describe("resolverPropuesta", () => {
  it("envía el cuerpo como PATCH", async () => {
    const fetchMock = responder({
      id: "pr1",
      episodioId: "e1",
      agente: "contralor",
      motivo: "m",
      accionPropuesta: "a",
      accionAprobada: "a",
      nota: null,
      estado: "aprobada",
      resolutor: "gestor",
      resueltaEn: "2026-08-05T12:00:00Z",
    });

    await resolverPropuesta("pr1", { estado: "aprobada" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/propuestas\/pr1$/);
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({ estado: "aprobada" });
  });
});
