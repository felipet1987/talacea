# Migración FastAPI → Next.js, fase 1: persistencia

> **Para agentes ejecutores:** SUB-SKILL REQUERIDO: usar
> superpowers:subagent-driven-development (recomendado) o
> superpowers:executing-plans para implementar este plan tarea por tarea.
> Los pasos usan casillas (`- [ ]`) para el seguimiento.

**Objetivo:** dejar en `web/` un esquema Drizzle que produzca exactamente las
mismas tablas que hoy produce Alembic en `api/`, con su migración generada, su
cliente de base de datos y la infraestructura de pruebas contra Postgres.

**Arquitectura:** el esquema se declara en TypeScript (`src/lib/db/esquema.ts`)
y `drizzle-kit` genera el SQL. La verificación no es "parece correcto": se
captura un `pg_dump --schema-only` de la base migrada por Alembic como artefacto
committeado, y la migración de Drizzle debe producir un DDL equivalente. Esa
referencia sobrevive al borrado de `api/`.

**Stack:** Node 24, Postgres 16 en el puerto 5433, `drizzle-orm`,
`drizzle-kit`, `pg`, vitest.

## Restricciones globales

- **Los identificadores UUID se generan en la aplicación, no en la base.** El
  backend Python usa `default=uuid.uuid4` (lado Python), así que las columnas
  `id` **no llevan** `DEFAULT gen_random_uuid()`. Nunca escribir
  `.defaultRandom()` en una columna `id`: introduce una diferencia de DDL contra
  la referencia. Lo mismo con las marcas de tiempo (`iniciada_en`, `creado_en`):
  su valor por defecto es de Python, no `server_default`.
- **Nombres de columna explícitos.** Las claves TypeScript van en camelCase y
  los nombres de columna en snake_case, escritos a mano en cada builder
  (`uuid("paciente_id")`). No depender de la conversión automática por
  configuración.
- **Puerto 5433**, no 5432: el 5432 del host lo ocupa otro proyecto.
- **No se toca `api/`.** Se lee para comparar; se borra en la fase 6.
- **Español neutro impersonal** en comentarios, mensajes de commit y
  documentación. Se permite inglés para términos técnicos establecidos.
- **`AGENTS.md`**: esta versión de Next tiene cambios de API respecto de lo
  conocido. Antes de escribir código de Next (`after()`, route handlers,
  streaming) hay que leer la guía correspondiente en `node_modules/next/dist/docs/`.
- **El trabajo ocurre en un worktree de git, no en el checkout principal.** Los
  comandos se corren desde la raíz del worktree salvo que el paso diga otra
  cosa; ahí es donde viven `package.json`, `src/` y `docs/`. El backend Python
  de referencia se lee siempre por ruta absoluta
  (`/Users/muruna/Documents/talacea/api`), porque el worktree no está a su
  lado. No se escribe nada dentro de `api/`.
- El worktree necesita sus propias dependencias: `npm install` ya corrió al
  crearlo. Si `node_modules` no está, correrlo antes de empezar.

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `docker-compose.yml` | Postgres 16 en 5433 (copia del de `api/`) |
| `.env.example`, `.env` | `DATABASE_URL`, `TEST_DATABASE_URL`, `ANTHROPIC_API_KEY`, `CARPETA_FUENTES`, `CWD_AGENTES` |
| `drizzle.config.ts` | Configuración de drizzle-kit |
| `src/lib/db/esquema.ts` | Las nueve tablas |
| `src/lib/db/cliente.ts` | Pool de `pg` e instancia de drizzle |
| `src/lib/db/esquema.test.ts` | Verifica columnas, tipos, nulabilidad e índices contra `information_schema` |
| `src/lib/db/introspeccion.ts` | Helpers de prueba que consultan `information_schema` |
| `drizzle/` | Migraciones generadas |
| `docs/esquema-referencia.sql` | DDL de referencia, volcado de la base migrada por Alembic |
| `src/app/api/prueba-concepto/route.ts` | Prueba de concepto de `after()` + SDK; se borra en la tarea 8 |

---

### Tarea 1: Capturar el DDL de referencia desde Alembic

Sin esta referencia no hay con qué comparar, y se pierde al borrar `api/`.

**Archivos:**
- Crear: `docs/esquema-referencia.sql`

**Interfaces:**
- Produce: `docs/esquema-referencia.sql`, el DDL contra el que la tarea 6
  compara.

- [ ] **Paso 1: Levantar Postgres y crear las bases**

```bash
docker compose -f /Users/muruna/Documents/talacea/api/docker-compose.yml up -d
sleep 5
docker compose -f /Users/muruna/Documents/talacea/api/docker-compose.yml exec -T db \
  psql -U talacea -c "CREATE DATABASE talacea_test;"
```

Esperado: `CREATE DATABASE`. Si dice que ya existe, seguir.

- [ ] **Paso 2: Aplicar las migraciones de Alembic**

```bash
(cd /Users/muruna/Documents/talacea/api && uv run alembic upgrade head)
```

Esperado: termina sin error, la última línea menciona `93bf6d92ef80` u otra
revisión de cabeza.

- [ ] **Paso 3: Volcar el esquema**

```bash
docker compose -f /Users/muruna/Documents/talacea/api/docker-compose.yml exec -T db \
  pg_dump -U talacea --schema-only --no-owner --no-privileges talacea \
  > docs/esquema-referencia.sql
```

- [ ] **Paso 4: Verificar que el volcado tiene las nueve tablas**

```bash
grep -c "^CREATE TABLE" docs/esquema-referencia.sql
grep "^CREATE TABLE" docs/esquema-referencia.sql
```

Esperado: `10` — las nueve tablas del dominio más `alembic_version`. Los nombres
deben ser `alembic_version`, `corrida`, `episodio`, `evento_corrida`, `fuente`,
`hito`, `incidencia`, `paciente`, `propuesta`, `tabla_maestra_tipo`.

- [ ] **Paso 5: Anotar en el archivo de dónde salió**

Insertar al comienzo de `docs/esquema-referencia.sql`:

```sql
-- Referencia del esquema producido por las migraciones de Alembic de api/,
-- capturada el 2026-08-05 con:
--   pg_dump -U talacea --schema-only --no-owner --no-privileges talacea
--
-- Existe para verificar que el esquema Drizzle de web/ produce las mismas
-- tablas. Se conserva despues de borrar api/: es el unico registro de cual era
-- el esquema de origen. No se edita a mano.
```

