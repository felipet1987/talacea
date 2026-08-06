# Migración FastAPI → Next.js, fase 2: ingesta

> **Para agentes ejecutores:** SUB-SKILL REQUERIDO: usar
> superpowers:subagent-driven-development (recomendado) o
> superpowers:executing-plans para implementar este plan tarea por tarea.
> Los pasos usan casillas (`- [ ]`) para el seguimiento.

**Objetivo:** portar la ingesta de la tabla maestra —cargador, normalizador,
upsert idempotente y comando de línea— de modo que `npm run cargar-maestra`
produzca en Postgres exactamente el mismo estado que hoy produce el comando
Python.

**Arquitectura:** tres piezas con responsabilidades separadas, como en el
original. El **cargador** vuelca el archivo a la zona de staging sin
interpretarlo. El **normalizador** es una función pura que convierte una fila de
staging en entidades del dominio, o en una fila inválida. Los **repositorios**
escriben con upsert por clave natural, de modo que correr la ingesta dos veces
no duplique nada.

**Stack:** Node 24, Postgres 16 en el puerto 5433, `drizzle-orm`, `tsx`, vitest.

## Restricciones globales

- **La verificación es de resultado, no de forma.** El backend Python sigue
  vivo en `/Users/muruna/Documents/talacea/api` y su comando produce el estado
  de referencia. Al terminar, correr ambas ingestas sobre bases distintas y
  comparar el contenido debe dar lo mismo. Cuando una prueba y el
  comportamiento de Python discrepen, **Python tiene razón** salvo que se
  determine que Python tiene un defecto, y en ese caso se reporta en vez de
  replicarlo en silencio.
- **Las columnas `date` de Drizzle devuelven texto `YYYY-MM-DD`, no `Date`.**
  Es el modo por defecto y conviene conservarlo: comparar esas cadenas
  lexicográficamente da el mismo orden que comparar fechas, y evita toda la
  clase de errores de zona horaria que aparece al convertir. **No agregar
  `{ mode: "date" }` a las columnas del esquema.** Los tipos del normalizador
  usan `string` para las fechas.
- **Los identificadores UUID se generan en la aplicación** con
  `crypto.randomUUID()`, nunca en la base. Ver la fase 1.
- **Español neutro impersonal** en comentarios, mensajes de commit y
  documentación. Se permite inglés para términos técnicos establecidos.
- `/Users/muruna/Documents/talacea/api` es de **solo lectura**: se le corren
  comandos para comparar, no se le escribe.
- **`npm run db:push` no existe** y no debe recrearse: `talacea` la administra
  Alembic hasta la fase 6. Para la base de prueba está `db:push:test`.
- El contenedor de Postgres pertenece al proyecto Docker de `api/`; los
  comandos `docker compose` usan la ruta absoluta a su `docker-compose.yml`.
- Los comandos se corren desde la raíz del worktree.

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `TABLA_MAESTRA_TIPO.sql` | El archivo de origen, movido al repositorio |
| `src/lib/dominio/slug.ts` | Identidad estable de una fuente, derivada del nombre |
| `src/lib/ingesta/tipos.ts` | `FilaMaestra`, `Normalizado`, `FilaInvalida` y sus partes |
| `src/lib/ingesta/cargar.ts` | Archivo `.sql` → zona de staging |
| `src/lib/ingesta/normalizar.ts` | Fila de staging → entidades del dominio (puro) |
| `src/lib/ingesta/repos.ts` | Upsert idempotente de paciente, episodio e hito |
| `src/lib/ingesta/catalogo.ts` | Catálogo de fuentes y su registro sin duplicar |
| `src/lib/ingesta/ejecutar.ts` | Orquesta staging → normalización → persistencia |
| `scripts/cargar-maestra.ts` | Comando de línea |
| `scripts/instantanea-ingesta.sh` | Vuelca el estado de una ingesta, en forma comparable |

---

### Tarea 1: Baseline de migraciones y traer el archivo de origen

Cierra el punto abierto que dejó la fase 1 —las migraciones no estaban
aplicadas a ninguna base real— y pone en el repositorio el archivo que la
ingesta consume.

**Archivos:**
- Crear: `TABLA_MAESTRA_TIPO.sql` (copia), `scripts/rehacer-base-de-prueba.sh`
- Modificar: `package.json`, `README.md`

**Interfaces:**
- Produce: `npm run db:rehacer:test`, que deja `talacea_test` construida por
  migraciones y no por `push`.

- [ ] **Paso 1: Traer el archivo de origen al repositorio**

```bash
cp /Users/muruna/Documents/talacea/TABLA_MAESTRA_TIPO.sql ./TABLA_MAESTRA_TIPO.sql
wc -l TABLA_MAESTRA_TIPO.sql
grep -c "^INSERT INTO" TABLA_MAESTRA_TIPO.sql
grep -o "ANON-[0-9]\{7\}" TABLA_MAESTRA_TIPO.sql | sort -u | wc -l
```

Esperado: **3** sentencias `INSERT` y **500** identificadores distintos. El
archivo agrupa las filas en sentencias multi-fila, así que el número de
sentencias no es el número de filas: lo que importa es el segundo conteo. Si los
identificadores distintos no son 500, detenerse y reportar — todas las
verificaciones posteriores dependen de ese número.

- [ ] **Paso 2: Escribir el script que rehace la base de prueba**

Crear `scripts/rehacer-base-de-prueba.sh`:

```bash
#!/usr/bin/env bash
# Rehace talacea_test aplicando las migraciones de drizzle/, no `push`.
#
# La fase 1 construyo esa base con `drizzle-kit push`, que no registra
# migraciones: quedaba sin forma de aplicar una migracion nueva. Este script la
# deja administrada por migraciones, que es lo que la fase 2 necesita al generar
# la suya. La base `talacea` sigue bajo Alembic hasta la fase 6.
set -euo pipefail

COMPOSE="docker compose -f /Users/muruna/Documents/talacea/api/docker-compose.yml"
URL="postgres://talacea:talacea@localhost:5433/talacea_test"

$COMPOSE exec -T db psql -U talacea -c "DROP DATABASE IF EXISTS talacea_test;"
$COMPOSE exec -T db psql -U talacea -c "CREATE DATABASE talacea_test;"

DATABASE_URL="$URL" npx drizzle-kit migrate

echo "talacea_test rehecha desde drizzle/."
```

```bash
chmod +x scripts/rehacer-base-de-prueba.sh
```

- [ ] **Paso 3: Agregar el script a `package.json`**

Dentro de `"scripts"`:

```json
"db:rehacer:test": "./scripts/rehacer-base-de-prueba.sh"
```

- [ ] **Paso 4: Rehacer la base y confirmar que quedó bajo migraciones**

```bash
npm run db:rehacer:test
docker compose -f /Users/muruna/Documents/talacea/api/docker-compose.yml \
  exec -T db psql -U talacea -d talacea_test -At \
  -c "select count(*) from drizzle.__drizzle_migrations;"
```

Esperado: `1`. Antes de este paso la consulta fallaba porque el esquema
`drizzle` no existía.

- [ ] **Paso 5: Confirmar que la suite de la fase 1 sigue verde**

```bash
npm test
```

Esperado: 178/178. Las pruebas de esquema consultan el catálogo, así que
verifican que la base reconstruida por migraciones es la misma que construía
`push`.

- [ ] **Paso 6: Documentar el cambio en el README**

En la sección de puesta en marcha, reemplazar el paso que aplica el esquema con
`db:push:test` por `npm run db:rehacer:test`, explicando en una línea que la
base de prueba se construye desde las migraciones versionadas.

