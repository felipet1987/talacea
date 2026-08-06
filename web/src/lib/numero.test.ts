import { describe, expect, it } from "vitest";
import { decimal, porcentaje } from "./numero";

describe("decimal", () => {
  it("usa coma decimal", () => {
    expect(decimal(0.782, 3)).toBe("0,782");
  });

  it("usa punto como separador de miles", () => {
    expect(decimal(1204, 0)).toBe("1.204");
  });

  it("rellena decimales faltantes", () => {
    expect(decimal(9.8, 1)).toBe("9,8");
    expect(decimal(7, 2)).toBe("7,00");
  });
});

describe("porcentaje", () => {
  it("convierte la fracción y pega el signo sin espacio", () => {
    expect(porcentaje(0.72)).toBe("72%");
  });

  it("respeta los decimales pedidos", () => {
    expect(porcentaje(0.1667, 1)).toBe("16,7%");
  });

  it("no rompe con cero", () => {
    expect(porcentaje(0)).toBe("0%");
  });
});