- [ ] **Paso 6: Commit**

```bash
git add docs/esquema-referencia.sql
git commit -m "chore: capturar el DDL de referencia producido por Alembic"
```

---

### Tarea 2: Infraestructura de datos en `web/`

**Archivos:**
- Crear: `docker-compose.yml`, `.env.example`, `.env`, `drizzle.config.ts`
- Modificar: `package.json` (dependencias y scripts), `.gitignore`

**Interfaces:**
- Produce: `npm run db:generate`, `npm run db:migrate`, `npm run db:push`;
  las variables `DATABASE_URL` y `TEST_DATABASE_URL`.

- [ ] **Paso 1: Copiar docker-compose.yml**

```bash
cp /Users/muruna/Documents/talacea/api/docker-compose.yml ./docker-compose.yml
```

- [ ] **Paso 2: Instalar dependencias**

```bash
npm install drizzle-orm pg
npm install -D drizzle-kit @types/pg tsx dotenv
```

- [ ] **Paso 3: Crear `.env.example`**

```bash
# Postgres publicado por docker-compose.yml en el puerto 5433 del host (no el
# 5432 por defecto, que ya lo ocupa un contenedor de otro proyecto).
DATABASE_URL=postgres://talacea:talacea@localhost:5433/talacea
TEST_DATABASE_URL=postgres://talacea:talacea@localhost:5433/talacea_test

# Carpeta que lee el Recolector. Es tambien el cwd de los agentes: el SDK
# deriva de ahi el directorio donde guarda los transcripts de sesion, por eso
# no puede variar entre corridas.
CARPETA_FUENTES=datos_muestra
CWD_AGENTES=datos_muestra

ANTHROPIC_API_KEY=
```

- [ ] **Paso 4: Crear el `.env` local**

```bash
cp .env.example .env
```

Completar `ANTHROPIC_API_KEY` con una clave válida. Sin ella la tarea 8 falla.

- [ ] **Paso 5: Exceptuar `.env.example` del gitignore**

`.gitignore` ignora `.env*`, así que el ejemplo no se versionaría. Agregar
inmediatamente después de la línea `.env*`:

```gitignore
!.env.example
```

- [ ] **Paso 6: Verificar que git ve el ejemplo y no el real**

```bash
git status --porcelain --untracked-files=all | grep -E "\.env"
```

Esperado: aparece `.env.example`, **no** aparece `.env`. Si aparece `.env`,
corregir el `.gitignore` antes de seguir.

- [ ] **Paso 7: Crear `drizzle.config.ts`**

```typescript
import { defineConfig } from "drizzle-kit";
import "dotenv/config";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/esquema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
```

- [ ] **Paso 8: Agregar los scripts a `package.json`**

Dentro de `"scripts"`:

```json
"db:generate": "drizzle-kit generate",
"db:migrate": "drizzle-kit migrate",
"db:push": "drizzle-kit push"
```

- [ ] **Paso 9: Verificar que drizzle-kit arranca**

```bash
npx drizzle-kit --version
```

Esperado: imprime una versión sin error de configuración.

- [ ] **Paso 10: Commit**

```bash
git add docker-compose.yml .env.example .gitignore drizzle.config.ts package.json package-lock.json
git commit -m "chore: traer la infraestructura de datos a web con Drizzle"
```

---

### Tarea 3: Esquema — pacientes, episodios, hitos y fuentes

> **Nota posterior a la ejecución.** Las pruebas que siguen se implementaron tal
> cual, y la revisión encontró que no discriminaban: comprobaban que existiera un
> índice con cierto nombre, no que fuera único, y no verificaban ninguna clave
> foránea. La ronda de corrección amplió `indicesDe` a `{ nombre, esUnico }` y
> agregó `referenciasDe`. El código en `src/lib/db/` es la versión buena; los
> bloques de abajo quedan como registro de lo que se instruyó.

**Archivos:**
- Crear: `src/lib/db/esquema.ts`, `src/lib/db/introspeccion.ts`,
  `src/lib/db/esquema.test.ts`

**Interfaces:**
- Produce: las tablas `paciente`, `episodio`, `hito` y `fuente` exportadas desde
  `src/lib/db/esquema.ts`; los helpers `columnasDe(tabla)` e `indicesDe(tabla)`
  desde `src/lib/db/introspeccion.ts`.

- [ ] **Paso 1: Escribir los helpers de introspección**

Crear `src/lib/db/introspeccion.ts`:

```typescript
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

/** Nombres de los indices de una tabla, ordenados. */
export async function indicesDe(tabla: string): Promise<string[]> {
  const { rows } = await poolDePrueba().query(
    `select indexname from pg_indexes
      where schemaname = 'public' and tablename = $1
      order by indexname`,
    [tabla],
  );
  return rows.map((f) => f.indexname);
}
```

- [ ] **Paso 2: Escribir la prueba que falla**

Crear `src/lib/db/esquema.test.ts`:

```typescript
// @vitest-environment node
import { afterAll, describe, expect, it } from "vitest";
import { cerrarPool, columnasDe, indicesDe } from "./introspeccion";

afterAll(cerrarPool);

describe("paciente", () => {
  it("tiene las columnas del backend Python, con sus tipos y nulabilidad", async () => {
    expect(await columnasDe("paciente")).toEqual([
      { nombre: "comuna", tipo: "character varying", nulable: true, largo: 100 },
      { nombre: "edad_rango", tipo: "character varying", nulable: false, largo: 20 },
      { nombre: "id", tipo: "uuid", nulable: false, largo: null },
      { nombre: "nombre", tipo: "character varying", nulable: false, largo: 200 },
      { nombre: "prevision", tipo: "character varying", nulable: true, largo: 50 },
      { nombre: "region", tipo: "character varying", nulable: true, largo: 100 },
      { nombre: "rut", tipo: "character varying", nulable: false, largo: 20 },
      { nombre: "sexo", tipo: "character varying", nulable: true, largo: 10 },
      { nombre: "telefono", tipo: "character varying", nulable: true, largo: 30 },
    ]);
  });

  it("indexa el rut de forma unica", async () => {
    expect(await indicesDe("paciente")).toContain("ix_paciente_rut");
  });
});

describe("episodio", () => {
  it("indexa paciente_id, especialidad, prioridad y clave_maestra", async () => {
    const indices = await indicesDe("episodio");
    expect(indices).toEqual(
      expect.arrayContaining([
        "ix_episodio_paciente_id",
        "ix_episodio_especialidad",
        "ix_episodio_prioridad",
        "ix_episodio_clave_maestra",
      ]),
    );
  });

  it("deja opcionales los campos clinicos que la maestra no siempre trae", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("episodio")).map((c) => [c.nombre, c]),
    );
    expect(porNombre.plazo_ges_dias.nulable).toBe(true);
    expect(porNombre.diagnostico.nulable).toBe(true);
    expect(porNombre.clave_maestra.nulable).toBe(true);
    expect(porNombre.fecha_ingreso.nulable).toBe(false);
    expect(porNombre.es_ges.nulable).toBe(false);
  });
});

describe("hito", () => {
  it("deja la fecha nulable: un hito ausente y uno pendiente no son lo mismo", async () => {
    const fecha = (await columnasDe("hito")).find((c) => c.nombre === "fecha");
    expect(fecha?.nulable).toBe(true);
  });

  it("hace unico el trio episodio, tipo y fuente", async () => {
    expect(await indicesDe("hito")).toContain("uq_hito_episodio_tipo_fuente");
  });
});

describe("fuente", () => {
  it("indexa el slug de forma unica", async () => {
    expect(await indicesDe("fuente")).toContain("ix_fuente_slug");
  });
});
```

