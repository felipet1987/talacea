import { describe, expect, it } from "vitest";
import { slugDesdeNombre } from "./slug";

describe("slugDesdeNombre", () => {
  it("pasa a mayusculas y separa con guion bajo", () => {
    expect(slugDesdeNombre("Egreso hospitalario")).toBe("EGRESO_HOSPITALARIO");
  });

  it("quita los acentos, para que dos escrituras del mismo nombre coincidan", () => {
    expect(slugDesdeNombre("Atención ambulatoria")).toBe("ATENCION_AMBULATORIA");
    expect(slugDesdeNombre("Traumatología")).toBe(slugDesdeNombre("Traumatologia"));
  });

  it("colapsa cualquier corrida de separadores en un solo guion bajo", () => {
    expect(slugDesdeNombre("SIGTE / RNLE")).toBe("SIGTE_RNLE");
    expect(slugDesdeNombre("a  --  b")).toBe("A_B");
  });

  it("no deja guion bajo al principio ni al final", () => {
    expect(slugDesdeNombre("  hospital  ")).toBe("HOSPITAL");
    expect(slugDesdeNombre("-x-")).toBe("X");
  });

  it("devuelve cadena vacia si el nombre no tiene nada util", () => {
    // Quien llama decide si eso es un error: el dominio no sabe de que fuente
    // venia el nombre.
    expect(slugDesdeNombre("---")).toBe("");
    expect(slugDesdeNombre("")).toBe("");
  });

  it("es idempotente: el slug de un slug es el mismo slug", () => {
    const slug = slugDesdeNombre("Unidad de emergencia hospitalaria");
    expect(slugDesdeNombre(slug)).toBe(slug);
  });
});