- [ ] **Paso 7: Commit**

```bash
git add TABLA_MAESTRA_TIPO.sql scripts/rehacer-base-de-prueba.sh package.json README.md
git commit -m "chore: administrar la base de prueba por migraciones y traer el archivo de origen"
```

---

### Tarea 2: Identidad estable de una fuente

**Archivos:**
- Crear: `src/lib/dominio/slug.ts`, `src/lib/dominio/slug.test.ts`

**Interfaces:**
- Produce: `slugDesdeNombre(nombre: string): string`

- [ ] **Paso 1: Escribir las pruebas que fallan**

Crear `src/lib/dominio/slug.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import { slugDesdeNombre } from "./slug";

describe("slugDesdeNombre", () => {
  it("pasa a mayusculas y separa con guion bajo", () => {
    expect(slugDesdeNombre("Egreso hospitalario")).toBe("EGRESO_HOSPITALARIO");
  });

  it("quita los acentos, para que dos escrituras del mismo nombre coincidan", () => {
    expect(slugDesdeNombre("Atención ambulatoria")).toBe("ATENCION_AMBULATORIA");
    expect(slugDesdeNombre("Traumatología")).toBe(slugDesdeNombre("Traumatologia"));
  });

  it("colapsa cualquier corrida de separadores en un solo guion bajo", () => {
    expect(slugDesdeNombre("SIGTE / RNLE")).toBe("SIGTE_RNLE");
    expect(slugDesdeNombre("a  --  b")).toBe("A_B");
  });

  it("no deja guion bajo al principio ni al final", () => {
    expect(slugDesdeNombre("  hospital  ")).toBe("HOSPITAL");
    expect(slugDesdeNombre("-x-")).toBe("X");
  });

  it("devuelve cadena vacia si el nombre no tiene nada util", () => {
    // Quien llama decide si eso es un error: el dominio no sabe de que fuente
    // venia el nombre.
    expect(slugDesdeNombre("---")).toBe("");
    expect(slugDesdeNombre("")).toBe("");
  });

  it("es idempotente: el slug de un slug es el mismo slug", () => {
    const slug = slugDesdeNombre("Unidad de emergencia hospitalaria");
    expect(slugDesdeNombre(slug)).toBe(slug);
  });
});
```

- [ ] **Paso 2: Correr y verificar que falla**

```bash
npx vitest run src/lib/dominio/slug.test.ts
```

Esperado: FALLA — no existe `./slug`.

- [ ] **Paso 3: Escribir la implementación**

Crear `src/lib/dominio/slug.ts`:

```typescript
/**
 * Identidad estable de una fuente, derivada de su nombre.
 *
 * El slug lo genera quien crea la fuente. Dos generadores del mismo
 * identificador divergirian en el primer nombre con acento, y a partir de ahi
 * los hitos apuntarian a una fuente que no existe: por eso hay uno solo.
 */

const NO_ALFANUMERICO = /[^A-Z0-9]+/g;

/**
 * Mayusculas, sin acentos y con guion bajo en lugar de cada separador.
 *
 * Devuelve cadena vacia si el nombre no tiene ningun caracter util: quien llama
 * decide si eso es un error, porque el dominio no sabe de que fuente venia.
 */
export function slugDesdeNombre(nombre: string): string {
  const sinAcentos = nombre.normalize("NFD").replace(/\p{Mn}/gu, "");
  return sinAcentos.toUpperCase().replace(NO_ALFANUMERICO, "_").replace(/^_+|_+$/g, "");
}
```

- [ ] **Paso 4: Correr y verificar que pasa**

```bash
npx vitest run src/lib/dominio/slug.test.ts
```

Esperado: PASA, 6/6.

- [ ] **Paso 5: Contrastar contra la implementación Python**

Los dos generadores deben coincidir en todo nombre del catálogo. Comparar:

```bash
(cd /Users/muruna/Documents/talacea/api && uv run python -c "
from app.dominio.slug import slug_desde_nombre
for n in ['Tabla maestra','SIGTE / RNLE','Ambulatorio','Egreso hospitalario','UEH','Atención ambulatoria','---']:
    print(repr(n), '->', repr(slug_desde_nombre(n)))
")
```

Esperado: cada salida coincide con lo que produce `slugDesdeNombre` para el
mismo nombre. Si alguna difiere, **detenerse y reportar**: el catálogo de
fuentes de la tarea 6 depende de que coincidan exactamente.

- [ ] **Paso 6: Commit**

```bash
git add src/lib/dominio/slug.ts src/lib/dominio/slug.test.ts
git commit -m "feat: derivar la identidad estable de una fuente desde su nombre"
```

---

### Tarea 3: Tipos de la ingesta

Los tipos van en su propio archivo porque los comparten el cargador, el
normalizador y los repositorios, que nacen en tareas distintas.

**Archivos:**
- Crear: `src/lib/ingesta/tipos.ts`

**Interfaces:**
- Produce: `FilaMaestra`, `PacienteNormalizado`, `EpisodioNormalizado`,
  `HitoNormalizado`, `Normalizado`, `FilaInvalida`, `esFilaInvalida`.

- [ ] **Paso 1: Escribir los tipos**

Crear `src/lib/ingesta/tipos.ts`:

```typescript
/**
 * Formas que viajan entre las piezas de la ingesta.
 *
 * Las fechas son cadenas `YYYY-MM-DD`, que es lo que devuelven las columnas
 * `date` de Drizzle. Comparar esas cadenas lexicograficamente da el mismo orden
 * que comparar fechas, y evita la clase entera de errores de zona horaria que
 * aparece al convertirlas.
 */

/** Una fila de staging, con los tipos ya convertidos por el driver. */
export interface FilaMaestra {
  /** NOT NULL en staging: el cargador es su unico escritor y siempre la puebla. */
  claveNatural: string;
  rutPaciente: string | null;
  nombrePaciente: string | null;
  telefonoContacto: string | null;
  codigoDiagnostico: string | null;
  diagnostico: string | null;
  sospechaDiag: string | null;
  motivoResumen: string | null;
  prioridad: string | null;
  ges: string | null;
  especialidadDestino: string | null;
  estadoRevision: string | null;
  fechaIngresoLista: string | null;
  fechaUltimaActualizacion: string | null;
  diasEnEspera: number | null;
  alertaVencimiento: string | null;
  establecimientoOrigen: string | null;
  comunaPaciente: string | null;
  region: string | null;
  sexo: number | null;
  edadRango: string | null;
  prevision: number | null;
  origenDato: string | null;
  usuarioCreacion: string | null;
  fechaCreacionRegistro: string | null;
  usuarioUltimaModificacion: string | null;
}

export interface PacienteNormalizado {
  rut: string;
  nombre: string;
  edadRango: string;
  prevision: string | null;
  telefono: string | null;
  comuna: string | null;
  region: string | null;
  sexo: string | null;
}

export interface EpisodioNormalizado {
  claveMaestra: string;
  especialidad: string;
  establecimiento: string;
  fechaIngreso: string;
  fechaUltimoMovimiento: string;
  esGes: boolean;
  plazoGesDias: number | null;
  estadoRuta: string;
  codigoDiagnostico: string | null;
  diagnostico: string | null;
  sospechaDiag: string | null;
  motivoResumen: string | null;
  prioridad: string | null;
  estadoRevision: string | null;
  origenDato: string | null;
  usuarioCreacion: string | null;
  fechaCreacionRegistro: string | null;
  usuarioUltimaModificacion: string | null;
}

export interface HitoNormalizado {
  tipo: string;
  fecha: string;
  /** Slug de la fuente que respalda el hito. La ingesta lo traduce a id. */
  fuente: string;
  observacion: string | null;
}

export interface Normalizado {
  paciente: PacienteNormalizado;
  episodio: EpisodioNormalizado;
  hitos: HitoNormalizado[];
}

/** Una fila que no se puede normalizar. Genera incidencia, no excepcion. */
export interface FilaInvalida {
  claveNatural: string;
  motivo: string;
}

export function esFilaInvalida(
  resultado: Normalizado | FilaInvalida,
): resultado is FilaInvalida {
  return "motivo" in resultado;
}
```

