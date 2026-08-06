import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorApi } from "@/lib/api/cliente";
import { responder } from "@/lib/api/proxy";

afterEach(() => vi.restoreAllMocks());

describe("responder", () => {
  it("devuelve el cuerpo tal cual cuando todo sale bien", async () => {
    const respuesta = await responder(async () => ({ enEspera: 3 }));

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ enEspera: 3 });
  });

  it("propaga el estado de la API cuando es un error del cliente", async () => {
    const respuesta = await responder(async () => {
      throw new ErrorApi("no existe", 404);
    });

    expect(respuesta.status).toBe(404);
    expect((await respuesta.json()).error).toBe("no_encontrado");
  });

  it("traduce a 502 cuando la API no responde", async () => {
    const respuesta = await responder(async () => {
      throw new ErrorApi("sin conexión", null);
    });

    expect(respuesta.status).toBe(502);
    expect((await respuesta.json()).error).toBe("api_no_disponible");
  });

  it("traduce a 502 cuando la API responde algo que no valida", async () => {
    // Un 200 de la API cuyo cuerpo no calza llega aquí con estado 200: para
    // quien consume `web`, la falla es del enlace, no del navegador.
    const respuesta = await responder(async () => {
      throw new ErrorApi("no calza con el contrato", 200);
    });

    expect(respuesta.status).toBe(502);
    expect((await respuesta.json()).error).toBe("contrato_roto");
  });

  it("no deja escapar un error inesperado como 200", async () => {
    const respuesta = await responder(async () => {
      throw new Error("algo raro");
    });

    expect(respuesta.status).toBe(500);
  });
});
