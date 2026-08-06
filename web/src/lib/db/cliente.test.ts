// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, expect, it } from "vitest";
import { cerrarDb, db } from "./cliente";
import { paciente } from "./esquema";

afterAll(cerrarDb);

it("inserta y lee un paciente con el id generado en la aplicacion", async () => {
  const id = crypto.randomUUID();
  await db.insert(paciente).values({
    id,
    nombre: "Prueba Conexion",
    rut: `ANON-${Date.now()}`,
    edadRango: "70-79",
    prevision: null,
  });

  const filas = await db.select().from(paciente);
  const insertado = filas.find((f) => f.id === id);

  expect(insertado?.nombre).toBe("Prueba Conexion");
  // El id lo puso la aplicacion, no la base: es lo que permite que las
  // herramientas de los agentes devuelvan el id sin un round-trip.
  expect(insertado?.id).toBe(id);

  await db.delete(paciente).where(eq(paciente.id, id));
});
