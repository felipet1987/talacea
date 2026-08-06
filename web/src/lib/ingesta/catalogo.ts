/**
 * Catalogo de fuentes de la ingesta.
 *
 * Distingue dos papeles. `TABLA_MAESTRA` es el conducto: la que el adaptador
 * lee, la que reporta salud y ultima lectura, y a la que se atribuyen las
 * incidencias de ingesta. Las otras cuatro son el respaldo: los valores de
 * `origen_dato`, a las que se atribuye cada hito, porque un hito lo respalda el
 * sistema que lo reporto y no el archivo por el que viajo.
 */
import type { Conexion } from "@/lib/db/cliente";
import { fuente } from "@/lib/db/esquema";

/** Slug del conducto por el que viajan los datos. */
export const SLUG_CONDUCTO = "TABLA_MAESTRA";

const DETALLE_RESPALDO =
  "Los datos llegan a traves de TABLA_MAESTRA; esta fuente no se lee directo.";

export const CATALOGO_FUENTES: ReadonlyArray<{
  slug: string;
  nombre: string;
  etiqueta: string;
  detalle: string;
}> = [
  {
    slug: SLUG_CONDUCTO,
    nombre: "Tabla maestra",
    etiqueta: "Tabla maestra de listas de espera",
    detalle: "Archivo cargado a la zona de staging y normalizado por la ingesta.",
  },
  { slug: "SIGTE", nombre: "SIGTE", etiqueta: "SIGTE / RNLE", detalle: DETALLE_RESPALDO },
  {
    slug: "AMBULATORIO", nombre: "Ambulatorio",
    etiqueta: "Registro ambulatorio", detalle: DETALLE_RESPALDO,
  },
  {
    slug: "EGRESO_HOSPITALARIO", nombre: "Egreso hospitalario",
    etiqueta: "Egreso hospitalario", detalle: DETALLE_RESPALDO,
  },
  {
    slug: "UEH", nombre: "UEH",
    etiqueta: "Unidad de emergencia hospitalaria", detalle: DETALLE_RESPALDO,
  },
];

/**
 * Deja el catalogo de fuentes en su estado inicial, sin duplicar.
 *
 * Devuelve el mapa `slug -> id`, que la ingesta usa para escribir el `fuenteId`
 * de cada hito sin volver a consultar la base por fila.
 */
export async function registrarCatalogoFuentes(
  conexion: Conexion,
): Promise<Record<string, string>> {
  for (const entrada of CATALOGO_FUENTES) {
    await conexion
      .insert(fuente)
      .values({
        id: crypto.randomUUID(),
        slug: entrada.slug,
        nombre: entrada.nombre,
        etiqueta: entrada.etiqueta,
        detalle: entrada.detalle,
        // Las de respaldo nacen en ambar y sin lectura, que es la verdad: nadie
        // ha leido de ellas todavia.
        salud: "ambar",
        ultimaLectura: null,
        registrosLeidos: 0,
      })
      // Solo se refrescan los textos: salud, ultima lectura y registros leidos
      // son estado observado, no catalogo, y los escribe la ingesta al final.
      .onConflictDoUpdate({
        target: fuente.slug,
        set: {
          nombre: entrada.nombre,
          etiqueta: entrada.etiqueta,
          detalle: entrada.detalle,
        },
      });
  }

  const filas = await conexion.select().from(fuente);
  return Object.fromEntries(filas.map((f) => [f.slug, f.id]));
}