- [ ] **Paso 3: Correr la prueba y verificar que falla**

```bash
npx vitest run src/lib/db/esquema.test.ts
```

Esperado: FALLA. `columnasDe("paciente")` devuelve `[]` porque `talacea_test`
está vacía.

- [ ] **Paso 4: Escribir el esquema**

Crear `src/lib/db/esquema.ts`:

```typescript
/**
 * Tablas del backend.
 *
 * Los identificadores UUID se generan en la aplicacion, no en la base: asi las
 * herramientas de los agentes devuelven el id sin un round-trip adicional. Por
 * eso ninguna columna `id` lleva `defaultRandom()`.
 */
import {
  boolean,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const paciente = pgTable(
  "paciente",
  {
    id: uuid("id").primaryKey(),
    nombre: varchar("nombre", { length: 200 }).notNull(),
    /**
     * Token o RUT canonico. La maestra entrega 'ANON-0000001', que no es
     * numerico: por eso la columna es texto y no un entero con dv aparte.
     */
    rut: varchar("rut", { length: 20 }).notNull(),
    /** Tramo etario ('70-79'), que es lo que la fuente reporta. */
    edadRango: varchar("edad_rango", { length: 20 }).notNull(),
    /** 98 de las 500 filas de la maestra vienen sin prevision. */
    prevision: varchar("prevision", { length: 50 }),
    telefono: varchar("telefono", { length: 30 }),
    comuna: varchar("comuna", { length: 100 }),
    region: varchar("region", { length: 100 }),
    /**
     * Codigo sin traducir: el archivo no trae diccionario (303 filas en '2',
     * 197 en '1'), y una etiqueta inventada en una ficha clinica es peor que
     * un numero.
     */
    sexo: varchar("sexo", { length: 10 }),
  },
  (t) => [uniqueIndex("ix_paciente_rut").on(t.rut)],
);

export const fuente = pgTable(
  "fuente",
  {
    id: uuid("id").primaryKey(),
    nombre: varchar("nombre", { length: 100 }).notNull(),
    /**
     * Identidad estable, derivada del nombre una sola vez. Es lo que se publica
     * y lo que se lee en la matriz de trazabilidad: un UUID no le dice nada a
     * quien mira una respuesta. La llave primaria sigue siendo `id`.
     */
    slug: varchar("slug", { length: 100 }).notNull(),
    /** Nombre largo, para leerlo fuera de una tabla. */
    etiqueta: varchar("etiqueta", { length: 150 }).notNull(),
    detalle: text("detalle").notNull(),
    salud: varchar("salud", { length: 20 }).notNull(),
    ultimaLectura: timestamp("ultima_lectura", { withTimezone: true }),
    registrosLeidos: integer("registros_leidos").notNull(),
  },
  (t) => [
    unique("fuente_nombre_key").on(t.nombre),
    uniqueIndex("ix_fuente_slug").on(t.slug),
  ],
);

export const episodio = pgTable(
  "episodio",
  {
    id: uuid("id").primaryKey(),
    pacienteId: uuid("paciente_id")
      .notNull()
      .references(() => paciente.id),
    especialidad: varchar("especialidad", { length: 200 }).notNull(),
    establecimiento: varchar("establecimiento", { length: 150 }).notNull(),
    fechaIngreso: date("fecha_ingreso").notNull(),
    esGes: boolean("es_ges").notNull(),
    plazoGesDias: integer("plazo_ges_dias"),
    fechaUltimoMovimiento: date("fecha_ultimo_movimiento").notNull(),
    estadoRuta: varchar("estado_ruta", { length: 50 }).notNull(),

    codigoDiagnostico: varchar("codigo_diagnostico", { length: 20 }),
    diagnostico: text("diagnostico"),
    sospechaDiag: text("sospecha_diag"),
    motivoResumen: text("motivo_resumen"),
    prioridad: varchar("prioridad", { length: 50 }),
    estadoRevision: varchar("estado_revision", { length: 60 }),
    origenDato: varchar("origen_dato", { length: 50 }),
    usuarioCreacion: varchar("usuario_creacion", { length: 60 }),
    fechaCreacionRegistro: date("fecha_creacion_registro"),
    usuarioUltimaModificacion: varchar("usuario_ultima_modificacion", { length: 60 }),

    /**
     * Hilo hacia la fila cruda de staging. Es una referencia logica indexada y
     * NO una FK: staging se trunca y recarga en cada corrida, y una FK real
     * haria fallar ese TRUNCATE, acoplando el ciclo de vida de la zona de
     * aterrizaje al de los datos ya normalizados.
     */
    claveMaestra: varchar("clave_maestra", { length: 400 }),
  },
  (t) => [
    index("ix_episodio_paciente_id").on(t.pacienteId),
    index("ix_episodio_especialidad").on(t.especialidad),
    index("ix_episodio_prioridad").on(t.prioridad),
    uniqueIndex("ix_episodio_clave_maestra").on(t.claveMaestra),
  ],
);

export const hito = pgTable(
  "hito",
  {
    id: uuid("id").primaryKey(),
    episodioId: uuid("episodio_id")
      .notNull()
      .references(() => episodio.id),
    tipo: varchar("tipo", { length: 50 }).notNull(),
    /**
     * `null` = el hito todavia no ocurre. Es lo que hace visible un vacio de
     * trazabilidad: un hito ausente y un hito pendiente no son lo mismo.
     */
    fecha: date("fecha"),
    /**
     * Referencia por id y no por nombre: renombrar una fuente no debe
     * huerfanizar los hitos que respalda.
     */
    fuenteId: uuid("fuente_id")
      .notNull()
      .references(() => fuente.id),
    observacion: text("observacion"),
  },
  (t) => [
    index("ix_hito_episodio_id").on(t.episodioId),
    index("ix_hito_fuente_id").on(t.fuenteId),
    // Un mismo hito reportado por la misma fuente es el mismo hito, aunque la
    // normalizacion vuelva a correr: es la clave de upsert de la ingesta.
    unique("uq_hito_episodio_tipo_fuente").on(t.episodioId, t.tipo, t.fuenteId),
  ],
);
```

