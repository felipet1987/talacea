import { beforeEach, describe, expect, it } from "vitest";
import { reiniciarStore } from "@/lib/store/store";
import { GET } from "./route";
import { PATCH } from "./[id]/route";

const HOY = new Date("2026-08-05T12:00:00Z");

beforeEach(() => reiniciarStore(HOY));

function peticion(cuerpo: unknown): Request {
  return new Request("http://localhost/api/interconsultas/ic-p-1", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("GET /api/interconsultas", () => {
  it("devuelve la cola con las pendientes primero", async () => {
    const res = await GET();
    expect(res.status).toBe(200);

    const cuerpo = await res.json();
    expect(Array.isArray(cuerpo)).toBe(true);
    expect(cuerpo[0].interconsulta.estado).toBe("pendiente");
  });
});

describe("PATCH /api/interconsultas/[id]", () => {
  it("acepta y devuelve la interconsulta revisada", async () => {
    const res = await PATCH(peticion({ decision: "aceptada" }), params("ic-p-1"));
    expect(res.status).toBe(200);

    const cuerpo = await res.json();
    expect(cuerpo.decision).toBe("aceptada");
    expect(cuerpo.episodioId).not.toBeNull();
  });

  it("guarda la justificación cuando viene", async () => {
    const res = await PATCH(
      peticion({ decision: "rechazada", justificacion: "Sin factores de riesgo" }),
      params("ic-p-2"),
    );
    expect((await res.json()).justificacion).toBe("Sin factores de riesgo");
  });

  it("rechaza una decisión que no existe con 400", async () => {
    const res = await PATCH(peticion({ decision: "quizas" }), params("ic-p-1"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBeTruthy();
  });

  it("rechaza un cuerpo que no es JSON con 400", async () => {
    const req = new Request("http://localhost/api/interconsultas/ic-p-1", {
      method: "PATCH",
      body: "no soy json",
    });
    expect((await PATCH(req, params("ic-p-1"))).status).toBe(400);
  });

  it("rechaza una justificación demasiado larga con 400", async () => {
    const res = await PATCH(
      peticion({ decision: "escalada", justificacion: "x".repeat(501) }),
      params("ic-p-1"),
    );
    expect(res.status).toBe(400);
  });

  it("devuelve 404 si la interconsulta no existe", async () => {
    const res = await PATCH(peticion({ decision: "aceptada" }), params("ic-p-99"));
    expect(res.status).toBe(404);
  });

  it("devuelve 409 si ya estaba revisada", async () => {
    await PATCH(peticion({ decision: "aceptada" }), params("ic-p-1"));
    const res = await PATCH(peticion({ decision: "rechazada" }), params("ic-p-1"));
    expect(res.status).toBe(409);
  });
});