- [ ] **Paso 2: Verificar que compila**

```bash
npx tsc --noEmit
```

Esperado: sin errores.

- [ ] **Paso 3: Commit**

```bash
git add src/lib/ingesta/tipos.ts
git commit -m "feat: declarar las formas que viajan entre las piezas de la ingesta"
```

---

### Tarea 4: Normalizador

Es una función pura sobre objetos planos: no toca la base, así que sus pruebas
no necesitan Postgres. Es la pieza con más reglas de negocio de la fase.

**Archivos:**
- Crear: `src/lib/ingesta/normalizar.ts`, `src/lib/ingesta/normalizar.test.ts`

**Interfaces:**
- Consume: los tipos de la tarea 3.
- Produce: `normalizar(fila: FilaMaestra): Normalizado | FilaInvalida` y
  `recortarEspecialidad(destino: string | null, establecimiento: string | null): string`.

- [ ] **Paso 1: Escribir las pruebas que fallan**

Crear `src/lib/ingesta/normalizar.test.ts`:

```typescript
import { describe, expect, it } from "vitest";
import { normalizar, recortarEspecialidad } from "./normalizar";
import { esFilaInvalida, type FilaMaestra } from "./tipos";

/** Fila valida minima. Cada prueba cambia solo lo que le interesa. */
function fila(cambios: Partial<FilaMaestra> = {}): FilaMaestra {
  return {
    claveNatural: "ANON-0000001|2025-01-15|Traumatología",
    rutPaciente: "ANON-0000001",
    nombrePaciente: "Paciente Uno",
    telefonoContacto: "+56900000000",
    codigoDiagnostico: "M17",
    diagnostico: "Gonartrosis",
    sospechaDiag: null,
    motivoResumen: null,
    prioridad: "2",
    ges: "N",
    especialidadDestino: "Traumatología Hospital Base",
    estadoRevision: "PENDIENTE",
    fechaIngresoLista: "2025-01-15",
    fechaUltimaActualizacion: "2025-03-20",
    diasEnEspera: 64,
    alertaVencimiento: null,
    establecimientoOrigen: "Hospital Base",
    comunaPaciente: "Temuco",
    region: "Araucanía",
    sexo: 2,
    edadRango: "70-79",
    prevision: 1,
    origenDato: "SIGTE",
    usuarioCreacion: "some",
    fechaCreacionRegistro: "2025-01-15",
    usuarioUltimaModificacion: "some",
    ...cambios,
  };
}

describe("recortarEspecialidad", () => {
  it("quita del final el nombre del establecimiento", () => {
    expect(recortarEspecialidad("Traumatología Hospital Base", "Hospital Base")).toBe(
      "Traumatología",
    );
  });

  it("deja el texto integro cuando el sufijo no calza", () => {
    // Pasa en 6 de las 500 filas. Se guardan enteras antes que recortar mal.
    expect(recortarEspecialidad("Traumatología Minsal", "Hospital Base")).toBe(
      "Traumatología Minsal",
    );
  });

  it("no unifica variantes ortograficas", () => {
    // Desde el dato no se puede saber si son la misma prestacion o servicios
    // distintos; unificarlas exige un catalogo y es un problema aparte.
    expect(recortarEspecialidad("Traumatologia general", null)).not.toBe(
      recortarEspecialidad("Traumatología General", null),
    );
  });

  it("tolera nulos en cualquiera de los dos", () => {
    expect(recortarEspecialidad(null, null)).toBe("");
    expect(recortarEspecialidad("  Cardiología  ", null)).toBe("Cardiología");
  });
});

describe("normalizar, filas que no se pueden resolver", () => {
  it("rechaza la fila sin rut", () => {
    const resultado = normalizar(fila({ rutPaciente: null }));
    expect(esFilaInvalida(resultado)).toBe(true);
    expect((resultado as { motivo: string }).motivo).toMatch(/rut/i);
  });

  it("rechaza la fila sin fecha de ingreso", () => {
    const resultado = normalizar(fila({ fechaIngresoLista: null }));
    expect(esFilaInvalida(resultado)).toBe(true);
    expect((resultado as { motivo: string }).motivo).toMatch(/ingreso/i);
  });

  it("rechaza la actualizacion anterior al ingreso", () => {
    const resultado = normalizar(
      fila({ fechaIngresoLista: "2025-03-20", fechaUltimaActualizacion: "2025-01-15" }),
    );
    expect(esFilaInvalida(resultado)).toBe(true);
  });

  it("conserva la clave natural en la fila invalida, para poder rastrearla", () => {
    const resultado = normalizar(fila({ rutPaciente: "   " }));
    expect((resultado as { claveNatural: string }).claveNatural).toBe(
      "ANON-0000001|2025-01-15|Traumatología",
    );
  });
});

describe("normalizar, fila valida", () => {
  it("arma el paciente con los codigos sin traducir", () => {
    const resultado = normalizar(fila());
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");

    // El archivo no trae diccionario: una etiqueta inventada en una ficha
    // clinica es peor que un numero.
    expect(resultado.paciente).toEqual({
      rut: "ANON-0000001",
      nombre: "Paciente Uno",
      edadRango: "70-79",
      prevision: "1",
      telefono: "+56900000000",
      comuna: "Temuco",
      region: "Araucanía",
      sexo: "2",
    });
  });

  it("usa el rut como nombre cuando la fila no trae nombre", () => {
    const resultado = normalizar(fila({ nombrePaciente: null }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.paciente.nombre).toBe("ANON-0000001");
  });

  it("toma el ingreso como ultimo movimiento cuando no hay actualizacion", () => {
    const resultado = normalizar(fila({ fechaUltimaActualizacion: null }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.episodio.fechaUltimoMovimiento).toBe("2025-01-15");
  });

  it("marca GES solo con la S", () => {
    const conGes = normalizar(fila({ ges: "S" }));
    const sinGes = normalizar(fila({ ges: "N" }));
    if (esFilaInvalida(conGes) || esFilaInvalida(sinGes)) throw new Error("filas validas");
    expect(conGes.episodio.esGes).toBe(true);
    expect(sinGes.episodio.esGes).toBe(false);
    // La maestra no reporta el plazo: no se inventa uno.
    expect(conGes.episodio.plazoGesDias).toBeNull();
  });

  it("usa la clave del staging como clave maestra, no la especialidad recortada", () => {
    const resultado = normalizar(fila());
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    // Si dependiera de un campo derivado, cambiar el recorte del sufijo haria
    // que el upsert dejara de reconocer los episodios y los duplicara.
    expect(resultado.episodio.claveMaestra).toBe("ANON-0000001|2025-01-15|Traumatología");
  });

  it("deriva un solo hito de derivacion cuando la fila no fue revisada", () => {
    const resultado = normalizar(fila({ estadoRevision: "PENDIENTE" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.hitos).toEqual([
      {
        tipo: "derivacion",
        fecha: "2025-01-15",
        fuente: "SIGTE",
        observacion: "Fecha tomada de fecha_ingreso_lista",
      },
    ]);
    expect(resultado.episodio.estadoRuta).toBe("derivacion");
  });

  it("agrega el hito de priorizacion cuando la fila si fue revisada", () => {
    const resultado = normalizar(fila({ estadoRevision: "REVISADA" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.hitos).toHaveLength(2);
    expect(resultado.hitos[1]).toEqual({
      tipo: "priorizacion",
      fecha: "2025-03-20",
      fuente: "SIGTE",
      observacion: "estado_revision: REVISADA",
    });
    // El estado de la ruta es el ultimo hito conocido.
    expect(resultado.episodio.estadoRuta).toBe("priorizacion");
  });

  it("no inventa hitos de agendamiento, atencion ni egreso", () => {
    // La maestra no los reporta, y el vacio de trazabilidad es el hallazgo, no
    // un defecto a rellenar con una fecha inventada.
    const resultado = normalizar(fila({ estadoRevision: "REVISADA" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    const tipos = resultado.hitos.map((h) => h.tipo);
    expect(tipos).not.toContain("agendamiento");
    expect(tipos).not.toContain("atencion");
    expect(tipos).not.toContain("egreso");
  });

  it("atribuye los hitos a SIN_ORIGEN cuando la fila no trae origen", () => {
    const resultado = normalizar(fila({ origenDato: null }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.hitos[0].fuente).toBe("SIN_ORIGEN");
  });
});

describe("normalizar, la cadena vacia cuenta como ausente", () => {
  // El original usa el `or` de Python, que trata "" como ausente. Portarlo con
  // `??` en vez de `||` produce divergencias silenciosas: son estas tres.

  it("trata el origen vacio igual que el nulo", () => {
    const resultado = normalizar(fila({ origenDato: "" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.hitos[0].fuente).toBe("SIN_ORIGEN");
  });

  it("no fabrica un hito de priorizacion con el estado de revision vacio", () => {
    // Con `??`, "" seria distinto de PENDIENTE, la fila contaria como revisada
    // y se generaria un hito de trazabilidad clinica sin contenido que el
    // original no genera.
    const resultado = normalizar(fila({ estadoRevision: "" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.hitos).toHaveLength(1);
    expect(resultado.episodio.estadoRuta).toBe("derivacion");
  });

  it("toma el ingreso como ultimo movimiento con la actualizacion vacia", () => {
    // Con `??`, "" pasaria a la comparacion y la fila se rechazaria entera,
    // porque "" es lexicograficamente menor que cualquier fecha.
    const resultado = normalizar(fila({ fechaUltimaActualizacion: "" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.episodio.fechaUltimoMovimiento).toBe("2025-01-15");
  });
});
```