Cada tarea importa solo lo que usa: la 4 agrega `doublePrecision` a la lista de
imports y la 5 agrega `serial`. Un import sin usar rompe el lint.

- [ ] **Paso 5: Aplicar el esquema a la base de prueba**

`drizzle-kit` lee `DATABASE_URL` desde `drizzle.config.ts`, así que para
apuntar a la base de prueba se sobreescribe esa variable en la invocación:

```bash
DATABASE_URL="postgres://talacea:talacea@localhost:5433/talacea_test" \
  npx drizzle-kit push --force
```

Esperado: aplica los cambios sin error.

Como se repite en las tareas 4 y 5, agregarlo a los scripts de `package.json`:

```json
"db:push:test": "DATABASE_URL=postgres://talacea:talacea@localhost:5433/talacea_test drizzle-kit push --force"
```

y usar `npm run db:push:test` de aquí en adelante.

- [ ] **Paso 6: Correr la prueba y verificar que pasa**

```bash
npx vitest run src/lib/db/esquema.test.ts
```

Esperado: PASA. Si falla por un tipo o un largo, corregir `esquema.ts` — la
prueba refleja lo que hoy produce Alembic y es la que tiene razón.

- [ ] **Paso 7: Commit**

```bash
git add src/lib/db/
git commit -m "feat: declarar en Drizzle las tablas de pacientes, episodios, hitos y fuentes"
```

---

### Tarea 4: Esquema — corridas, eventos, propuestas e incidencias

**Archivos:**
- Modificar: `src/lib/db/esquema.ts`, `src/lib/db/esquema.test.ts`

**Interfaces:**
- Consume: `paciente`, `episodio`, `fuente` de la tarea 3.
- Produce: las tablas `corrida`, `eventoCorrida`, `propuesta` e `incidencia`.

- [ ] **Paso 1: Cargar el `.env` en las pruebas**

La tarea 3 tuvo que pasar `TEST_DATABASE_URL` a mano en cada corrida porque
vitest no lee el `.env`. Se arregla una vez, aquí, para las tareas que siguen.

Agregar como primera línea de `vitest.config.ts`:

```typescript
import "dotenv/config";
```

Verificar que la variable llega sin pasarla en la línea de comandos:

```bash
npx vitest run src/lib/db/esquema.test.ts
```

Esperado: las siete pruebas de la tarea 3 siguen pasando, sin `TEST_DATABASE_URL`
en el comando.

- [ ] **Paso 2: Agregar las pruebas que fallan**

Añadir al final de `src/lib/db/esquema.test.ts`:

```typescript
describe("corrida", () => {
  it("registra el identificador de sesion del SDK y el costo", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("corrida")).map((c) => [c.nombre, c]),
    );
    expect(porNombre.session_id).toEqual({
      nombre: "session_id",
      tipo: "character varying",
      nulable: true,
      largo: 100,
    });
    expect(porNombre.costo_usd.tipo).toBe("double precision");
    expect(porNombre.terminada_en.tipo).toBe("timestamp with time zone");
    expect(porNombre.iniciada_en.nulable).toBe(false);
  });

  it("indexa el agente sin exigir unicidad: un agente tiene muchas corridas", async () => {
    expect(await indicesDe("corrida")).toContainEqual({
      nombre: "ix_corrida_agente",
      esUnico: false,
    });
  });

  it("no referencia ninguna otra tabla", async () => {
    expect(await referenciasDe("corrida")).toEqual([]);
  });
});

describe("evento_corrida", () => {
  it("guarda orden y contenido no nulos: es el historico que reproduce el stream", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("evento_corrida")).map((c) => [c.nombre, c]),
    );
    expect(porNombre.orden.nulable).toBe(false);
    expect(porNombre.contenido.nulable).toBe(false);
    expect(porNombre.contenido.tipo).toBe("text");
  });

  it("indexa la corrida sin exigir unicidad: una corrida tiene muchos eventos", async () => {
    expect(await indicesDe("evento_corrida")).toContainEqual({
      nombre: "ix_evento_corrida_corrida_id",
      esUnico: false,
    });
  });

  it("referencia la corrida a la que pertenece", async () => {
    expect(await referenciasDe("evento_corrida")).toEqual([
      { columna: "corrida_id", tablaReferenciada: "corrida", columnaReferenciada: "id" },
    ]);
  });
});

describe("propuesta", () => {
  it("separa la accion propuesta de la aprobada, para que la auditoria muestre el cambio humano", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("propuesta")).map((c) => [c.nombre, c]),
    );
    expect(porNombre.accion_propuesta.nulable).toBe(false);
    expect(porNombre.accion_aprobada.nulable).toBe(true);
    expect(porNombre.resolutor.nulable).toBe(true);
    expect(porNombre.resuelta_en.nulable).toBe(true);
  });

  it("indexa episodio y estado, ninguno unico", async () => {
    const indices = await indicesDe("propuesta");
    expect(indices).toEqual(
      expect.arrayContaining([
        { nombre: "ix_propuesta_episodio_id", esUnico: false },
        { nombre: "ix_propuesta_estado", esUnico: false },
      ]),
    );
  });

  it("referencia el episodio y la corrida que la origino", async () => {
    expect(await referenciasDe("propuesta")).toEqual([
      { columna: "corrida_id", tablaReferenciada: "corrida", columnaReferenciada: "id" },
      { columna: "episodio_id", tablaReferenciada: "episodio", columnaReferenciada: "id" },
    ]);
  });
});

describe("incidencia", () => {
  it("deja opcionales el episodio y la corrida: una incidencia puede no tener episodio", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("incidencia")).map((c) => [c.nombre, c]),
    );
    expect(porNombre.fuente_id.nulable).toBe(false);
    expect(porNombre.episodio_id.nulable).toBe(true);
    expect(porNombre.corrida_id.nulable).toBe(true);
  });

  it("indexa fuente y estado, ninguno unico", async () => {
    const indices = await indicesDe("incidencia");
    expect(indices).toEqual(
      expect.arrayContaining([
        { nombre: "ix_incidencia_fuente_id", esUnico: false },
        { nombre: "ix_incidencia_estado", esUnico: false },
      ]),
    );
  });

  it("referencia la fuente, y opcionalmente el episodio y la corrida", async () => {
    expect(await referenciasDe("incidencia")).toEqual([
      { columna: "corrida_id", tablaReferenciada: "corrida", columnaReferenciada: "id" },
      { columna: "episodio_id", tablaReferenciada: "episodio", columnaReferenciada: "id" },
      { columna: "fuente_id", tablaReferenciada: "fuente", columnaReferenciada: "id" },
    ]);
  });
});
```

