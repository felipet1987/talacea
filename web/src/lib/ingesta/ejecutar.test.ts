// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cerrarDb, db } from "@/lib/db/cliente";
import { episodio, fuente, hito, incidencia, paciente } from "@/lib/db/esquema";
import { cargarMaestra } from "./cargar";
import { SLUG_CONDUCTO } from "./catalogo";
import { ingestar } from "./ejecutar";

afterAll(cerrarDb);

beforeEach(async () => {
  await db.delete(hito);
  await db.delete(incidencia);
  await db.delete(episodio);
  await db.delete(paciente);
  await db.delete(fuente);
});

describe("ingestar sobre las 500 filas reales", () => {
  it("normaliza el archivo completo y deja el conducto en verde", async () => {
    await cargarMaestra("TABLA_MAESTRA_TIPO.sql");
    const resumen = await ingestar(db);

    // Estos numeros cierran la fase: si un refactor de la normalizacion los
    // mueve, tiene que ser una decision explicita, no un efecto colateral que
    // pase la suite en verde.
    expect(resumen.filas).toBe(500);
    expect(resumen.normalizadas).toBe(500);
    expect(resumen.invalidas).toBe(0);
    expect(resumen.pacientes).toBe(500);
    expect(resumen.episodios).toBe(500);
    expect(resumen.hitos).toBe(533);

    const [conducto] = await db.select().from(fuente).where(eq(fuente.slug, SLUG_CONDUCTO));
    expect(conducto.salud).toBe("verde");
    expect(conducto.registrosLeidos).toBe(500);
    expect(conducto.ultimaLectura).not.toBeNull();
  });

  it("es idempotente: la segunda corrida no duplica nada", async () => {
    await cargarMaestra("TABLA_MAESTRA_TIPO.sql");
    await ingestar(db);
    const pacientes = (await db.select().from(paciente)).length;
    const episodios = (await db.select().from(episodio)).length;

    await ingestar(db);
    expect(await db.select().from(paciente)).toHaveLength(pacientes);
    expect(await db.select().from(episodio)).toHaveLength(episodios);
  });

  it("una fila invalida levanta incidencia y no aborta el proceso", async () => {
    // Una carga que se cae entera por una fila mala esconde las otras 499.
    await cargarMaestra("TABLA_MAESTRA_TIPO.sql");
    const resumen = await ingestar(db);

    const incidencias = await db.select().from(incidencia);
    expect(incidencias).toHaveLength(resumen.invalidas);
    for (const i of incidencias) {
      expect(i.estado).toBe("abierta");
    }
  });

  it("compone dentro de una transaccion real, igual que el comando", async () => {
    // La atomicidad del comando (carga + ingesta revertidas juntas si algo
    // falla) fue un defecto corregido en esta fase. Esta prueba ejercita
    // `ingestar` recibiendo un `tx` y no `db`, que es la forma de uso que
    // fija esa correccion: sin esto, nada impide que vuelva a romperse.
    await cargarMaestra("TABLA_MAESTRA_TIPO.sql");

    const resumen = await db.transaction(async (tx) => ingestar(tx));

    expect(resumen.filas).toBe(500);
    expect(resumen.episodios).toBe(500);
    expect(resumen.hitos).toBe(533);
    expect(await db.select().from(episodio)).toHaveLength(500);
  });
});