- [ ] **Paso 2: Correr y verificar que falla**

```bash
npx vitest run src/lib/ingesta/normalizar.test.ts
```

Esperado: FALLA — no existe `./normalizar`.

- [ ] **Paso 3: Escribir la implementación**

Crear `src/lib/ingesta/normalizar.ts`:

```typescript
/**
 * Normalizacion de una fila de la tabla maestra al modelo del dominio.
 *
 * Funcion pura sobre objetos planos: recibe datos, devuelve entidades, no toca
 * la base. El upsert vive en los repositorios, aparte.
 */
import type {
  EpisodioNormalizado,
  FilaInvalida,
  FilaMaestra,
  HitoNormalizado,
  Normalizado,
  PacienteNormalizado,
} from "./tipos";

/** Valor de `estado_revision` que significa que nadie la ha revisado todavia. */
const SIN_REVISAR = "PENDIENTE";

/**
 * Quita del final de la especialidad el nombre del establecimiento.
 *
 * `especialidad_destino` trae el establecimiento pegado al final. El sufijo se
 * recorta solo cuando coincide con `establecimiento_origen`: funciona en 494 de
 * las 500 filas y las otras 6 se guardan integras.
 *
 * Las variantes ortograficas no se unifican. Desde el dato no se puede saber si
 * 'Traumatología General' y 'Traumatologia general Minsal' son la misma
 * prestacion o servicios distintos; unificarlas exige un catalogo y es un
 * problema aparte.
 */
export function recortarEspecialidad(
  destino: string | null,
  establecimiento: string | null,
): string {
  let texto = (destino ?? "").trim();
  const sufijo = (establecimiento ?? "").trim();

  if (sufijo && texto.endsWith(sufijo)) {
    texto = texto.slice(0, -sufijo.length);
  }

  return texto.trim();
}

/** Codigo tal cual, sin traducir. El archivo no trae diccionario. */
function texto(valor: string | number | null): string | null {
  return valor === null ? null : String(valor);
}

/**
 * Convierte una fila de staging en entidades del dominio.
 *
 * Devuelve `FilaInvalida` en vez de lanzar: una carga que se cae entera por una
 * fila mala esconde las otras 499.
 */
export function normalizar(fila: FilaMaestra): Normalizado | FilaInvalida {
  const rut = (fila.rutPaciente ?? "").trim();
  if (!rut) {
    return { claveNatural: fila.claveNatural, motivo: "La fila no trae rut de paciente." };
  }

  if (fila.fechaIngresoLista === null) {
    return {
      claveNatural: fila.claveNatural,
      motivo: "La fila no trae fecha de ingreso a la lista.",
    };
  }

  // `claveNatural` no se valida: la columna es NOT NULL y el cargador es su
  // unico escritor, asi que una fila de staging siempre la trae.

  // Sin fecha de actualizacion, el ultimo movimiento conocido es el ingreso.
  //
  // `||` y no `??`: el original usa el `or` de Python, que trata la cadena
  // vacia como ausente. `??` solo reacciona a null, asi que una columna de
  // texto mal poblada con "" haria rechazar la fila entera, porque "" es
  // lexicograficamente menor que cualquier fecha.
  const ultimoMovimiento = fila.fechaUltimaActualizacion || fila.fechaIngresoLista;
  if (ultimoMovimiento < fila.fechaIngresoLista) {
    return {
      claveNatural: fila.claveNatural,
      motivo: "La fecha de ultima actualizacion es anterior a la de ingreso a la lista.",
    };
  }

  // `||` y no `??` en ambos, por la misma razon: replican el `or` de Python.
  // Con `??`, un `estado_revision` vacio contaria como revisada y fabricaria un
  // hito de priorizacion sin contenido que el original no genera; y un
  // `origen_dato` vacio dejaria el hito con fuente "" en vez de SIN_ORIGEN.
  const revisada = (fila.estadoRevision || SIN_REVISAR).trim().toUpperCase() !== SIN_REVISAR;
  const fuente = fila.origenDato || "SIN_ORIGEN";

  const hitos: HitoNormalizado[] = [
    {
      tipo: "derivacion",
      fecha: fila.fechaIngresoLista,
      fuente,
      observacion: "Fecha tomada de fecha_ingreso_lista",
    },
  ];
  if (revisada) {
    hitos.push({
      tipo: "priorizacion",
      fecha: ultimoMovimiento,
      fuente,
      observacion: `estado_revision: ${fila.estadoRevision}`,
    });
  }

  // Agendamiento, atencion y egreso quedan ausentes: la maestra no los reporta
  // y el vacio de trazabilidad es el hallazgo, no un defecto a rellenar con una
  // fecha inventada.

  const paciente: PacienteNormalizado = {
    rut,
    nombre: (fila.nombrePaciente ?? "").trim() || rut,
    edadRango: (fila.edadRango ?? "").trim(),
    prevision: texto(fila.prevision),
    telefono: fila.telefonoContacto,
    comuna: fila.comunaPaciente,
    region: fila.region,
    sexo: texto(fila.sexo),
  };

  const episodio: EpisodioNormalizado = {
    claveMaestra: fila.claveNatural,
    especialidad: recortarEspecialidad(fila.especialidadDestino, fila.establecimientoOrigen),
    establecimiento: (fila.establecimientoOrigen ?? "").trim(),
    fechaIngreso: fila.fechaIngresoLista,
    fechaUltimoMovimiento: ultimoMovimiento,
    esGes: (fila.ges ?? "").trim().toUpperCase() === "S",
    // La maestra no reporta plazo GES: no se inventa uno.
    plazoGesDias: null,
    estadoRuta: hitos[hitos.length - 1].tipo,
    codigoDiagnostico: fila.codigoDiagnostico,
    diagnostico: fila.diagnostico,
    sospechaDiag: fila.sospechaDiag,
    motivoResumen: fila.motivoResumen,
    prioridad: fila.prioridad,
    estadoRevision: fila.estadoRevision,
    origenDato: fila.origenDato,
    usuarioCreacion: fila.usuarioCreacion,
    fechaCreacionRegistro: fila.fechaCreacionRegistro,
    usuarioUltimaModificacion: fila.usuarioUltimaModificacion,
  };

  return { paciente, episodio, hitos };
}
```