`indicesDe` devuelve `{ nombre, esUnico }` y `referenciasDe` devuelve
`{ columna, tablaReferenciada, columnaReferenciada }`, ambos ordenados por
nombre y por columna respectivamente. Los agregó la ronda de corrección de la
tarea 3, para que las pruebas detecten un `index()` puesto donde iba un
`uniqueIndex()` o un `.references()` faltante. Agregar `referenciasDe` a los
imports del archivo de pruebas.

- [ ] **Paso 3: Correr y verificar que falla**

```bash
npx vitest run src/lib/db/esquema.test.ts
```

Esperado: FALLA en los cuatro `describe` nuevos; los de la tarea 3 siguen
pasando. Este ROJO sí es genuino: la tarea 3 aplicó a `talacea_test` un esquema
que no declaraba estas cuatro tablas, y `drizzle-kit push` las eliminó. No
existen en la base.

- [ ] **Paso 4: Agregar las tablas**

Primero agregar `doublePrecision` a la lista de imports de
`drizzle-orm/pg-core`, en orden alfabético (queda entre `date` e `index`).
Luego añadir al final de `src/lib/db/esquema.ts`:

```typescript
export const corrida = pgTable(
  "corrida",
  {
    id: uuid("id").primaryKey(),
    agente: varchar("agente", { length: 30 }).notNull(),
    estado: varchar("estado", { length: 20 }).notNull(),
    sessionId: varchar("session_id", { length: 100 }),
    iniciadaEn: timestamp("iniciada_en", { withTimezone: true }).notNull(),
    terminadaEn: timestamp("terminada_en", { withTimezone: true }),
    costoUsd: doublePrecision("costo_usd"),
    error: text("error"),
  },
  (t) => [index("ix_corrida_agente").on(t.agente)],
);

/**
 * Traza persistida de una corrida.
 *
 * SSE no tiene replay: un cliente que se conecta tarde o se reconecta lee esta
 * tabla. Es tambien la fuente del stream en vivo, que consulta desde
 * `orden > n`.
 */
export const eventoCorrida = pgTable(
  "evento_corrida",
  {
    id: uuid("id").primaryKey(),
    corridaId: uuid("corrida_id")
      .notNull()
      .references(() => corrida.id),
    orden: integer("orden").notNull(),
    tipo: varchar("tipo", { length: 30 }).notNull(),
    contenido: text("contenido").notNull(),
    creadoEn: timestamp("creado_en", { withTimezone: true }).notNull(),
  },
  (t) => [index("ix_evento_corrida_corrida_id").on(t.corridaId)],
);

/**
 * Accion que un agente sugiere y que una persona debe resolver.
 *
 * `accion_propuesta` guarda lo que dijo el agente; `accion_aprobada` guarda lo
 * que finalmente autorizo la persona. Se guardan por separado para que la
 * auditoria muestre que cambio un humano.
 */
export const propuesta = pgTable(
  "propuesta",
  {
    id: uuid("id").primaryKey(),
    episodioId: uuid("episodio_id")
      .notNull()
      .references(() => episodio.id),
    corridaId: uuid("corrida_id").references(() => corrida.id),
    agente: varchar("agente", { length: 30 }).notNull(),
    motivo: text("motivo").notNull(),
    accionPropuesta: text("accion_propuesta").notNull(),
    accionAprobada: text("accion_aprobada"),
    nota: text("nota"),
    estado: varchar("estado", { length: 20 }).notNull(),
    resolutor: varchar("resolutor", { length: 100 }),
    resueltaEn: timestamp("resuelta_en", { withTimezone: true }),
  },
  (t) => [
    index("ix_propuesta_episodio_id").on(t.episodioId),
    index("ix_propuesta_estado").on(t.estado),
  ],
);

export const incidencia = pgTable(
  "incidencia",
  {
    id: uuid("id").primaryKey(),
    fuenteId: uuid("fuente_id")
      .notNull()
      .references(() => fuente.id),
    episodioId: uuid("episodio_id").references(() => episodio.id),
    corridaId: uuid("corrida_id").references(() => corrida.id),
    motivo: text("motivo").notNull(),
    estado: varchar("estado", { length: 20 }).notNull(),
  },
  (t) => [
    index("ix_incidencia_fuente_id").on(t.fuenteId),
    index("ix_incidencia_estado").on(t.estado),
  ],
);
```

- [ ] **Paso 5: Aplicar y correr**

```bash
npm run db:push:test
npx vitest run src/lib/db/esquema.test.ts
```

Esperado: PASA todo.

- [ ] **Paso 6: Commit**

```bash
git add src/lib/db/ vitest.config.ts
git commit -m "feat: declarar en Drizzle las tablas de corridas y decisiones"
```

---

### Tarea 5: Esquema — staging de la tabla maestra

**Archivos:**
- Modificar: `src/lib/db/esquema.ts`, `src/lib/db/esquema.test.ts`

**Interfaces:**
- Produce: la tabla `tablaMaestraTipo`.

- [ ] **Paso 1: Agregar la prueba que falla**

Añadir al final de `src/lib/db/esquema.test.ts`:

