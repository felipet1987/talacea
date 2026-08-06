/**
 * Helpers de prueba que leen el catalogo de Postgres.
 *
 * Las pruebas de esquema no verifican que Drizzle compile: verifican que las
 * tablas que quedan en la base son las que el backend Python producia. Por eso
 * consultan el catalogo real y no los tipos de TypeScript.
 */
import { Pool } from "pg";

export interface Columna {
  nombre: string;
  tipo: string;
  nulable: boolean;
  largo: number | null;
}

export interface Indice {
  nombre: string;
  /** Si el indice hace cumplir unicidad, sea por `unique()` o por PK. */
  esUnico: boolean;
}

export interface Referencia {
  /** Columna de la tabla consultada que lleva la clave foranea. */
  columna: string;
  tablaReferenciada: string;
  columnaReferenciada: string;
}

let pool: Pool | null = null;

export function poolDePrueba(): Pool {
  pool ??= new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  return pool;
}

export async function cerrarPool(): Promise<void> {
  await pool?.end();
  pool = null;
}

export async function columnasDe(tabla: string): Promise<Columna[]> {
  const { rows } = await poolDePrueba().query(
    `select column_name, data_type, is_nullable, character_maximum_length
       from information_schema.columns
      where table_schema = 'public' and table_name = $1
      order by column_name`,
    [tabla],
  );
  return rows.map((f) => ({
    nombre: f.column_name,
    tipo: f.data_type,
    nulable: f.is_nullable === "YES",
    largo: f.character_maximum_length,
  }));
}

/**
 * Indices de una tabla, ordenados por nombre, con si cada uno es unico.
 *
 * `pg_indexes` (usado antes) solo da el nombre: un `index()` y un
 * `uniqueIndex()` con el mismo nombre son indistinguibles ahi. Por eso se
 * consulta `pg_index.indisunique` directamente, que es lo que Postgres usa de
 * verdad para exigir unicidad.
 */
export async function indicesDe(tabla: string): Promise<Indice[]> {
  const { rows } = await poolDePrueba().query(
    `select i.relname as indexname, ix.indisunique as es_unico
       from pg_index ix
       join pg_class i on i.oid = ix.indexrelid
       join pg_class t on t.oid = ix.indrelid
       join pg_namespace n on n.oid = t.relnamespace
      where n.nspname = 'public' and t.relname = $1
      order by i.relname`,
    [tabla],
  );
  return rows.map((f) => ({ nombre: f.indexname, esUnico: f.es_unico }));
}

/**
 * Claves foraneas declaradas en una tabla: por cual columna propia, hacia
 * que tabla y columna referenciada. No cubre `ON DELETE`/`ON UPDATE`: las
 * pruebas de esta tarea solo necesitan confirmar que la referencia existe.
 */
export async function referenciasDe(tabla: string): Promise<Referencia[]> {
  const { rows } = await poolDePrueba().query(
    `select
       kcu.column_name as columna,
       ccu.table_name as tabla_referenciada,
       ccu.column_name as columna_referenciada
       from information_schema.table_constraints tc
       join information_schema.key_column_usage kcu
         on tc.constraint_name = kcu.constraint_name
        and tc.table_schema = kcu.table_schema
       join information_schema.constraint_column_usage ccu
         on tc.constraint_name = ccu.constraint_name
        and tc.table_schema = ccu.table_schema
      where tc.constraint_type = 'FOREIGN KEY'
        and tc.table_schema = 'public'
        and tc.table_name = $1
      order by kcu.column_name`,
    [tabla],
  );
  return rows.map((f) => ({
    columna: f.columna,
    tablaReferenciada: f.tabla_referenciada,
    columnaReferenciada: f.columna_referenciada,
  }));
}