- [ ] **Paso 4: Correr y verificar que pasa**

```bash
npx vitest run src/lib/ingesta/normalizar.test.ts
```

Esperado: PASA, 17/17.

- [ ] **Paso 5: Commit**

```bash
git add src/lib/ingesta/normalizar.ts src/lib/ingesta/normalizar.test.ts
git commit -m "feat: normalizar una fila de la maestra al modelo del dominio"
```

---

### Tarea 5: Cargador del archivo a la zona de staging

> **La forma real del archivo, verificada en la tarea 1.** No son 500 sentencias
> de una fila: son **3 sentencias `INSERT` multi-fila** más su `DROP` y su
> `CREATE`. Eso no cambia el cargador —parte por `;` y filtra las que empiezan
> con `INSERT INTO`, sean de una fila o de doscientas— pero sí importa para leer
> las pruebas: `sentenciasInsert` devuelve pocas sentencias y `cargarMaestra`
> devuelve 500 filas.
>
> Partir por `;` es ingenuo y se rompería con un punto y coma dentro de un valor
> entrecomillado. Se verificó que este archivo no tiene ninguno, y el cargador
> Python hace exactamente lo mismo. Si alguna vez el archivo cambia de origen,
> esto es lo primero que hay que revisar.

**Archivos:**
- Crear: `src/lib/ingesta/cargar.ts`, `src/lib/ingesta/cargar.test.ts`

**Interfaces:**
- Consume: `db` de `src/lib/db/cliente.ts`, `tablaMaestraTipo` del esquema.
- Produce: `sentenciasInsert(sql: string): string[]` y
  `cargarMaestra(ruta: string): Promise<number>`.

- [ ] **Paso 1: Escribir las pruebas que fallan**

Crear `src/lib/ingesta/cargar.test.ts`:

```typescript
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
```

- [ ] **Paso 2: Correr y verificar que falla**

```bash
npx vitest run src/lib/ingesta/cargar.test.ts
```

Esperado: FALLA — no existe `./cargar`.

- [ ] **Paso 3: Escribir la implementación**

Crear `src/lib/ingesta/cargar.ts`:

```typescript
/**
 * Carga del archivo de la tabla maestra a la zona de staging.
 *
 * Del `.sql` se ejecutan solo las sentencias INSERT: su DROP y su CREATE se
 * ignoran, para que el esquema tenga un solo dueno, que es la migracion.
 */
import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db/cliente";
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
 */
export async function cargarMaestra(ruta: string): Promise<number> {
  const contenido = await readFile(ruta, "utf8");

  return db.transaction(async (tx) => {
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
  });
}
```

- [ ] **Paso 4: Correr y verificar que pasa**

```bash
npx vitest run src/lib/ingesta/cargar.test.ts
```

Esperado: PASA, 5/5.

Si el `replace` de la sentencia falla porque el archivo escribe el nombre de la
tabla con comillas o con esquema (`public.tabla_maestra_tipo`), **detenerse y
reportar**: significa que el archivo no tiene la forma que el cargador Python
asume, y conviene entender por qué antes de ajustar.

- [ ] **Paso 5: Commit**

```bash
git add src/lib/ingesta/cargar.ts src/lib/ingesta/cargar.test.ts
git commit -m "feat: cargar el archivo de la maestra a la zona de staging"
```

---

### Tarea 6: Upsert idempotente

**Archivos:**
- Crear: `src/lib/ingesta/repos.ts`, `src/lib/ingesta/repos.test.ts`

**Interfaces:**
- Consume: los tipos de la tarea 3.
- Produce: `upsertPaciente`, `upsertEpisodio`, `upsertHito`. Cada uno recibe la
  transacción o `db` como primer argumento, para poder componerlos dentro de la
  transacción única de la ingesta.

- [ ] **Paso 1: Escribir las pruebas que fallan**

Crear `src/lib/ingesta/repos.test.ts`:

```typescript
// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cerrarDb, db } from "@/lib/db/cliente";
import { episodio, fuente, hito, paciente } from "@/lib/db/esquema";
import { upsertEpisodio, upsertHito, upsertPaciente } from "./repos";
import type { EpisodioNormalizado, PacienteNormalizado } from "./tipos";

afterAll(cerrarDb);

function datosPaciente(cambios: Partial<PacienteNormalizado> = {}): PacienteNormalizado {
  return {
    rut: "ANON-0000001",
    nombre: "Paciente Uno",
    edadRango: "70-79",
    prevision: "1",
    telefono: null,
    comuna: null,
    region: null,
    sexo: "2",
    ...cambios,
  };
}

function datosEpisodio(cambios: Partial<EpisodioNormalizado> = {}): EpisodioNormalizado {
  return {
    claveMaestra: "ANON-0000001|2025-01-15|Traumatología",
    especialidad: "Traumatología",
    establecimiento: "Hospital Base",
    fechaIngreso: "2025-01-15",
    fechaUltimoMovimiento: "2025-03-20",
    esGes: false,
    plazoGesDias: null,
    estadoRuta: "derivacion",
    codigoDiagnostico: null,
    diagnostico: null,
    sospechaDiag: null,
    motivoResumen: null,
    prioridad: null,
    estadoRevision: null,
    origenDato: "SIGTE",
    usuarioCreacion: null,
    fechaCreacionRegistro: null,
    usuarioUltimaModificacion: null,
    ...cambios,
  };
}

beforeEach(async () => {
  // El orden importa: las claves foraneas obligan a borrar de la hoja al tronco.
  await db.delete(hito);
  await db.delete(episodio);
  await db.delete(paciente);
  await db.delete(fuente);
});

describe("upsertPaciente", () => {
  it("crea el paciente cuando el rut no existe", async () => {
    const creado = await upsertPaciente(db, datosPaciente());
    expect(creado.rut).toBe("ANON-0000001");
    expect(await db.select().from(paciente)).toHaveLength(1);
  });

  it("actualiza en vez de duplicar cuando el rut ya existe", async () => {
    const primero = await upsertPaciente(db, datosPaciente());
    const segundo = await upsertPaciente(db, datosPaciente({ nombre: "Nombre Corregido" }));

    expect(segundo.id).toBe(primero.id);
    const filas = await db.select().from(paciente);
    expect(filas).toHaveLength(1);
    expect(filas[0].nombre).toBe("Nombre Corregido");
  });
});

describe("upsertEpisodio", () => {
  it("identifica el episodio por su clave maestra", async () => {
    const p = await upsertPaciente(db, datosPaciente());
    const primero = await upsertEpisodio(db, datosEpisodio(), p.id);
    const segundo = await upsertEpisodio(
      db,
      datosEpisodio({ especialidad: "Traumatología General" }),
      p.id,
    );

    expect(segundo.id).toBe(primero.id);
    const filas = await db.select().from(episodio);
    expect(filas).toHaveLength(1);
    expect(filas[0].especialidad).toBe("Traumatología General");
  });
});

describe("upsertHito", () => {
  it("identifica el hito por episodio, tipo y fuente", async () => {
    const p = await upsertPaciente(db, datosPaciente());
    const e = await upsertEpisodio(db, datosEpisodio(), p.id);
    const idFuente = crypto.randomUUID();
    await db.insert(fuente).values({
      id: idFuente, nombre: "SIGTE", slug: "SIGTE", etiqueta: "SIGTE",
      detalle: "", salud: "ambar", registrosLeidos: 0, ultimaLectura: null,
    });

    const primero = await upsertHito(
      db, { tipo: "derivacion", fecha: "2025-01-15", fuente: "SIGTE", observacion: null },
      e.id, idFuente,
    );
    const segundo = await upsertHito(
      db, { tipo: "derivacion", fecha: "2025-02-01", fuente: "SIGTE", observacion: "corregido" },
      e.id, idFuente,
    );

    expect(segundo.id).toBe(primero.id);
    const filas = await db.select().from(hito);
    expect(filas).toHaveLength(1);
    expect(filas[0].fecha).toBe("2025-02-01");
  });

  it("dos fuentes que reportan el mismo tipo son dos hitos, no uno", async () => {
    // Esa es la forma que permite derivar la inconsistencia comparando fechas.
    const p = await upsertPaciente(db, datosPaciente());
    const e = await upsertEpisodio(db, datosEpisodio(), p.id);

    const ids: string[] = [];
    for (const slug of ["SIGTE", "UEH"]) {
      const id = crypto.randomUUID();
      ids.push(id);
      await db.insert(fuente).values({
        id, nombre: slug, slug, etiqueta: slug, detalle: "",
        salud: "ambar", registrosLeidos: 0, ultimaLectura: null,
      });
      await upsertHito(
        db, { tipo: "derivacion", fecha: "2025-01-15", fuente: slug, observacion: null },
        e.id, id,
      );
    }

    expect(await db.select().from(hito)).toHaveLength(2);
    expect(ids).toHaveLength(2);
  });
});

describe("idempotencia de la ingesta completa", () => {
  it("correr el upsert dos veces deja exactamente el mismo estado", async () => {
    // Es lo que permite re-normalizar cuando el mapeo cambie.
    for (let i = 0; i < 2; i++) {
      const p = await upsertPaciente(db, datosPaciente());
      await upsertEpisodio(db, datosEpisodio(), p.id);
    }
    expect(await db.select().from(paciente)).toHaveLength(1);
    expect(await db.select().from(episodio)).toHaveLength(1);
  });
});

it("el episodio queda ligado al paciente que le corresponde", async () => {
  const p = await upsertPaciente(db, datosPaciente());
  const e = await upsertEpisodio(db, datosEpisodio(), p.id);
  const [fila] = await db.select().from(episodio).where(eq(episodio.id, e.id));
  expect(fila.pacienteId).toBe(p.id);
});
```

- [ ] **Paso 2: Correr y verificar que falla**

```bash
npx vitest run src/lib/ingesta/repos.test.ts
```

Esperado: FALLA — no existe `./repos`.

- [ ] **Paso 3: Escribir la implementación**

Crear `src/lib/ingesta/repos.ts`. El primer parámetro se tipa para aceptar
tanto `db` como una transacción:

```typescript
/**
 * Escritura idempotente de las entidades que produce la normalizacion.
 *
 * Upsert por clave natural: correr la ingesta dos veces no duplica nada, que es
 * lo que permite re-normalizar cuando el mapeo cambie.
 */
import { and, eq } from "drizzle-orm";
import type { db as Db } from "@/lib/db/cliente";
import { episodio, hito, paciente } from "@/lib/db/esquema";
import type { EpisodioNormalizado, HitoNormalizado, PacienteNormalizado } from "./tipos";

/** `db` o una transaccion suya: la ingesta compone estos upsert dentro de una. */
type Conexion = typeof Db | Parameters<Parameters<typeof Db.transaction>[0]>[0];

/** Crea o actualiza un paciente identificado por su rut. */
export async function upsertPaciente(
  conexion: Conexion,
  datos: PacienteNormalizado,
): Promise<typeof paciente.$inferSelect> {
  const campos = {
    nombre: datos.nombre,
    edadRango: datos.edadRango,
    prevision: datos.prevision,
    telefono: datos.telefono,
    comuna: datos.comuna,
    region: datos.region,
    sexo: datos.sexo,
  };

  const [fila] = await conexion
    .insert(paciente)
    .values({ id: crypto.randomUUID(), rut: datos.rut, ...campos })
    .onConflictDoUpdate({ target: paciente.rut, set: campos })
    .returning();
  return fila;
}

/**
 * Crea o actualiza un episodio identificado por su clave maestra.
 *
 * La clave es la del staging y no incluye la especialidad recortada: si
 * dependiera de un campo derivado, cambiar el recorte del sufijo haria que el
 * upsert dejara de reconocer los episodios existentes y los duplicara.
 */
export async function upsertEpisodio(
  conexion: Conexion,
  datos: EpisodioNormalizado,
  pacienteId: string,
): Promise<typeof episodio.$inferSelect> {
  const campos = {
    pacienteId,
    especialidad: datos.especialidad,
    establecimiento: datos.establecimiento,
    fechaIngreso: datos.fechaIngreso,
    fechaUltimoMovimiento: datos.fechaUltimoMovimiento,
    esGes: datos.esGes,
    plazoGesDias: datos.plazoGesDias,
    estadoRuta: datos.estadoRuta,
    codigoDiagnostico: datos.codigoDiagnostico,
    diagnostico: datos.diagnostico,
    sospechaDiag: datos.sospechaDiag,
    motivoResumen: datos.motivoResumen,
    prioridad: datos.prioridad,
    estadoRevision: datos.estadoRevision,
    origenDato: datos.origenDato,
    usuarioCreacion: datos.usuarioCreacion,
    fechaCreacionRegistro: datos.fechaCreacionRegistro,
    usuarioUltimaModificacion: datos.usuarioUltimaModificacion,
  };

  const [fila] = await conexion
    .insert(episodio)
    .values({ id: crypto.randomUUID(), claveMaestra: datos.claveMaestra, ...campos })
    .onConflictDoUpdate({ target: episodio.claveMaestra, set: campos })
    .returning();
  return fila;
}

/**
 * Crea o actualiza un hito identificado por episodio, tipo y fuente.
 *
 * Dos fuentes que reportan el mismo tipo son dos hitos, no uno: esa es la forma
 * que permite derivar la inconsistencia comparando sus fechas.
 *
 * La fuente entra como id y no como slug: `datos.fuente` trae el slug que
 * produjo el normalizador, y la traduccion la hace la ingesta, que es quien
 * tiene el mapa del catalogo.
 */
export async function upsertHito(
  conexion: Conexion,
  datos: HitoNormalizado,
  episodioId: string,
  fuenteId: string,
): Promise<typeof hito.$inferSelect> {
  const campos = { fecha: datos.fecha, observacion: datos.observacion };

  const [fila] = await conexion
    .insert(hito)
    .values({
      id: crypto.randomUUID(),
      episodioId,
      tipo: datos.tipo,
      fuenteId,
      ...campos,
    })
    .onConflictDoUpdate({
      target: [hito.episodioId, hito.tipo, hito.fuenteId],
      set: campos,
    })
    .returning();
  return fila;
}
```