```typescript
describe("tabla_maestra_tipo", () => {
  it("refleja el archivo sin corregir nada: los tipos son laxos a proposito", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("tabla_maestra_tipo")).map((c) => [c.nombre, c]),
    );
    // `sexo` y `prevision` vienen como codigos numericos sin diccionario.
    expect(porNombre.sexo.tipo).toBe("integer");
    expect(porNombre.prevision.tipo).toBe("integer");
    // Todo lo demas es texto sin largo maximo: corregir aqui borraria la
    // evidencia de que el dato venia mal.
    expect(porNombre.rut_paciente.tipo).toBe("text");
    expect(porNombre.rut_paciente.largo).toBeNull();
    expect(porNombre.diagnostico.tipo).toBe("text");
    // Las fechas si se tipan: el driver las convierte al cargar.
    expect(porNombre.fecha_ingreso_lista.tipo).toBe("date");
  });

  it("usa un entero autoincremental como llave, no un uuid", async () => {
    const rowId = (await columnasDe("tabla_maestra_tipo")).find(
      (c) => c.nombre === "row_id",
    );
    expect(rowId?.tipo).toBe("integer");
    expect(rowId?.nulable).toBe(false);
  });

  it("hace unica la clave natural, que arma el cargador", async () => {
    expect(await indicesDe("tabla_maestra_tipo")).toContainEqual({
      nombre: "ix_tabla_maestra_tipo_clave_natural",
      esUnico: true,
    });
  });

  it("no referencia ninguna tabla del dominio, a proposito", async () => {
    // Staging se trunca y recarga en cada corrida. Una FK real haria fallar ese
    // TRUNCATE y acoplaria el ciclo de vida de la zona de aterrizaje al de los
    // datos ya normalizados. `episodio.clave_maestra` apunta aqui, pero como
    // referencia logica indexada, no como clave foranea.
    expect(await referenciasDe("tabla_maestra_tipo")).toEqual([]);
    expect(await referenciasDe("episodio")).not.toContainEqual(
      expect.objectContaining({ tablaReferenciada: "tabla_maestra_tipo" }),
    );
  });

  it("tiene las 26 columnas del archivo mas el row_id que agrega el cargador", async () => {
    expect(await columnasDe("tabla_maestra_tipo")).toHaveLength(27);
  });
});
```

- [ ] **Paso 2: Correr y verificar que falla**

```bash
npx vitest run src/lib/db/esquema.test.ts
```

Esperado: FALLA en el `describe` nuevo.

- [ ] **Paso 3: Agregar la tabla**

Primero agregar `serial` a la lista de imports de `drizzle-orm/pg-core`, en
orden alfabético (queda entre `pgTable` y `text`). Luego añadir al final de
`src/lib/db/esquema.ts`:

```typescript
/**
 * Zona de aterrizaje de TABLA_MAESTRA_TIPO.sql.
 *
 * Refleja el archivo sin corregir nada: los tipos son laxos a proposito.
 * Corregir aqui borraria la evidencia de que el dato venia mal. Ninguna
 * pantalla la consulta; existe para reproducir la normalizacion sin volver al
 * archivo y para responder de donde salio cada dato.
 */
export const tablaMaestraTipo = pgTable(
  "tabla_maestra_tipo",
  {
    rowId: serial("row_id").primaryKey(),

    /**
     * No es columna generada: convertir una fecha a texto depende de DateStyle
     * y Postgres rechaza expresiones no inmutables en columnas generadas. La
     * arma el cargador, unico escritor de staging.
     */
    claveNatural: text("clave_natural").notNull(),

    rutPaciente: text("rut_paciente"),
    nombrePaciente: text("nombre_paciente"),
    telefonoContacto: text("telefono_contacto"),
    codigoDiagnostico: text("codigo_diagnostico"),
    diagnostico: text("diagnostico"),
    sospechaDiag: text("sospecha_diag"),
    motivoResumen: text("motivo_resumen"),
    prioridad: text("prioridad"),
    ges: text("ges"),
    especialidadDestino: text("especialidad_destino"),
    estadoRevision: text("estado_revision"),
    fechaIngresoLista: date("fecha_ingreso_lista"),
    fechaUltimaActualizacion: date("fecha_ultima_actualizacion"),
    diasEnEspera: integer("dias_en_espera"),
    alertaVencimiento: text("alerta_vencimiento"),
    establecimientoOrigen: text("establecimiento_origen"),
    comunaPaciente: text("comuna_paciente"),
    region: text("region"),
    sexo: integer("sexo"),
    edadRango: text("edad_rango"),
    prevision: integer("prevision"),
    origenDato: text("origen_dato"),
    usuarioCreacion: text("usuario_creacion"),
    fechaCreacionRegistro: date("fecha_creacion_registro"),
    usuarioUltimaModificacion: text("usuario_ultima_modificacion"),
  },
  (t) => [uniqueIndex("ix_tabla_maestra_tipo_clave_natural").on(t.claveNatural)],
);
```

- [ ] **Paso 4: Aplicar y correr**

```bash
npm run db:push:test
npx vitest run src/lib/db/esquema.test.ts
```

Esperado: PASA todo.

- [ ] **Paso 5: Commit**

```bash
git add src/lib/db/
git commit -m "feat: declarar en Drizzle el staging de la tabla maestra"
```

---

### Tarea 6: Generar la migración y verificar el DDL contra la referencia

Es la verificación que da sentido a la fase: las pruebas anteriores comprueban
tabla por tabla; esta compara el esquema entero.

**Archivos:**
- Crear: `drizzle/0000_*.sql` (generado), `scripts/comparar-esquema.sh`

**Interfaces:**
- Consume: `docs/esquema-referencia.sql` de la tarea 1; el esquema completo de
  las tareas 3 a 5.
- Produce: la migración inicial en `drizzle/`.

- [ ] **Paso 1: Generar la migración**

```bash
npm run db:generate
ls drizzle/
```

Esperado: aparece un `.sql` y una carpeta `meta/`.

- [ ] **Paso 2: Escribir el comparador**

Crear `scripts/comparar-esquema.sh`:

