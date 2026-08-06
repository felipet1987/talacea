import { describe, expect, it } from "vitest";
import { calcularDv, formatearRut } from "./rut";

describe("calcularDv", () => {
  it("calcula el dígito verificador por módulo 11", () => {
    expect(calcularDv(12345678)).toBe("5");
  });

  it("devuelve K cuando el resto es 10", () => {
    expect(calcularDv(20347878)).toBe("K");
  });
});

describe("formatearRut", () => {
  it("presenta un RUT canónico con puntos", () => {
    expect(formatearRut("12345678-5")).toBe("12.345.678-5");
  });

  it("acepta el RUT sin guion y lo separa", () => {
    expect(formatearRut("123456785")).toBe("12.345.678-5");
  });

  it("devuelve tal cual un token anonimizado", () => {
    // La maestra entrega 'ANON-0000001': no tiene dígito verificador ni
    // miles que separar, y disfrazarlo de RUT sería inventar un formato.
    expect(formatearRut("ANON-0000001")).toBe("ANON-0000001");
  });

  it("devuelve tal cual cualquier cosa que no sea un RUT", () => {
    expect(formatearRut("sin-rut")).toBe("sin-rut");
  });
});
