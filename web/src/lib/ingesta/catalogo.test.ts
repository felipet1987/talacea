// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { slugDesdeNombre } from "@/lib/dominio/slug";
import { cerrarDb, db } from "@/lib/db/cliente";
import { episodio, fuente, hito, incidencia, paciente } from "@/lib/db/esquema";
import { CATALOGO_FUENTES, registrarCatalogoFuentes } from "./catalogo";

afterAll(cerrarDb);

beforeEach(async () => {
  await db.delete(hito);
  await db.delete(incidencia);
  await db.delete(episodio);
  await db.delete(paciente);
  await db.delete(fuente);
});

describe("CATALOGO_FUENTES", () => {
  it("cada slug coincide con el que produciria slugDesdeNombre a partir del nombre", () => {
    // Ancla la coincidencia: el catalogo fija los slugs a mano y nada mas los
    // ata a `slugDesdeNombre`. Una discrepancia dejaria los hitos apuntando a
    // una fuente inexistente.
    expect(CATALOGO_FUENTES.map((entrada) => slugDesdeNombre(entrada.nombre))).toEqual(
      CATALOGO_FUENTES.map((entrada) => entrada.slug),
    );
  });
});

describe("registrarCatalogoFuentes", () => {
  it("deja las cinco fuentes del catalogo", async () => {
    const idDe = await registrarCatalogoFuentes(db);
    expect(Object.keys(idDe).sort()).toEqual([
      "AMBULATORIO", "EGRESO_HOSPITALARIO", "SIGTE", "TABLA_MAESTRA", "UEH",
    ]);
    expect(await db.select().from(fuente)).toHaveLength(5);
  });

  it("las de respaldo nacen en ambar y sin lectura, que es la verdad", async () => {
    await registrarCatalogoFuentes(db);
    const [sigte] = await db.select().from(fuente).where(eq(fuente.slug, "SIGTE"));
    expect(sigte.salud).toBe("ambar");
    expect(sigte.ultimaLectura).toBeNull();
    expect(sigte.registrosLeidos).toBe(0);
  });

  it("no duplica al correr dos veces", async () => {
    await registrarCatalogoFuentes(db);
    await registrarCatalogoFuentes(db);
    expect(await db.select().from(fuente)).toHaveLength(5);
  });
});