```bash
#!/usr/bin/env bash
# Compara el esquema que produce Drizzle contra el que producia Alembic.
#
# No compara los archivos SQL: compara el catalogo de dos bases reales, porque
# dos DDL distintos pueden producir el mismo esquema y al reves. Normaliza el
# volcado quitando lo que no describe la estructura.
set -euo pipefail

# El contenedor de Postgres lo levanta el compose de api/, asi que ese es el
# proyecto de Docker al que pertenece. Apuntar al docker-compose.yml copiado en
# este repositorio seria otro proyecto y no encontraria el contenedor. La copia
# local pasa a mandar recien en la fase 6, cuando se borra api/.
COMPOSE="docker compose -f /Users/muruna/Documents/talacea/api/docker-compose.yml"
CANDIDATA=talacea_drizzle

$COMPOSE exec -T db psql -U talacea -c "DROP DATABASE IF EXISTS $CANDIDATA;"
$COMPOSE exec -T db psql -U talacea -c "CREATE DATABASE $CANDIDATA;"

DATABASE_URL="postgres://talacea:talacea@localhost:5433/$CANDIDATA" \
  npx drizzle-kit migrate

normalizar() {
  grep -v -E '^(--|SET |SELECT pg_catalog|$)' \
    | grep -v -E 'alembic_version|__drizzle_migrations' \
    | sed -E 's/[[:space:]]+$//' \
    | sort
}

$COMPOSE exec -T db pg_dump -U talacea --schema-only --no-owner --no-privileges \
  "$CANDIDATA" | normalizar > /tmp/candidata.txt
normalizar < docs/esquema-referencia.sql > /tmp/referencia.txt

diff -u /tmp/referencia.txt /tmp/candidata.txt && echo "Los esquemas coinciden."
```

```bash
chmod +x scripts/comparar-esquema.sh
```

- [ ] **Paso 3: Correr la comparación**

```bash
./scripts/comparar-esquema.sh
```

Esperado: el diff se reduce **exactamente** a los nombres autogenerados de las
nueve claves foráneas. El script sale con código 1 y no imprime `Los esquemas
coinciden.`, porque conserva esa diferencia visible a propósito en vez de
normalizarla.

Es un comparador de inspección, no una compuerta automática de aprobar o
reprobar. Quien lo corra debe leer el diff y confirmar que solo contiene esas
nueve líneas.

Diferencias aceptadas, decididas y registradas:

- **Nombres de constraint de clave foránea.** Alembic y Drizzle los generan
  distinto. Los nueve pares columna → columna referenciada son idénticos,
  verificado consultando `information_schema` en ambas bases.
- **Orden de columnas en `fuente`, `hito`, `incidencia` y `paciente`.** Es una
  diferencia real, no cosmética. Se acepta porque nada depende del orden
  posicional: los `INSERT` de `TABLA_MAESTRA_TIPO.sql` nombran sus columnas, el
  acceso de la aplicación pasa por Drizzle, y `tabla_maestra_tipo` —la única
  tabla que se carga masivamente— conserva el mismo orden que en Alembic.
  Alinear `esquema.ts` obligaría a declarar campos en un orden poco natural sin
  ningún beneficio.

Si aparece cualquier **otra** diferencia, decidir caso por caso y anotar la
decisión en el mensaje de commit. Las tres que conviene esperar:

- **Nombres de constraint autogenerados** (`episodio_paciente_id_fkey` vs
  `fk_...`): son cosméticos si el par de columnas es el mismo. Se aceptan.
- **`DEFAULT gen_random_uuid()` en alguna columna `id`**: **no** se acepta —
  significa que se escribió `.defaultRandom()`. Quitarlo, ver las restricciones
  globales.
- **`real` en vez de `double precision` en `corrida.costo_usd`**: no se acepta;
  cambiar el builder hasta que coincida.

- [ ] **Paso 4: Commit**

```bash
git add drizzle/ scripts/comparar-esquema.sh
git commit -m "feat: generar la migracion inicial y verificarla contra el esquema de Alembic"
```

---

### Tarea 7: Cliente de base de datos

**Archivos:**
- Crear: `src/lib/db/cliente.ts`, `src/lib/db/cliente.test.ts`

**Interfaces:**
- Produce: `db` (instancia de drizzle sobre el pool) y `cerrarDb()`, que usan
  todos los repositorios de las fases siguientes.

- [ ] **Paso 1: Escribir la prueba que falla**

Crear `src/lib/db/cliente.test.ts`:

```typescript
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
```

- [ ] **Paso 2: Correr y verificar que falla**

```bash
npx vitest run src/lib/db/cliente.test.ts
```

Esperado: FALLA — no existe `./cliente`.

- [ ] **Paso 3: Escribir el cliente**

Crear `src/lib/db/cliente.ts`:

```typescript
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

export async function cerrarDb(): Promise<void> {
  await pool.end();
}
```

- [ ] **Paso 4: Correr y verificar que pasa**

```bash
npx vitest run src/lib/db/cliente.test.ts
```

Esperado: PASA.

- [ ] **Paso 5: Correr la suite completa, para no haber roto nada**

```bash
npm test
```

Esperado: pasan las pruebas existentes de dominio, componentes y contrato, más
las nuevas de base de datos.

- [ ] **Paso 6: Commit**

```bash
git add src/lib/db/cliente.ts src/lib/db/cliente.test.ts
git commit -m "feat: agregar el cliente de base de datos sobre el pool de pg"
```

---

### Tarea 8: Prueba de concepto de `after()` y el SDK de agentes

> **No ejecutada.** Se omitió por decisión al ejecutar la fase 1: requiere una
> `ANTHROPIC_API_KEY` que un subagente no puede proveer. El supuesto que esta
> tarea existía para confirmar —que `after()` sobrevive a la respuesta y que el
> SDK arranca dentro del proceso de Next— **sigue sin verificar**. Conviene
> hacerla antes de planificar la fase 5. Los pasos siguen siendo válidos tal
> como están escritos.

Confirma temprano lo que la fase 5 da por sentado: que un `after()` sobrevive a
la respuesta y que el SDK corre dentro del proceso de Next. Descubrirlo aquí
cuesta una tarea; descubrirlo en la fase 5 cuesta la fase.

**Archivos:**
- Crear: `src/app/api/prueba-concepto/route.ts` (temporal, se borra en el paso 7)

**Interfaces:**
- Consume: `db` y la tabla `eventoCorrida` de las tareas 4 y 7.
- Produce: nada permanente. El resultado es la confirmación, anotada en la spec.

- [ ] **Paso 1: Leer la guía de Next sobre trabajo posterior a la respuesta**

```bash
ls node_modules/next/dist/docs/
grep -rl "after" node_modules/next/dist/docs/ | head
```

Leer el documento que corresponda antes de escribir el route handler.
`AGENTS.md` advierte que esta versión tiene cambios de API respecto de lo
conocido: la firma y el import de `after()` se toman de ahí, no de memoria.

- [ ] **Paso 2: Instalar el SDK de agentes**

```bash
npm install @anthropic-ai/claude-agent-sdk
```

- [ ] **Paso 3: Confirmar la superficie real del SDK**

