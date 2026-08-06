/**
 * Pool de conexiones e instancia de drizzle.
 *
 * En pruebas apunta a TEST_DATABASE_URL. No hay una sesion por request como en
 * SQLAlchemy: cada sentencia hace autocommit, y las transacciones explicitas se
 * abren donde hacen falta con `db.transaction()`.
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as esquema from "./esquema";

function urlDeLaBase(): string {
  const url =
    process.env.NODE_ENV === "test"
      ? process.env.TEST_DATABASE_URL
      : process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "Falta DATABASE_URL (o TEST_DATABASE_URL en pruebas). Ver .env.example.",
    );
  }
  return url;
}

const pool = new Pool({ connectionString: urlDeLaBase() });

export const db = drizzle(pool, { schema: esquema });

/**
 * `db` o una transaccion suya.
 *
 * Comun a los modulos que componen escrituras dentro de una transaccion (la
 * carga de staging, la ingesta y sus repos de upsert): todos aceptan `db` o el
 * `tx` que les pasa un `db.transaction()` que los envuelve.
 */
export type Conexion = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function cerrarDb(): Promise<void> {
  await pool.end();
}
