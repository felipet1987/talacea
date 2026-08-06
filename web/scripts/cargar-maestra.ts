/** Comando `cargar-maestra`: carga el archivo y normaliza, en una transaccion. */
import "dotenv/config";
import { existsSync } from "node:fs";
import { cerrarDb, db } from "@/lib/db/cliente";
import { cargarMaestra } from "@/lib/ingesta/cargar";
import { ingestar } from "@/lib/ingesta/ejecutar";

const RUTA_POR_DEFECTO = "TABLA_MAESTRA_TIPO.sql";

async function main(): Promise<void> {
  const ruta = process.argv[2] ?? RUTA_POR_DEFECTO;

  // Igual que el original: un mensaje claro y no el ENOENT con stack que
  // tirar directo `readFile` dejaria ver, que es lo que pasa al ofrecer
  // `npm run cargar-maestra -- otro.sql` como uso normal.
  if (!existsSync(ruta)) {
    console.error(`No se encuentra el archivo: ${ruta}`);
    process.exit(1);
  }

  // Carga e ingesta corren en una unica transaccion: si la ingesta lanza a
  // mitad de las 500 filas, se revierte tambien la carga de staging, y no
  // queda escritura parcial ni salud del conducto sin actualizar.
  const { filas, resumen } = await db.transaction(async (tx) => {
    const filas = await cargarMaestra(ruta, tx);
    const resumen = await ingestar(tx);
    return { filas, resumen };
  });

  console.log(`Staging: ${filas} filas cargadas desde ${ruta}`);
  console.log(
    `Ingesta: ${resumen.normalizadas} normalizadas, ${resumen.invalidas} invalidas, ` +
      `${resumen.episodios} episodios, ${resumen.hitos} hitos`,
  );
  await cerrarDb();
}

main().catch(async (error) => {
  console.error(error);
  await cerrarDb();
  process.exit(1);
});