```bash
ls node_modules/@anthropic-ai/claude-agent-sdk/
grep -n "PermissionResult\|canUseTool\|createSdkMcpServer\|resume" \
  node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts | head -30
```

Anotar las formas reales de `PermissionResult` y del mensaje de resultado
(dónde vienen `session_id` y el costo). La fase 5 las necesita, y la spec
advierte que la documentación pública las devolvió truncadas.

- [ ] **Paso 4: Escribir el route handler de prueba**

Crear `src/app/api/prueba-concepto/route.ts`. Usar el import y la firma de
`after()` que indique la guía leída en el paso 1:

```typescript
import { after } from "next/server";
import { db } from "@/lib/db/cliente";
import { corrida, eventoCorrida } from "@/lib/db/esquema";

/**
 * Temporal. Confirma dos supuestos de la fase 5: que after() sigue corriendo
 * despues de que la respuesta salio, y que el SDK de agentes arranca dentro del
 * proceso de Next. Se borra al terminar la tarea.
 */
export async function POST() {
  const corridaId = crypto.randomUUID();
  await db.insert(corrida).values({
    id: corridaId,
    agente: "prueba",
    estado: "en_curso",
    iniciadaEn: new Date(),
  });

  after(async () => {
    const { query } = await import("@anthropic-ai/claude-agent-sdk");
    let texto = "";
    for await (const mensaje of query({
      prompt: "Responde unicamente con la palabra: listo",
      options: { maxTurns: 1 },
    })) {
      texto += JSON.stringify(mensaje);
    }

    await db.insert(eventoCorrida).values({
      id: crypto.randomUUID(),
      corridaId,
      orden: 0,
      tipo: "texto",
      contenido: texto.slice(0, 2000),
      creadoEn: new Date(),
    });
  });

  return Response.json({ corridaId }, { status: 201 });
}
```

- [ ] **Paso 5: Correr contra un build, no contra `next dev`**

El hot reload puede cortar un `after()` en vuelo, así que la prueba de concepto
no se hace en modo desarrollo.

```bash
npm run build
npm run start &
sleep 5
curl -s -X POST http://localhost:3000/api/prueba-concepto
```

Anotar el `corridaId` que devuelve.

- [ ] **Paso 6: Verificar que el trabajo posterior corrió**

Esperar unos segundos y consultar:

```bash
docker compose -f /Users/muruna/Documents/talacea/api/docker-compose.yml \
  exec -T db psql -U talacea -c \
  "select tipo, left(contenido, 120) from evento_corrida;"
```

Esperado: una fila con contenido no vacío. Eso confirma las dos cosas a la vez.

Si la fila no aparece, **detenerse y reportar**: es un hallazgo que cambia el
diseño de la fase 5, no algo que se resuelva improvisando. Las causas probables
son que `after()` no sobreviva en esta versión de Next, o que el SDK no
encuentre el binario de Claude Code desde el proceso de Next.

- [ ] **Paso 7: Limpiar**

```bash
kill %1
rm src/app/api/prueba-concepto/route.ts
docker compose -f /Users/muruna/Documents/talacea/api/docker-compose.yml \
  exec -T db psql -U talacea -c \
  "delete from evento_corrida; delete from corrida;"
```

- [ ] **Paso 8: Anotar el resultado en la spec**

En `docs/superpowers/specs/2026-08-05-migrar-api-a-nextjs-design.md`, bajo
"Riesgos conocidos", reemplazar el ítem sobre las formas del SDK por lo que se
confirmó en el paso 3, con las firmas reales.

- [ ] **Paso 9: Commit**

```bash
git add package.json package-lock.json docs/superpowers/specs/
git commit -m "chore: confirmar que after() y el SDK de agentes conviven dentro de Next"
```

---

## Al terminar la fase

La base de datos tiene el mismo esquema que producía Alembic, verificado por
comparación de catálogos. `web/` sabe conectarse, hay pruebas contra Postgres
corriendo en la suite, y los dos supuestos más riesgosos de la fase 5 están
confirmados o desmentidos temprano.

La fase 2 (ingesta) puede empezar: tiene el esquema, el cliente y la tabla de
staging.

**Punto abierto para la fase 2: las migraciones generadas no están aplicadas a
ninguna base real.** `drizzle/0000_next_hobgoblin.sql` es la única migración
que existe hoy. `talacea` (desarrollo, con los 500 registros de demo que
comparte con el backend Python) tiene su esquema creado por Alembic y solo
lleva la tabla `alembic_version`: nunca pasó por `drizzle-kit migrate`, así que
no tiene `drizzle.__drizzle_migrations` ni registro de que `0000_*` ya está
aplicada. `talacea_test` se construyó con `db:push:test` (`drizzle-kit push`),
que sincroniza el esquema directamente y tampoco deja ese registro. La única
base donde `0000_next_hobgoblin.sql` se aplicó de verdad con `drizzle-kit
migrate` es la base efímera `talacea_drizzle` que crea y destruye
`scripts/comparar-esquema.sh` en cada corrida.

Esto significa que cuando la fase 2 genere `drizzle/0001_*.sql`, no hay ninguna
base donde aplicarla con `db:migrate`: ni `talacea` ni `talacea_test` conocen
el punto de partida. Hay que decidir una de estas dos vías antes de generar esa
migración:

1. **Baseline manual:** insertar a mano en `talacea` y `talacea_test` la fila
   correspondiente a `0000_next_hobgoblin.sql` en `drizzle.__drizzle_migrations`
   (creando esa tabla si no existe), declarando que esa migración ya está
   aplicada aunque no haya pasado por `drizzle-kit migrate`. A partir de ahí
   `db:migrate` funciona con normalidad para `0001_*` en adelante.
2. **Posponer el baseline hasta la fase 6:** aceptar que, mientras `api/` siga
   existiendo y Alembic siga siendo dueño de `talacea`, la única vía de
   aplicación en desarrollo sigue siendo `db:push:test` sobre `talacea_test`
   (nunca contra `talacea`, que administra Alembic). El baseline con
   `drizzle-kit migrate` se hace recién en la fase 6, cuando `api/` se borra y
   Drizzle pasa a ser el único dueño del esquema de `talacea`.

**Sigue pendiente de decisión, y aparece recién en la fase 3:** si componer los
badges del sidebar desde `/metricas`, `/propuestas` e `/incidencias` resulta
demasiado charlatán, la alternativa es extender `/metricas` — lo que rompe
"contrato idéntico" y hay que decidirlo entonces.
