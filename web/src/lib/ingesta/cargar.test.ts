// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cerrarDb, db } from "@/lib/db/cliente";
import { tablaMaestraTipo } from "@/lib/db/esquema";
import { cargarMaestra, sentenciasInsert } from "./cargar";

afterAll(cerrarDb);

describe("sentenciasInsert", () => {
  it("toma solo los INSERT y descarta el DROP y el CREATE del archivo", () => {
    // El esquema tiene un solo dueno, que es la migracion. El archivo trae su
    // propio DROP y CREATE, y se ignoran.
    const sql = `
      DROP TABLE IF EXISTS tabla_maestra_tipo;
      CREATE TABLE tabla_maestra_tipo (row_id serial);
      INSERT INTO tabla_maestra_tipo (region) VALUES ('Araucanía');
      INSERT INTO tabla_maestra_tipo (region) VALUES ('Biobío');
    `;
    expect(sentenciasInsert(sql)).toHaveLength(2);
    expect(sentenciasInsert(sql)[0]).toMatch(/^INSERT INTO/);
  });

  it("devuelve lista vacia cuando no hay ningun INSERT", () => {
    expect(sentenciasInsert("CREATE TABLE x (y int);")).toEqual([]);
  });
});

describe("cargarMaestra", () => {
  beforeEach(async () => {
    await db.delete(tablaMaestraTipo);
  });

  it("carga las 500 filas del archivo de origen", async () => {
    const total = await cargarMaestra("TABLA_MAESTRA_TIPO.sql");
    expect(total).toBe(500);

    const filas = await db.select().from(tablaMaestraTipo);
    expect(filas).toHaveLength(500);
  });

  it("calcula la clave natural con rut, fecha de ingreso y especialidad cruda", async () => {
    await cargarMaestra("TABLA_MAESTRA_TIPO.sql");
    const filas = await db.select().from(tablaMaestraTipo);
    const primera = filas[0];

    // La clave usa la especialidad cruda y no la recortada: no puede depender
    // de un mapeo que el propio diseno anticipa que va a cambiar.
    expect(primera.claveNatural).toBe(
      `${primera.rutPaciente}|${primera.fechaIngresoLista}|${primera.especialidadDestino}`,
    );
  });

  it("es un espejo del archivo, no un acumulado: recargar no duplica", async () => {
    await cargarMaestra("TABLA_MAESTRA_TIPO.sql");
    const total = await cargarMaestra("TABLA_MAESTRA_TIPO.sql");
    expect(total).toBe(500);
  });
});
