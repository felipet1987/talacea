/**
 * Carga del archivo de la tabla maestra a la zona de staging.
 *
 * Del `.sql` se ejecutan solo las sentencias INSERT: su DROP y su CREATE se
 * ignoran, para que el esquema tenga un solo dueno, que es la migracion.
 */
import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { db as Db, type Conexion } from "@/lib/db/cliente";
import { tablaMaestraTipo } from "@/lib/db/esquema";

const TABLA = "tabla_maestra_tipo";
const STAGING_TEMPORAL = "carga_maestra";

/**
 * Columnas del archivo, en el orden en que las declara el esquema. `row_id` y
 * `clave_natural` quedan fuera: el primero lo asigna el SERIAL y la segunda la
 * calcula esta carga.
 */
const COLUMNAS = [
  "rut_paciente", "nombre_paciente", "telefono_contacto", "codigo_diagnostico",
  "diagnostico", "sospecha_diag", "motivo_resumen", "prioridad", "ges",
  "especialidad_destino", "estado_revision", "fecha_ingreso_lista",
  "fecha_ultima_actualizacion", "dias_en_espera", "alerta_vencimiento",
  "establecimiento_origen", "comuna_paciente", "region", "sexo", "edad_rango",
  "prevision", "origen_dato", "usuario_creacion", "fecha_creacion_registro",
  "usuario_ultima_modificacion",
].join(", ");

/**
 * La clave natural se arma aqui, en el cargador, y no como columna generada:
 * convertir una fecha a texto depende de `DateStyle` y Postgres rechaza
 * expresiones no inmutables en columnas generadas. `to_char` explicito hace el
 * resultado independiente de la configuracion de la sesion.
 *
 * Usa `especialidad_destino` cruda y no la recortada: la clave no puede
 * depender de un mapeo que este mismo diseno anticipa que va a cambiar.
 */
const CLAVE_NATURAL =
  "rut_paciente || '|' || to_char(fecha_ingreso_lista, 'YYYY-MM-DD')" +
  " || '|' || especialidad_destino";

/** Sentencias INSERT del archivo, sin su DROP ni su CREATE. */
export function sentenciasInsert(texto: string): string[] {
  return texto
    .split(";")
    .map((bruta) => bruta.trim())
    .filter((limpia) => limpia.toUpperCase().startsWith("INSERT INTO"));
}

/**
 * Trunca staging y recarga el archivo. Devuelve las filas cargadas.
 *
 * Las sentencias del archivo no traen `clave_natural`, que es NOT NULL, asi que
 * no se pueden insertar directo y poblar despues. Aterrizan en una tabla
 * temporal sin restricciones y de ahi pasan a staging con la clave ya
 * calculada, en una sola sentencia. Alternativa descartada: relajar la columna
 * a nulable, que dejaria la puerta abierta a filas de staging sin hilo al dato
 * crudo.
 *
 * Trunca y recarga en la misma transaccion: staging es un espejo del archivo,
 * no un acumulado.
 *
 * Si se recibe `conexion`, la carga corre sobre ella y no abre una propia: es
 * lo que permite al comando envolver la carga y la ingesta en una unica
 * transaccion. Sin `conexion`, abre la suya, como antes.
 */
export async function cargarMaestra(ruta: string, conexion?: Conexion): Promise<number> {
  const contenido = await readFile(ruta, "utf8");

  const correr = async (tx: Conexion): Promise<number> => {
    await tx.delete(tablaMaestraTipo);

    // `CREATE TEMP TABLE AS ... WHERE false` copia la forma sin las
    // restricciones, que es justo lo que hace falta para recibir el archivo tal
    // cual.
    await tx.execute(sql.raw(`DROP TABLE IF EXISTS ${STAGING_TEMPORAL}`));
    await tx.execute(
      sql.raw(
        `CREATE TEMP TABLE ${STAGING_TEMPORAL} AS SELECT ${COLUMNAS} FROM ${TABLA} WHERE false`,
      ),
    );

    for (const sentencia of sentenciasInsert(contenido)) {
      // `sql.raw` y no una consulta parametrizada: el contenido del archivo ya
      // es SQL literal, y viene de un archivo versionado en el repositorio, no
      // de una entrada de usuario.
      await tx.execute(
        sql.raw(sentencia.replace(`INSERT INTO ${TABLA}`, `INSERT INTO ${STAGING_TEMPORAL}`)),
      );
    }

    await tx.execute(
      sql.raw(
        `INSERT INTO ${TABLA} (${COLUMNAS}, clave_natural)` +
          ` SELECT ${COLUMNAS}, ${CLAVE_NATURAL} FROM ${STAGING_TEMPORAL}`,
      ),
    );
    await tx.execute(sql.raw(`DROP TABLE ${STAGING_TEMPORAL}`));

    const filas = await tx.select().from(tablaMaestraTipo);
    return filas.length;
  };

  if (conexion) {
    return correr(conexion);
  }
  return Db.transaction(correr);
}