Nota sobre el cambio de forma respecto de Python: el original hace
`SELECT` y luego `INSERT` o `UPDATE`; aquí se usa `ON CONFLICT DO UPDATE`, que
es una sola sentencia y no tiene la carrera del original. Las restricciones
únicas que lo hacen posible —`ix_paciente_rut`, `ix_episodio_clave_maestra` y
`uq_hito_episodio_tipo_fuente`— existen y están verificadas desde la fase 1.

- [ ] **Paso 4: Correr y verificar que pasa**

```bash
npx vitest run src/lib/ingesta/repos.test.ts
```

Esperado: PASA, 7/7.

- [ ] **Paso 5: Commit**

```bash
git add src/lib/ingesta/repos.ts src/lib/ingesta/repos.test.ts
git commit -m "feat: escribir las entidades de la ingesta con upsert idempotente"
```

---

### Tarea 7: Catálogo de fuentes, orquestación y comando

> **Nota posterior a la ejecución.** La revisión encontró dos defectos en lo que
> esta tarea especifica, y ambos se corrigieron. El código en `src/` y
> `scripts/` es la versión buena; lo de abajo queda como registro de lo que se
> instruyó.
>
> 1. **El comando no era atómico y su comentario decía que sí.** El original
>    envuelve carga e ingesta en una sola transacción. `cargarMaestra` pasó a
>    aceptar una conexión opcional, y el comando envuelve ambas.
> 2. **La instantánea comparaba 13 columnas de menos** — tres de `paciente`,
>    diez de `episodio` y una de `fuente`. Como el diff de instantáneas es el
>    criterio de cierre de la fase, un error de mapeo en cualquiera de ellas
>    habría pasado inadvertido. Ahora cubre todas las columnas no
>    identificadoras; solo quedan fuera los UUID y `ultima_lectura`, que es la
>    marca de tiempo de la corrida y nunca coincidiría entre dos ejecuciones.

Cierra la fase: junta las piezas anteriores y las expone como un comando.

**Archivos:**
- Crear: `src/lib/ingesta/catalogo.ts`, `src/lib/ingesta/ejecutar.ts`,
  `src/lib/ingesta/ejecutar.test.ts`, `scripts/cargar-maestra.ts`
- Modificar: `package.json`

**Interfaces:**
- Consume: todo lo anterior.
- Produce: `registrarCatalogoFuentes`, `ingestar`, `npm run cargar-maestra`.

- [ ] **Paso 1: Escribir el catálogo**

Crear `src/lib/ingesta/catalogo.ts`:

```typescript
/**
 * Catalogo de fuentes de la ingesta.
 *
 * Distingue dos papeles. `TABLA_MAESTRA` es el conducto: la que el adaptador
 * lee, la que reporta salud y ultima lectura, y a la que se atribuyen las
 * incidencias de ingesta. Las otras cuatro son el respaldo: los valores de
 * `origen_dato`, a las que se atribuye cada hito, porque un hito lo respalda el
 * sistema que lo reporto y no el archivo por el que viajo.
 */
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

export type TablaFuente = typeof fuente;
```

- [ ] **Paso 2: Escribir las pruebas que fallan**

Crear `src/lib/ingesta/ejecutar.test.ts`:

```typescript
// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cerrarDb, db } from "@/lib/db/cliente";
import { episodio, fuente, hito, incidencia, paciente } from "@/lib/db/esquema";
import { cargarMaestra } from "./cargar";
import { SLUG_CONDUCTO } from "./catalogo";
import { ingestar, registrarCatalogoFuentes } from "./ejecutar";

afterAll(cerrarDb);

beforeEach(async () => {
  await db.delete(hito);
  await db.delete(incidencia);
  await db.delete(episodio);
  await db.delete(paciente);
  await db.delete(fuente);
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

describe("ingestar sobre las 500 filas reales", () => {
  it("normaliza el archivo completo y deja el conducto en verde", async () => {
    await cargarMaestra("TABLA_MAESTRA_TIPO.sql");
    const resumen = await ingestar(db);

    expect(resumen.filas).toBe(500);
    expect(resumen.normalizadas + resumen.invalidas).toBe(500);
    expect(resumen.episodios).toBeGreaterThan(0);
    expect(resumen.hitos).toBeGreaterThan(0);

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
});
```

- [ ] **Paso 3: Correr y verificar que falla**

```bash
npx vitest run src/lib/ingesta/ejecutar.test.ts
```

Esperado: FALLA — no existe `./ejecutar`.

- [ ] **Paso 4: Escribir la orquestación**

Crear `src/lib/ingesta/ejecutar.ts`:

```typescript
/** Ingesta completa: staging -> normalizacion -> modelo del dominio. */
import { eq } from "drizzle-orm";
import type { db as Db } from "@/lib/db/cliente";
import { fuente, incidencia, tablaMaestraTipo } from "@/lib/db/esquema";
import { CATALOGO_FUENTES, SLUG_CONDUCTO } from "./catalogo";
import { normalizar } from "./normalizar";
import { upsertEpisodio, upsertHito, upsertPaciente } from "./repos";
import { esFilaInvalida, type FilaMaestra } from "./tipos";

type Conexion = typeof Db | Parameters<Parameters<typeof Db.transaction>[0]>[0];

export interface ResumenIngesta {
  filas: number;
  normalizadas: number;
  invalidas: number;
  pacientes: number;
  episodios: number;
  hitos: number;
}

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

/**
 * Normaliza lo que hay en staging y lo persiste.
 *
 * Una fila invalida no aborta el proceso: genera una incidencia atribuida al
 * conducto y la ingesta sigue. Una carga que se cae entera por una fila mala
 * esconde las otras 499.
 */
export async function ingestar(conexion: Conexion): Promise<ResumenIngesta> {
  const idDe = await registrarCatalogoFuentes(conexion);

  // Se leen todas las filas de una vez. Son 500; si el archivo creciera en un
  // orden de magnitud, esto pasa a cursor.
  const filasStaging = await conexion
    .select()
    .from(tablaMaestraTipo)
    .orderBy(tablaMaestraTipo.rowId);

  const resumen: ResumenIngesta = {
    filas: 0, normalizadas: 0, invalidas: 0, pacientes: 0, episodios: 0, hitos: 0,
  };

  for (const filaStaging of filasStaging) {
    resumen.filas += 1;
    // Las claves del esquema Drizzle ya coinciden con las de FilaMaestra; lo
    // unico que sobra es rowId, que la normalizacion no usa.
    const { rowId: _rowId, ...fila } = filaStaging;
    const resultado = normalizar(fila as FilaMaestra);

    if (esFilaInvalida(resultado)) {
      resumen.invalidas += 1;
      await conexion.insert(incidencia).values({
        id: crypto.randomUUID(),
        fuenteId: idDe[SLUG_CONDUCTO],
        episodioId: null,
        corridaId: null,
        motivo: `Fila ${resultado.claveNatural}: ${resultado.motivo}`,
        estado: "abierta",
      });
      continue;
    }

    resumen.normalizadas += 1;
    const paciente = await upsertPaciente(conexion, resultado.paciente);
    resumen.pacientes += 1;
    const episodio = await upsertEpisodio(conexion, resultado.episodio, paciente.id);
    resumen.episodios += 1;

    for (const hito of resultado.hitos) {
      const fuenteId = idDe[hito.fuente];
      if (fuenteId === undefined) {
        // `origen_dato` trajo un sistema que no esta en el catalogo: se levanta
        // incidencia en vez de inventar una fuente al vuelo.
        await conexion.insert(incidencia).values({
          id: crypto.randomUUID(),
          fuenteId: idDe[SLUG_CONDUCTO],
          episodioId: null,
          corridaId: null,
          motivo:
            `Fila ${resultado.episodio.claveMaestra}: origen_dato desconocido ` +
            `'${hito.fuente}'; el hito ${hito.tipo} queda sin respaldo.`,
          estado: "abierta",
        });
        continue;
      }
      await upsertHito(conexion, hito, episodio.id, fuenteId);
      resumen.hitos += 1;
    }
  }

  // Ambar antes de la primera lectura; rojo si leyo y no habia nada. Ambar es
  // la misma convencion que se usa para una fuente recien conectada.
  const salud = resumen.filas === 0 ? "rojo" : "verde";
  await conexion
    .update(fuente)
    .set({
      salud,
      registrosLeidos: resumen.filas,
      ultimaLectura: new Date(),
    })
    .where(eq(fuente.slug, SLUG_CONDUCTO));

  return resumen;
}
```

Dos diferencias de forma respecto de Python, deliberadas:

- El catálogo usa `ON CONFLICT DO UPDATE` en vez de leer-y-decidir, igual que
  los repositorios de la tarea 6.
- El original calcula la salud en el adaptador `FuenteTablaMaestra`, que
  distingue tres estados porque implementa un `Protocol` compartido con el
  adaptador de archivos. Aquí la ingesta siempre lee, así que el caso «ámbar
  por no haber leído» no puede ocurrir y no se representa. Si la fase 5 vuelve
  a necesitar ese `Protocol`, el estado ámbar vuelve con él.

- [ ] **Paso 5: Correr y verificar que pasa**

```bash
npx vitest run src/lib/ingesta/ejecutar.test.ts
```

Esperado: PASA, 6/6.

- [ ] **Paso 6: Escribir el comando**

Crear `scripts/cargar-maestra.ts`:

```typescript
/** Comando `cargar-maestra`: carga el archivo y normaliza, en una transaccion. */
import "dotenv/config";
import { cerrarDb, db } from "@/lib/db/cliente";
import { cargarMaestra } from "@/lib/ingesta/cargar";
import { ingestar } from "@/lib/ingesta/ejecutar";

const RUTA_POR_DEFECTO = "TABLA_MAESTRA_TIPO.sql";

async function main(): Promise<void> {
  const ruta = process.argv[2] ?? RUTA_POR_DEFECTO;

  const filas = await cargarMaestra(ruta);
  const resumen = await ingestar(db);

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
```

Agregar a `package.json`:

```json
"cargar-maestra": "tsx scripts/cargar-maestra.ts"
```

`tsx` necesita resolver el alias `@/`. Si falla, verificar que lo toma de
`tsconfig.json`; si no, usar rutas relativas en el script.

- [ ] **Paso 7: Correr el comando contra la base de desarrollo**

```bash
npm run cargar-maestra
```

Esperado: dos líneas de resumen. Anotar los números.

- [ ] **Paso 8: Comparar contra el comando Python**

Es la verificación que da sentido a la fase. El backend Python produce el estado
de referencia; ambos deben coincidir.

```bash
(cd /Users/muruna/Documents/talacea/api && uv run python -m app.ingesta.comando)
```

Comparar el resumen que imprime con el del paso 7: **normalizadas, inválidas,
episodios e hitos deben coincidir exactamente**. Si difieren, detenerse y
reportar la diferencia con los dos resúmenes, sin ajustar nada.

Comparar además el contenido, no solo los conteos. **Mirar dos salidas de `psql`
no sirve**: ambas ingestas escriben en `talacea` y la segunda pisa a la primera.
Hay que capturar una instantánea después de cada corrida y diffearlas.

Crear `scripts/instantanea-ingesta.sh`:

```bash
#!/usr/bin/env bash
# Vuelca el estado que produjo una ingesta, en forma comparable.
#
# Ordenado y sin identificadores: los UUID se generan en cada corrida y
# diferirian siempre. Lo que tiene que coincidir es el contenido normalizado.
set -euo pipefail

PSQL="docker compose -f /Users/muruna/Documents/talacea/api/docker-compose.yml exec -T db psql -U talacea -d talacea -At -F|"

echo "== pacientes"
$PSQL -c "select rut, nombre, edad_rango, prevision, sexo from paciente order by rut;"
echo "== episodios"
$PSQL -c "select clave_maestra, especialidad, establecimiento, fecha_ingreso,
                 fecha_ultimo_movimiento, es_ges, estado_ruta
            from episodio order by clave_maestra;"
echo "== hitos"
$PSQL -c "select e.clave_maestra, h.tipo, h.fecha, f.slug, h.observacion
            from hito h
            join episodio e on e.id = h.episodio_id
            join fuente f on f.id = h.fuente_id
           order by e.clave_maestra, h.tipo, f.slug;"
echo "== incidencias"
$PSQL -c "select f.slug, i.motivo, i.estado
            from incidencia i join fuente f on f.id = i.fuente_id
           order by i.motivo;"
echo "== fuentes"
$PSQL -c "select slug, nombre, etiqueta, salud, registros_leidos from fuente order by slug;"
```

```bash
chmod +x scripts/instantanea-ingesta.sh
```

Después correr, en este orden exacto:

```bash
npm run cargar-maestra
./scripts/instantanea-ingesta.sh > /tmp/ingesta-ts.txt

(cd /Users/muruna/Documents/talacea/api && uv run python -m app.ingesta.comando)
./scripts/instantanea-ingesta.sh > /tmp/ingesta-py.txt

diff -u /tmp/ingesta-py.txt /tmp/ingesta-ts.txt && echo "Las dos ingestas producen el mismo estado."
```

Esperado: sin diferencias. Cada instantánea refleja el estado que dejó **su**
ingesta, porque se toma inmediatamente después de cada una.

Si hay diferencias, **detenerse y reportarlas** con el diff completo. No ajustar
el código TypeScript para que calce sin entender primero cuál de los dos está
bien: puede ser un defecto del port, o un defecto del original que no conviene
replicar.

- [ ] **Paso 9: Correr la suite completa**

```bash
npm test
```

Esperado: las 178 de la fase 1 más las nuevas, todas en verde.

- [ ] **Paso 10: Commit**

```bash
git add src/lib/ingesta/ scripts/cargar-maestra.ts scripts/instantanea-ingesta.sh package.json
git commit -m "feat: agregar el comando de ingesta y verificarlo contra el backend Python"
```

---

## Al terminar la fase

`npm run cargar-maestra` produce en Postgres el mismo estado que el comando
Python, verificado por conteo y por contenido. La fase 3 puede empezar: tiene
datos reales sobre los que construir los repositorios de lectura.

**Punto abierto para la fase 3.** La composición de los badges del sidebar desde
`/metricas`, `/propuestas` e `/incidencias` puede resultar demasiado charlatana.
Si pasa, la alternativa es extender `/metricas`, lo que rompe la decisión de
«contrato idéntico» y hay que decidirlo entonces.

**Riesgo que sigue sin descargarse.** La prueba de concepto de `after()` y el
SDK de agentes (tarea 8 de la fase 1) sigue sin hacerse por falta de
`ANTHROPIC_API_KEY`. Es el supuesto sobre el que se apoya toda la fase 5.
Conviene hacerla en cuanto haya clave, sin esperar.
