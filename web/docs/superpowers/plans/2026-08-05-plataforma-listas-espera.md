# Plataforma de listas de espera — plan de implementación

> **Estado: ejecutado** (merge `b37e76b`, más `de5f070`). Es el prototipo sobre el
> que está construido todo lo demás.
>
> **El store en memoria que este plan introdujo se está retirando por partes.**
> `/`, `/listas` y `/pacientes` ya leen de la API; `/cola`, `/aprobaciones`,
> `/pacientes/[id]`, `/agentes/recolector` y `/agentes/contralor` todavía leen
> `lib/data/seed.ts`. `lib/store/` y el seed se eliminan en la fase 6 de
> `docs/superpowers/specs/2026-08-05-migrar-api-a-nextjs-design.md`, junto con sus
> pruebas; la cobertura equivalente pasa a las pruebas de los repositorios.
>
> Los hallazgos abiertos al cerrar este plan están en
> `docs/superpowers/seguimiento-2026-08-05.md`. Varios apuntan a piezas que la
> migración reescribe, así que conviene releerlos al planificarla en vez de
> tratarlos como deuda independiente.

> **Para agentes ejecutores:** SUB-SKILL REQUERIDA: usar `superpowers:subagent-driven-development` (recomendado) o `superpowers:executing-plans` para implementar este plan tarea por tarea. Los pasos usan sintaxis de checkbox (`- [ ]`) para seguimiento.

**Goal:** Construir un prototipo navegable en Next.js de la plataforma de gestión de listas de espera, con el shell de navegación de la dirección 1a y las direcciones 1b–1f como pantallas, sobre datos mock servidos por route handlers.

**Architecture:** Lógica de dominio pura y sin dependencias (`src/lib/dominio/`) con la fecha actual siempre inyectada como parámetro; un store mutable en memoria colgado de `globalThis`; funciones de consulta únicas que consumen tanto los Server Components como los route handlers; mutaciones desde el cliente por HTTP seguidas de `router.refresh()`.

**Tech Stack:** Next.js 16 (App Router), TypeScript strict, Tailwind CSS v4, zod, Vitest + Testing Library, Playwright.

## Global Constraints

- Todo el texto de interfaz, los comentarios de código y los mensajes de commit van en **español neutro**, registro impersonal. Nada de voseo.
- Ninguna función de `src/lib/dominio/` puede llamar a `Date.now()`, `new Date()` sin argumentos ni `Math.random()`. La fecha actual entra siempre como parámetro `hoy: Date`.
- Los identificadores del dominio se escriben en español (`episodio`, `propuesta`, `fuente`); las APIs del framework mantienen su nombre en inglés.
- Umbrales de riesgo, definidos en el spec y fijados como constantes exportadas: `DIAS_GES_POR_VENCER = 5`, `DIAS_SIN_MOVIMIENTO = 30`.
- Fuentes de datos, exactamente estas cuatro: `HIS`, `SIGTE`, `EXCEL_SOME`, `PDF`.
- Hitos de la ruta, exactamente estos cinco y en este orden: `derivacion`, `priorizacion`, `agendamiento`, `atencion`, `egreso`.
- Colores como tokens de Tailwind, nunca literales hexadecimales en los componentes: `tinta #22212b`, `papel #f0eee9`, `superficie #faf9f6`, `rojo #c0392b`, `ambar #d68910`, `verde #2e8b57`, `agente #6b5fc7`, `agente-fondo #f2f0fb`.
- En Next.js 16 el objeto `params` de páginas y route handlers es una **Promise**: siempre `const { id } = await params`.
- Cada tarea termina con commit. Los mensajes usan prefijo convencional (`feat:`, `test:`, `chore:`).

---

## Estructura de archivos

**Dominio puro** — sin imports de React ni de Next:

| Archivo | Responsabilidad |
|---|---|
| `src/lib/dominio/tipos.ts` | Todos los tipos y constantes del dominio |
| `src/lib/dominio/rut.ts` | Dígito verificador y formato de RUT |
| `src/lib/dominio/riesgo.ts` | `diasEspera`, `diasSinMovimiento`, `estadoGes`, `clasificarRiesgo` |
| `src/lib/dominio/cobertura.ts` | Matriz hito × fuente y detección de inconsistencias |
| `src/lib/dominio/cola.ts` | `filtrarCola` |

**Datos y estado**:

| Archivo | Responsabilidad |
|---|---|
| `src/lib/data/seed.ts` | `crearSeed(hoy)` — dataset determinista con fechas relativas a `hoy` |
| `src/lib/store/store.ts` | Singleton mutable sobre `globalThis` |
| `src/lib/store/consultas.ts` | Lecturas: métricas, cola, listas, pacientes, fuentes, aprobaciones |
| `src/lib/store/mutaciones.ts` | Escrituras: resolver propuesta, resolver incidencia |
| `src/lib/fecha.ts` | `hoyServidor()` — único punto donde se lee el reloj |

**Route handlers** — uno por recurso, en `src/app/api/`: `metricas/`, `cola/`, `listas/`, `pacientes/`, `pacientes/[id]/`, `fuentes/`, `propuestas/[id]/`, `incidencias/[id]/`.

**Primitivos de UI** en `src/components/ui/`: `semaforo.tsx`, `chip.tsx`, `boton.tsx`, `tarjeta.tsx`, `tabla.tsx`.

**Componentes de dominio** en `src/components/`: `sidebar-nav.tsx`, `kpi-card.tsx`, `grafico-flujo.tsx`, `tarjeta-propuesta.tsx`, `timeline-trazabilidad.tsx`, `ruta-horizontal.tsx`, `matriz-fuentes.tsx`, `panel-agentes.tsx`, `consola-fuentes.tsx`.

**Pantallas** en `src/app/`: `page.tsx` (1a), `cola/` (1b), `listas/` (1e), `pacientes/` y `pacientes/[id]/` (1c+1d), `agentes/recolector/` (1f), `agentes/contralor/`, `aprobaciones/`, `reportes/`, `reglas/`.

Los tests unitarios viven junto al archivo que prueban (`riesgo.test.ts` al lado de `riesgo.ts`). Los e2e en `e2e/`.

---

### Task 1: Scaffold del proyecto y arnés de pruebas

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css` (vía `create-next-app`)
- Create: `vitest.config.ts`, `vitest.setup.ts`, `playwright.config.ts`
- Create: `src/lib/dominio/rut.ts`, `src/lib/dominio/rut.test.ts`
- Modify: `package.json` (scripts `test`, `test:e2e`), `src/app/globals.css` (tokens)

**Interfaces:**
- Consumes: nada.
- Produces: `calcularDv(numero: number): string`, `formatearRut(numero: number): string`, y los comandos `npm test` / `npm run test:e2e` que todas las tareas siguientes usan.

- [ ] **Step 1: Generar el proyecto**

El directorio `web/` ya contiene `.git` y `docs/`; `create-next-app` los tolera y no aborta.

```bash
cd /Users/muruna/Documents/talacea/web
npx create-next-app@latest . --ts --tailwind --app --eslint --src-dir --import-alias "@/*" --no-turbopack --use-npm
```

- [ ] **Step 2: Instalar dependencias de dominio y pruebas**

```bash
npm install zod
npm install -D vitest @vitejs/plugin-react jsdom @testing-library/react @testing-library/dom @testing-library/user-event @testing-library/jest-dom @playwright/test
npx playwright install chromium
```

- [ ] **Step 3: Configurar Vitest**

Crear `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    globals: true,
    // Los e2e los corre Playwright, no Vitest.
    exclude: ["node_modules", "e2e"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
```

Crear `vitest.setup.ts`:

```ts
import "@testing-library/jest-dom/vitest";
```

- [ ] **Step 4: Configurar Playwright**

Crear `playwright.config.ts`:

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  use: { baseURL: "http://localhost:3000" },
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
```

- [ ] **Step 5: Añadir los scripts a `package.json`**

Dentro de `"scripts"`, junto a los que crea Next:

```json
"test": "vitest run",
"test:watch": "vitest",
"test:e2e": "playwright test"
```

- [ ] **Step 6: Escribir el test que falla**

Crear `src/lib/dominio/rut.test.ts`. El dígito verificador chileno es módulo 11 con serie de multiplicadores 2,3,4,5,6,7 cíclica; el resto 11 da `0` y el resto 10 da `K`.

```ts
import { describe, expect, it } from "vitest";
import { calcularDv, formatearRut } from "./rut";

describe("calcularDv", () => {
  it("calcula el dígito verificador numérico", () => {
    expect(calcularDv(12345678)).toBe("5");
  });

  it("devuelve K cuando el resto es 10", () => {
    expect(calcularDv(20347878)).toBe("K");
  });

  it("devuelve 0 cuando el resto es 11", () => {
    expect(calcularDv(1000013)).toBe("0");
  });

  it("calcula correctamente un RUT corto", () => {
    expect(calcularDv(9)).toBe("4");
    expect(calcularDv(11111111)).toBe("1");
  });
});

describe("formatearRut", () => {
  it("agrupa en miles con punto y separa el dígito con guion", () => {
    expect(formatearRut(12345678)).toBe("12.345.678-5");
  });
});
```

- [ ] **Step 7: Correr el test y verificar que falla**

Run: `npm test -- rut`
Expected: FAIL — no existe el módulo `./rut`.

- [ ] **Step 8: Implementar**

Crear `src/lib/dominio/rut.ts`:

```ts
/** Dígito verificador chileno: módulo 11 con multiplicadores 2..7 cíclicos. */
export function calcularDv(numero: number): string {
  let suma = 0;
  let multiplicador = 2;
  let resto = numero;

  while (resto > 0) {
    suma += (resto % 10) * multiplicador;
    resto = Math.floor(resto / 10);
    multiplicador = multiplicador === 7 ? 2 : multiplicador + 1;
  }

  const dv = 11 - (suma % 11);
  if (dv === 11) return "0";
  if (dv === 10) return "K";
  return String(dv);
}

/** RUT en formato de presentación: 12.345.678-5 */
export function formatearRut(numero: number): string {
  const conPuntos = numero.toLocaleString("es-CL");
  return `${conPuntos}-${calcularDv(numero)}`;
}
```

- [ ] **Step 9: Correr el test y verificar que pasa**

Run: `npm test -- rut`
Expected: PASS, 5 tests.

- [ ] **Step 10: Definir los tokens de color**

Reemplazar el contenido de `src/app/globals.css` por:

```css
@import "tailwindcss";

@theme {
  --color-tinta: #22212b;
  --color-papel: #f0eee9;
  --color-superficie: #faf9f6;
  --color-borde: #cbc7be;
  --color-rojo: #c0392b;
  --color-ambar: #d68910;
  --color-verde: #2e8b57;
  --color-agente: #6b5fc7;
  --color-agente-fondo: #f2f0fb;
}

body {
  background: var(--color-papel);
  color: var(--color-tinta);
}
```

- [ ] **Step 11: Verificar que el proyecto compila**

Run: `npm run build`
Expected: build exitoso, sin errores de TypeScript.

- [ ] **Step 12: Commit**

```bash
git add -A
git commit -m "chore: scaffold de Next.js con Tailwind, Vitest y Playwright"
```

---

### Task 2: Tipos del dominio y semáforo de riesgo

**Files:**
- Create: `src/lib/dominio/tipos.ts`
- Create: `src/lib/dominio/riesgo.ts`, `src/lib/dominio/riesgo.test.ts`

**Interfaces:**
- Consumes: nada de tareas anteriores.
- Produces: todos los tipos que usan las tareas siguientes, más `diasEspera(episodio, hoy): number`, `diasSinMovimiento(episodio, hoy): number`, `estadoGes(episodio, hoy): EstadoGes`, `clasificarRiesgo(episodio, hoy): Riesgo`.

- [ ] **Step 1: Definir los tipos**

Crear `src/lib/dominio/tipos.ts`. Las fechas se guardan como cadenas `YYYY-MM-DD` para que el seed sea legible y comparable sin zonas horarias.

```ts
export type Riesgo = "rojo" | "ambar" | "verde";
export type NombreFuente = "HIS" | "SIGTE" | "EXCEL_SOME" | "PDF";
export type TipoHito =
  | "derivacion"
  | "priorizacion"
  | "agendamiento"
  | "atencion"
  | "egreso";
export type EstadoPropuesta = "pendiente" | "aprobada" | "rechazada";
export type NombreAgente = "contralor" | "recolector";
export type EstadoIncidencia = "abierta" | "resuelta";

/** Umbral, en días, bajo el cual un episodio GES por vencer se considera rojo. */
export const DIAS_GES_POR_VENCER = 5;
/** Umbral, en días, sobre el cual un episodio sin movimiento se considera ámbar. */
export const DIAS_SIN_MOVIMIENTO = 30;

export const FUENTES: readonly NombreFuente[] = [
  "HIS",
  "SIGTE",
  "EXCEL_SOME",
  "PDF",
];

export const ETIQUETA_FUENTE: Record<NombreFuente, string> = {
  HIS: "HIS · ficha clínica",
  SIGTE: "SIGTE / RNLE",
  EXCEL_SOME: "Correo + Excel SOME",
  PDF: "PDF escaneados",
};

export const HITOS: readonly TipoHito[] = [
  "derivacion",
  "priorizacion",
  "agendamiento",
  "atencion",
  "egreso",
];

export const ETIQUETA_HITO: Record<TipoHito, string> = {
  derivacion: "Derivación",
  priorizacion: "Priorización",
  agendamiento: "Agendamiento",
  atencion: "Atención",
  egreso: "Egreso",
};

export interface Paciente {
  id: string;
  nombre: string;
  /** Número de RUT sin dígito verificador; el DV se calcula al presentar. */
  rut: number;
  edad: number;
  prevision: string;
}

export interface Hito {
  id: string;
  episodioId: string;
  tipo: TipoHito;
  /** `null` cuando el hito todavía no ocurrió. */
  fecha: string | null;
  /** Fuentes que respaldan este hito. Vacío significa vacío de trazabilidad. */
  fuentes: NombreFuente[];
  /** `true` cuando dos fuentes reportan datos que no coinciden. */
  inconsistente: boolean;
  observacion: string | null;
}

export interface Episodio {
  id: string;
  pacienteId: string;
  especialidad: string;
  establecimiento: string;
  fechaIngreso: string;
  fechaUltimoMovimiento: string;
  esGes: boolean;
  /** Plazo GES en días. `null` cuando el episodio no es GES. */
  plazoGesDias: number | null;
  hitos: Hito[];
}

export interface Propuesta {
  id: string;
  episodioId: string;
  agente: NombreAgente;
  /** Por qué el agente levanta el caso. */
  motivo: string;
  /** Lo que propuso el agente. Nunca se modifica. */
  accionPropuesta: string;
  /** Lo que finalmente se aprobó. `null` mientras está pendiente. */
  accionAprobada: string | null;
  estado: EstadoPropuesta;
  resolutor: string | null;
  fechaResolucion: string | null;
  nota: string | null;
}

export interface Fuente {
  id: string;
  nombre: NombreFuente;
  salud: Riesgo;
  ultimaLecturaMin: number;
  registros: number;
  detalle: string;
}

export interface Incidencia {
  id: string;
  fuenteId: string;
  episodioId: string;
  motivo: string;
  estado: EstadoIncidencia;
}

export interface EstadoGes {
  aplica: boolean;
  /** Día actual dentro del plazo GES. `0` si no aplica. */
  diaActual: number;
  plazo: number;
  vencido: boolean;
}
```

- [ ] **Step 2: Escribir el test que falla**

Crear `src/lib/dominio/riesgo.test.ts`. Se construye un episodio base y cada test lo ajusta, de modo que cada caso declare solo lo que le importa.

```ts
import { describe, expect, it } from "vitest";
import type { Episodio } from "./tipos";
import {
  clasificarRiesgo,
  diasEspera,
  diasSinMovimiento,
  estadoGes,
} from "./riesgo";

const HOY = new Date("2026-08-05T12:00:00Z");

function episodio(cambios: Partial<Episodio> = {}): Episodio {
  return {
    id: "e1",
    pacienteId: "p1",
    especialidad: "Traumatología",
    establecimiento: "Hospital A",
    fechaIngreso: "2026-08-01",
    fechaUltimoMovimiento: "2026-08-01",
    esGes: false,
    plazoGesDias: null,
    hitos: [],
    ...cambios,
  };
}

describe("diasEspera", () => {
  it("cuenta los días desde el ingreso a la lista", () => {
    expect(diasEspera(episodio({ fechaIngreso: "2026-07-06" }), HOY)).toBe(30);
  });

  it("devuelve 0 el mismo día del ingreso", () => {
    expect(diasEspera(episodio({ fechaIngreso: "2026-08-05" }), HOY)).toBe(0);
  });
});

describe("diasSinMovimiento", () => {
  it("cuenta desde el último movimiento, no desde el ingreso", () => {
    const e = episodio({
      fechaIngreso: "2026-01-01",
      fechaUltimoMovimiento: "2026-07-26",
    });
    expect(diasSinMovimiento(e, HOY)).toBe(10);
  });
});

describe("estadoGes", () => {
  it("no aplica cuando el episodio no es GES", () => {
    expect(estadoGes(episodio(), HOY)).toEqual({
      aplica: false,
      diaActual: 0,
      plazo: 0,
      vencido: false,
    });
  });

  it("informa el día actual dentro del plazo", () => {
    const e = episodio({
      esGes: true,
      plazoGesDias: 60,
      fechaIngreso: "2026-06-08",
    });
    expect(estadoGes(e, HOY)).toEqual({
      aplica: true,
      diaActual: 58,
      plazo: 60,
      vencido: false,
    });
  });

  it("marca vencido cuando la espera alcanza el plazo", () => {
    const e = episodio({
      esGes: true,
      plazoGesDias: 60,
      fechaIngreso: "2026-06-06",
    });
    expect(estadoGes(e, HOY).vencido).toBe(true);
  });
});

describe("clasificarRiesgo", () => {
  it("es rojo cuando el GES ya venció", () => {
    const e = episodio({
      esGes: true,
      plazoGesDias: 60,
      fechaIngreso: "2026-05-01",
      fechaUltimoMovimiento: "2026-08-04",
    });
    expect(clasificarRiesgo(e, HOY)).toBe("rojo");
  });

  it("es rojo cuando faltan exactamente 5 días para vencer", () => {
    const e = episodio({
      esGes: true,
      plazoGesDias: 60,
      fechaIngreso: "2026-06-11",
      fechaUltimoMovimiento: "2026-08-04",
    });
    expect(clasificarRiesgo(e, HOY)).toBe("rojo");
  });

  it("no es rojo cuando faltan 6 días para vencer", () => {
    const e = episodio({
      esGes: true,
      plazoGesDias: 60,
      fechaIngreso: "2026-06-12",
      fechaUltimoMovimiento: "2026-08-04",
    });
    expect(clasificarRiesgo(e, HOY)).toBe("verde");
  });

  it("es ámbar cuando lleva más de 30 días sin movimiento", () => {
    const e = episodio({
      fechaIngreso: "2026-01-01",
      fechaUltimoMovimiento: "2026-07-05",
    });
    expect(clasificarRiesgo(e, HOY)).toBe("ambar");
  });

  it("es verde con exactamente 30 días sin movimiento", () => {
    const e = episodio({
      fechaIngreso: "2026-01-01",
      fechaUltimoMovimiento: "2026-07-06",
    });
    expect(clasificarRiesgo(e, HOY)).toBe("verde");
  });

  it("el rojo del GES gana sobre el ámbar por inactividad", () => {
    const e = episodio({
      esGes: true,
      plazoGesDias: 60,
      fechaIngreso: "2026-05-01",
      fechaUltimoMovimiento: "2026-05-01",
    });
    expect(clasificarRiesgo(e, HOY)).toBe("rojo");
  });
});
```

- [ ] **Step 3: Correr el test y verificar que falla**

Run: `npm test -- riesgo`
Expected: FAIL — no existe el módulo `./riesgo`.

- [ ] **Step 4: Implementar**

Crear `src/lib/dominio/riesgo.ts`:

```ts
import {
  DIAS_GES_POR_VENCER,
  DIAS_SIN_MOVIMIENTO,
  type Episodio,
  type EstadoGes,
  type Riesgo,
} from "./tipos";

const MS_POR_DIA = 24 * 60 * 60 * 1000;

/**
 * Días completos entre dos fechas, comparando a medianoche UTC para que el
 * resultado no dependa de la hora ni de la zona horaria del servidor.
 */
function diasEntre(desde: string, hasta: Date): number {
  const inicio = Date.parse(`${desde}T00:00:00Z`);
  const fin = Date.UTC(
    hasta.getUTCFullYear(),
    hasta.getUTCMonth(),
    hasta.getUTCDate(),
  );
  return Math.floor((fin - inicio) / MS_POR_DIA);
}

export function diasEspera(episodio: Episodio, hoy: Date): number {
  return diasEntre(episodio.fechaIngreso, hoy);
}

export function diasSinMovimiento(episodio: Episodio, hoy: Date): number {
  return diasEntre(episodio.fechaUltimoMovimiento, hoy);
}

export function estadoGes(episodio: Episodio, hoy: Date): EstadoGes {
  if (!episodio.esGes || episodio.plazoGesDias === null) {
    return { aplica: false, diaActual: 0, plazo: 0, vencido: false };
  }

  const diaActual = diasEspera(episodio, hoy);
  return {
    aplica: true,
    diaActual,
    plazo: episodio.plazoGesDias,
    vencido: diaActual >= episodio.plazoGesDias,
  };
}

/**
 * Rojo: GES vencido o a punto de vencer. Ámbar: sin movimiento por más del
 * umbral. Verde: el resto. El rojo del GES tiene prioridad sobre el ámbar.
 */
export function clasificarRiesgo(episodio: Episodio, hoy: Date): Riesgo {
  const ges = estadoGes(episodio, hoy);

  if (ges.aplica) {
    if (ges.vencido) return "rojo";
    if (ges.plazo - ges.diaActual <= DIAS_GES_POR_VENCER) return "rojo";
  }

  if (diasSinMovimiento(episodio, hoy) > DIAS_SIN_MOVIMIENTO) return "ambar";

  return "verde";
}
```

- [ ] **Step 5: Correr el test y verificar que pasa**

Run: `npm test -- riesgo`
Expected: PASS, 12 tests.

- [ ] **Step 6: Commit**

```bash
git add src/lib/dominio
git commit -m "feat: agregar tipos del dominio y clasificación de riesgo"
```

---

### Task 3: Cobertura de fuentes y filtrado de la cola

**Files:**
- Create: `src/lib/dominio/cobertura.ts`, `src/lib/dominio/cobertura.test.ts`
- Create: `src/lib/dominio/cola.ts`, `src/lib/dominio/cola.test.ts`

**Interfaces:**
- Consumes: `Hito`, `TipoHito`, `NombreFuente`, `Riesgo`, `FUENTES`, `HITOS` de `tipos.ts`; `clasificarRiesgo` de `riesgo.ts`.
- Produces: `coberturaFuentes(hitos: Hito[]): Cobertura`, `filtrarCola<T extends { episodio: Episodio }>(items: T[], filtros: FiltrosCola, hoy: Date): T[]`.

- [ ] **Step 1: Escribir el test de cobertura que falla**

Crear `src/lib/dominio/cobertura.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { Hito } from "./tipos";
import { coberturaFuentes } from "./cobertura";

function hito(cambios: Partial<Hito> & Pick<Hito, "tipo">): Hito {
  return {
    id: `h-${cambios.tipo}`,
    episodioId: "e1",
    fecha: "2026-03-12",
    fuentes: [],
    inconsistente: false,
    observacion: null,
    ...cambios,
  };
}

describe("coberturaFuentes", () => {
  it("devuelve una fila por cada hito de la ruta, en orden", () => {
    const cobertura = coberturaFuentes([hito({ tipo: "atencion" })]);
    expect(cobertura.filas.map((f) => f.tipo)).toEqual([
      "derivacion",
      "priorizacion",
      "agendamiento",
      "atencion",
      "egreso",
    ]);
  });

  it("marca qué fuentes respaldan cada hito", () => {
    const cobertura = coberturaFuentes([
      hito({ tipo: "derivacion", fuentes: ["HIS", "SIGTE"] }),
    ]);
    const fila = cobertura.filas.find((f) => f.tipo === "derivacion")!;
    expect(fila.celdas).toEqual({
      HIS: true,
      SIGTE: true,
      EXCEL_SOME: false,
      PDF: false,
    });
  });

  it("un hito ausente no tiene ninguna fuente ni fecha", () => {
    const cobertura = coberturaFuentes([]);
    const fila = cobertura.filas.find((f) => f.tipo === "egreso")!;
    expect(fila.presente).toBe(false);
    expect(fila.fecha).toBeNull();
  });

  it("cuenta las inconsistencias entre fuentes", () => {
    const cobertura = coberturaFuentes([
      hito({ tipo: "derivacion", fuentes: ["HIS"] }),
      hito({ tipo: "agendamiento", fuentes: ["HIS", "EXCEL_SOME"], inconsistente: true }),
    ]);
    expect(cobertura.inconsistencias).toBe(1);
  });

  it("calcula el porcentaje de hitos con al menos una fuente", () => {
    const cobertura = coberturaFuentes([
      hito({ tipo: "derivacion", fuentes: ["HIS"] }),
      hito({ tipo: "priorizacion", fuentes: ["SIGTE"] }),
    ]);
    // 2 de 5 hitos respaldados.
    expect(cobertura.porcentaje).toBe(40);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npm test -- cobertura`
Expected: FAIL — no existe el módulo `./cobertura`.

- [ ] **Step 3: Implementar la cobertura**

Crear `src/lib/dominio/cobertura.ts`:

```ts
import {
  FUENTES,
  HITOS,
  type Hito,
  type NombreFuente,
  type TipoHito,
} from "./tipos";

export interface FilaCobertura {
  tipo: TipoHito;
  /** `false` cuando ninguna fuente registró este hito. */
  presente: boolean;
  fecha: string | null;
  celdas: Record<NombreFuente, boolean>;
  inconsistente: boolean;
  observacion: string | null;
}

export interface Cobertura {
  filas: FilaCobertura[];
  /** Hitos con al menos una fuente, sobre el total de la ruta. */
  porcentaje: number;
  inconsistencias: number;
}

function celdasVacias(): Record<NombreFuente, boolean> {
  return Object.fromEntries(FUENTES.map((f) => [f, false])) as Record<
    NombreFuente,
    boolean
  >;
}

/**
 * Cruza los hitos registrados contra la ruta completa. Los hitos que ninguna
 * fuente reportó aparecen igual, como fila vacía: el vacío de trazabilidad se
 * ve como celda faltante, no como ausencia de fila.
 */
export function coberturaFuentes(hitos: Hito[]): Cobertura {
  const porTipo = new Map(hitos.map((h) => [h.tipo, h]));

  const filas: FilaCobertura[] = HITOS.map((tipo) => {
    const hito = porTipo.get(tipo);
    if (!hito) {
      return {
        tipo,
        presente: false,
        fecha: null,
        celdas: celdasVacias(),
        inconsistente: false,
        observacion: null,
      };
    }

    const celdas = celdasVacias();
    for (const fuente of hito.fuentes) celdas[fuente] = true;

    return {
      tipo,
      presente: hito.fuentes.length > 0,
      fecha: hito.fecha,
      celdas,
      inconsistente: hito.inconsistente,
      observacion: hito.observacion,
    };
  });

  const respaldados = filas.filter((f) => f.presente).length;

  return {
    filas,
    porcentaje: Math.round((respaldados / HITOS.length) * 100),
    inconsistencias: filas.filter((f) => f.inconsistente).length,
  };
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npm test -- cobertura`
Expected: PASS, 5 tests.

- [ ] **Step 5: Escribir el test de la cola que falla**

Crear `src/lib/dominio/cola.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { Episodio } from "./tipos";
import { filtrarCola } from "./cola";

const HOY = new Date("2026-08-05T12:00:00Z");

function item(id: string, cambios: Partial<Episodio> = {}) {
  return {
    id,
    episodio: {
      id,
      pacienteId: "p1",
      especialidad: "Traumatología",
      establecimiento: "Hospital A",
      fechaIngreso: "2026-08-01",
      fechaUltimoMovimiento: "2026-08-01",
      esGes: false,
      plazoGesDias: null,
      hitos: [],
      ...cambios,
    } satisfies Episodio,
  };
}

const ROJO = item("rojo", {
  esGes: true,
  plazoGesDias: 60,
  fechaIngreso: "2026-05-01",
});
const AMBAR = item("ambar", { fechaUltimoMovimiento: "2026-06-01" });
const VERDE = item("verde", { especialidad: "Oftalmología" });

describe("filtrarCola", () => {
  it("sin filtros devuelve todo", () => {
    expect(filtrarCola([ROJO, AMBAR, VERDE], {}, HOY)).toHaveLength(3);
  });

  it("filtra por riesgo", () => {
    const resultado = filtrarCola([ROJO, AMBAR, VERDE], { riesgo: "ambar" }, HOY);
    expect(resultado.map((i) => i.id)).toEqual(["ambar"]);
  });

  it("filtra por especialidad", () => {
    const resultado = filtrarCola(
      [ROJO, AMBAR, VERDE],
      { especialidad: "Oftalmología" },
      HOY,
    );
    expect(resultado.map((i) => i.id)).toEqual(["verde"]);
  });

  it("combina riesgo y especialidad", () => {
    const resultado = filtrarCola(
      [ROJO, AMBAR, VERDE],
      { riesgo: "rojo", especialidad: "Oftalmología" },
      HOY,
    );
    expect(resultado).toHaveLength(0);
  });
});
```

- [ ] **Step 6: Correr el test y verificar que falla**

Run: `npm test -- cola`
Expected: FAIL — no existe el módulo `./cola`.

- [ ] **Step 7: Implementar el filtrado**

Crear `src/lib/dominio/cola.ts`:

```ts
import { clasificarRiesgo } from "./riesgo";
import type { Episodio, Riesgo } from "./tipos";

export interface FiltrosCola {
  riesgo?: Riesgo;
  especialidad?: string;
}

/**
 * Filtra cualquier colección cuyos elementos envuelvan un episodio. Genérico
 * para servir tanto a la cola de trabajo como al listado por especialidad.
 */
export function filtrarCola<T extends { episodio: Episodio }>(
  items: T[],
  filtros: FiltrosCola,
  hoy: Date,
): T[] {
  return items.filter((item) => {
    if (filtros.riesgo && clasificarRiesgo(item.episodio, hoy) !== filtros.riesgo) {
      return false;
    }
    if (filtros.especialidad && item.episodio.especialidad !== filtros.especialidad) {
      return false;
    }
    return true;
  });
}
```

- [ ] **Step 8: Correr toda la suite**

Run: `npm test`
Expected: PASS, 26 tests en 4 archivos.

- [ ] **Step 9: Commit**

```bash
git add src/lib/dominio
git commit -m "feat: agregar cobertura de fuentes y filtrado de la cola"
```

---

### Task 4: Seed determinista y store en memoria

**Files:**
- Create: `src/lib/fecha.ts`
- Create: `src/lib/data/seed.ts`, `src/lib/data/seed.test.ts`
- Create: `src/lib/store/store.ts`

**Interfaces:**
- Consumes: todos los tipos de `tipos.ts`.
- Produces: `hoyServidor(): Date`; `crearSeed(hoy: Date): DatosSeed` con `DatosSeed = { pacientes, episodios, propuestas, fuentes, incidencias }`; `obtenerStore(): Store` donde `Store = DatosSeed & { creadoEn: Date }`; `reiniciarStore(hoy: Date): void` para los tests.

- [ ] **Step 1: Crear el punto único de lectura del reloj**

Crear `src/lib/fecha.ts`:

```ts
/**
 * Único lugar del proyecto donde se consulta el reloj. Todo lo demás recibe la
 * fecha como parámetro, para que la lógica sea determinista y testeable.
 */
export function hoyServidor(): Date {
  return new Date();
}

/** Fecha en formato YYYY-MM-DD, desplazada en días respecto de una base. */
export function fechaRelativa(base: Date, dias: number): string {
  const d = new Date(base.getTime());
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** 12 mar, 30 abr — formato corto para líneas de tiempo. */
export function fechaCorta(iso: string): string {
  const [anio, mes, dia] = iso.split("-").map(Number);
  const meses = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
  return `${dia} ${meses[mes - 1]} ${anio}`;
}
```

- [ ] **Step 2: Escribir el test del seed que falla**

Crear `src/lib/data/seed.test.ts`. El seed no se prueba dato por dato — se prueban sus invariantes, que es lo que las pantallas asumen.

```ts
import { describe, expect, it } from "vitest";
import { clasificarRiesgo } from "@/lib/dominio/riesgo";
import { crearSeed } from "./seed";

const HOY = new Date("2026-08-05T12:00:00Z");

describe("crearSeed", () => {
  it("es determinista: dos llamadas con la misma fecha dan lo mismo", () => {
    expect(crearSeed(HOY)).toEqual(crearSeed(HOY));
  });

  it("genera episodios de los tres niveles de riesgo", () => {
    const { episodios } = crearSeed(HOY);
    const riesgos = new Set(episodios.map((e) => clasificarRiesgo(e, HOY)));
    expect(riesgos).toEqual(new Set(["rojo", "ambar", "verde"]));
  });

  it("todo episodio apunta a un paciente existente", () => {
    const { episodios, pacientes } = crearSeed(HOY);
    const ids = new Set(pacientes.map((p) => p.id));
    expect(episodios.every((e) => ids.has(e.pacienteId))).toBe(true);
  });

  it("toda propuesta apunta a un episodio existente", () => {
    const { propuestas, episodios } = crearSeed(HOY);
    const ids = new Set(episodios.map((e) => e.id));
    expect(propuestas.every((p) => ids.has(p.episodioId))).toBe(true);
  });

  it("hay propuestas pendientes para trabajar en la cola", () => {
    const { propuestas } = crearSeed(HOY);
    expect(propuestas.filter((p) => p.estado === "pendiente").length).toBeGreaterThan(5);
  });

  it("las propuestas pendientes no tienen acción aprobada ni resolutor", () => {
    const { propuestas } = crearSeed(HOY);
    for (const p of propuestas.filter((x) => x.estado === "pendiente")) {
      expect(p.accionAprobada).toBeNull();
      expect(p.resolutor).toBeNull();
    }
  });

  it("hay al menos un episodio con un vacío de trazabilidad", () => {
    const { episodios } = crearSeed(HOY);
    const conVacio = episodios.some((e) => e.hitos.some((h) => h.fuentes.length === 0));
    expect(conVacio).toBe(true);
  });

  it("hay al menos un hito inconsistente entre fuentes", () => {
    const { episodios } = crearSeed(HOY);
    expect(episodios.some((e) => e.hitos.some((h) => h.inconsistente))).toBe(true);
  });

  it("las cuatro fuentes están presentes", () => {
    const { fuentes } = crearSeed(HOY);
    expect(fuentes.map((f) => f.nombre).sort()).toEqual(
      ["EXCEL_SOME", "HIS", "PDF", "SIGTE"],
    );
  });
});
```

- [ ] **Step 3: Correr el test y verificar que falla**

Run: `npm test -- seed`
Expected: FAIL — no existe el módulo `./seed`.

- [ ] **Step 4: Implementar el seed**

Crear `src/lib/data/seed.ts`. Todas las fechas se generan con `fechaRelativa(hoy, -n)`, así el dataset siempre luce fresco sin dejar de ser determinista. Las especialidades y los tiempos de espera siguen las cifras de `RESULTADO_viabilidad_reloj_clinico_2025.txt`.

```ts
import { fechaRelativa } from "@/lib/fecha";
import type {
  Episodio,
  Fuente,
  Hito,
  Incidencia,
  NombreFuente,
  Paciente,
  Propuesta,
  TipoHito,
} from "@/lib/dominio/tipos";

export interface DatosSeed {
  pacientes: Paciente[];
  episodios: Episodio[];
  propuestas: Propuesta[];
  fuentes: Fuente[];
  incidencias: Incidencia[];
}

const PACIENTES: Omit<Paciente, "id">[] = [
  { nombre: "María Soledad González Rojas", rut: 12345678, edad: 67, prevision: "FONASA B" },
  { nombre: "Juan Carlos Pérez Muñoz", rut: 9876543, edad: 54, prevision: "FONASA A" },
  { nombre: "Rosa Elena Contreras Silva", rut: 15234891, edad: 72, prevision: "FONASA C" },
  { nombre: "Luis Alberto Fuentes Vera", rut: 8123456, edad: 61, prevision: "FONASA B" },
  { nombre: "Carmen Gloria Aravena Díaz", rut: 17456123, edad: 45, prevision: "FONASA D" },
  { nombre: "Pedro Antonio Sepúlveda Lara", rut: 11987654, edad: 58, prevision: "FONASA B" },
  { nombre: "Ana Luisa Morales Tapia", rut: 16234567, edad: 39, prevision: "FONASA C" },
  { nombre: "Jorge Enrique Cárdenas Soto", rut: 7654321, edad: 70, prevision: "FONASA A" },
  { nombre: "Patricia Andrea Núñez Bravo", rut: 14567890, edad: 49, prevision: "FONASA B" },
  { nombre: "Manuel Ignacio Riquelme Paz", rut: 13456789, edad: 63, prevision: "FONASA C" },
  { nombre: "Elena Beatriz Salazar Ortiz", rut: 18765432, edad: 34, prevision: "FONASA D" },
  { nombre: "Ricardo Andrés Valdés Moya", rut: 10234567, edad: 66, prevision: "FONASA B" },
];

const ESTABLECIMIENTOS = [
  "Hospital Regional",
  "Hospital B",
  "CESFAM Norte",
  "Hospital del Salvador",
];

/**
 * Cada plantilla fija el perfil de un episodio. `diasIngreso` y
 * `diasUltimoMovimiento` son días hacia atrás desde hoy, de modo que el riesgo
 * resultante sea el que dice `riesgoEsperado` (verificado por los tests).
 */
interface PlantillaEpisodio {
  especialidad: string;
  diasIngreso: number;
  diasUltimoMovimiento: number;
  esGes: boolean;
  plazoGesDias: number | null;
  /** Hitos alcanzados, con las fuentes que los respaldan. */
  hitos: Array<{
    tipo: TipoHito;
    diasAtras: number | null;
    fuentes: NombreFuente[];
    inconsistente?: boolean;
    observacion?: string;
  }>;
}

const PLANTILLAS: PlantillaEpisodio[] = [
  // Rojo: GES a dos días de vencer, con vacío en agendamiento.
  {
    especialidad: "Traumatología",
    diasIngreso: 58,
    diasUltimoMovimiento: 42,
    esGes: true,
    plazoGesDias: 60,
    hitos: [
      { tipo: "derivacion", diasAtras: 58, fuentes: ["SIGTE", "HIS"] },
      { tipo: "priorizacion", diasAtras: 51, fuentes: ["SIGTE"] },
      { tipo: "agendamiento", diasAtras: null, fuentes: [] },
    ],
  },
  // Rojo: GES vencido hace tiempo.
  {
    especialidad: "Neurocirugía",
    diasIngreso: 96,
    diasUltimoMovimiento: 12,
    esGes: true,
    plazoGesDias: 90,
    hitos: [
      { tipo: "derivacion", diasAtras: 96, fuentes: ["HIS", "SIGTE"] },
      { tipo: "priorizacion", diasAtras: 88, fuentes: ["HIS"] },
      {
        tipo: "agendamiento",
        diasAtras: 40,
        fuentes: ["HIS", "EXCEL_SOME"],
        inconsistente: true,
        observacion: "HIS y la planilla SOME reportan fechas distintas",
      },
    ],
  },
  // Rojo: GES de urgencia oncológica.
  {
    especialidad: "Hematología",
    diasIngreso: 27,
    diasUltimoMovimiento: 5,
    esGes: true,
    plazoGesDias: 30,
    hitos: [
      { tipo: "derivacion", diasAtras: 27, fuentes: ["HIS"] },
      { tipo: "priorizacion", diasAtras: 20, fuentes: ["HIS", "SIGTE"] },
    ],
  },
  // Ámbar: sin movimiento hace 42 días.
  {
    especialidad: "Oftalmología",
    diasIngreso: 210,
    diasUltimoMovimiento: 42,
    esGes: false,
    plazoGesDias: null,
    hitos: [
      { tipo: "derivacion", diasAtras: 210, fuentes: ["SIGTE"] },
      { tipo: "priorizacion", diasAtras: 190, fuentes: ["SIGTE", "HIS"] },
      { tipo: "agendamiento", diasAtras: 42, fuentes: ["EXCEL_SOME"] },
    ],
  },
  // Ámbar: espera muy larga, un solo respaldo documental.
  {
    especialidad: "Urología",
    diasIngreso: 480,
    diasUltimoMovimiento: 65,
    esGes: false,
    plazoGesDias: null,
    hitos: [
      { tipo: "derivacion", diasAtras: 480, fuentes: ["PDF"] },
      { tipo: "priorizacion", diasAtras: 430, fuentes: ["SIGTE"] },
    ],
  },
  // Ámbar: duplicado detectado.
  {
    especialidad: "Cirugía General",
    diasIngreso: 330,
    diasUltimoMovimiento: 38,
    esGes: false,
    plazoGesDias: null,
    hitos: [
      { tipo: "derivacion", diasAtras: 330, fuentes: ["HIS", "EXCEL_SOME"] },
      { tipo: "priorizacion", diasAtras: 300, fuentes: ["HIS"] },
    ],
  },
  // Verde: recién ingresado y en movimiento.
  {
    especialidad: "Cardiología",
    diasIngreso: 18,
    diasUltimoMovimiento: 3,
    esGes: true,
    plazoGesDias: 120,
    hitos: [
      { tipo: "derivacion", diasAtras: 18, fuentes: ["HIS", "SIGTE"] },
      { tipo: "priorizacion", diasAtras: 10, fuentes: ["SIGTE"] },
      { tipo: "agendamiento", diasAtras: 3, fuentes: ["HIS"] },
    ],
  },
  // Verde: ruta completa hasta el egreso.
  {
    especialidad: "Nefrología",
    diasIngreso: 140,
    diasUltimoMovimiento: 6,
    esGes: false,
    plazoGesDias: null,
    hitos: [
      { tipo: "derivacion", diasAtras: 140, fuentes: ["HIS", "SIGTE"] },
      { tipo: "priorizacion", diasAtras: 120, fuentes: ["SIGTE"] },
      { tipo: "agendamiento", diasAtras: 40, fuentes: ["HIS", "EXCEL_SOME"] },
      { tipo: "atencion", diasAtras: 20, fuentes: ["HIS"] },
      { tipo: "egreso", diasAtras: 6, fuentes: ["HIS", "PDF"] },
    ],
  },
  // Verde: en espera de hora, todo al día.
  {
    especialidad: "Oftalmología",
    diasIngreso: 55,
    diasUltimoMovimiento: 9,
    esGes: false,
    plazoGesDias: null,
    hitos: [
      { tipo: "derivacion", diasAtras: 55, fuentes: ["SIGTE"] },
      { tipo: "priorizacion", diasAtras: 40, fuentes: ["SIGTE", "HIS"] },
      { tipo: "agendamiento", diasAtras: 9, fuentes: ["EXCEL_SOME"] },
    ],
  },
  // Verde: traumatología en plazo holgado.
  {
    especialidad: "Traumatología",
    diasIngreso: 30,
    diasUltimoMovimiento: 4,
    esGes: false,
    plazoGesDias: null,
    hitos: [
      { tipo: "derivacion", diasAtras: 30, fuentes: ["HIS"] },
      { tipo: "priorizacion", diasAtras: 12, fuentes: ["HIS", "SIGTE"] },
    ],
  },
  // Ámbar: informe en PDF ilegible, sin respaldo estructurado.
  {
    especialidad: "Cirugía Vascular",
    diasIngreso: 260,
    diasUltimoMovimiento: 50,
    esGes: false,
    plazoGesDias: null,
    hitos: [
      { tipo: "derivacion", diasAtras: 260, fuentes: ["PDF"] },
      { tipo: "priorizacion", diasAtras: null, fuentes: [] },
    ],
  },
  // Rojo: GES obstétrico a cuatro días.
  {
    especialidad: "Obstetricia",
    diasIngreso: 26,
    diasUltimoMovimiento: 8,
    esGes: true,
    plazoGesDias: 30,
    hitos: [
      { tipo: "derivacion", diasAtras: 26, fuentes: ["HIS", "SIGTE"] },
      { tipo: "priorizacion", diasAtras: 22, fuentes: ["HIS"] },
    ],
  },
];

/** Propuestas del Contralor, indexadas por el episodio al que se refieren. */
const PROPUESTAS_PENDIENTES: Array<{
  indice: number;
  motivo: string;
  accion: string;
}> = [
  { indice: 0, motivo: "GES en día 58 de 60 y sin hora agendada", accion: "Agendar en Hospital B · asignar a médico responsable" },
  { indice: 1, motivo: "Plazo GES vencido y fechas inconsistentes entre HIS y SOME", accion: "Escalar a jefatura de servicio · resolver discrepancia de fecha" },
  { indice: 2, motivo: "GES oncológico en día 27 de 30", accion: "Agendar dentro de la semana en Hospital Regional" },
  { indice: 3, motivo: "42 días sin movimiento tras el agendamiento", accion: "Confirmar hora con el paciente · registrar contacto" },
  { indice: 4, motivo: "480 días de espera con un solo respaldo documental", accion: "Solicitar antecedentes al establecimiento de origen" },
  { indice: 5, motivo: "330 días de espera sin gestión registrada desde la priorización", accion: "Reevaluar prioridad con el equipo quirúrgico" },
  { indice: 10, motivo: "Informe en PDF ilegible: la priorización no se pudo registrar", accion: "Solicitar reenvío del informe · priorizar manualmente" },
  { indice: 11, motivo: "GES obstétrico en día 26 de 30", accion: "Agendar control con matrona esta semana" },
];

/** Propuestas ya resueltas, para que el registro de auditoría no nazca vacío. */
const PROPUESTAS_RESUELTAS: Array<{
  indice: number;
  motivo: string;
  accion: string;
  accionAprobada: string | null;
  estado: "aprobada" | "rechazada";
  diasAtras: number;
  nota: string | null;
}> = [
  {
    indice: 6,
    motivo: "Hora agendada sin confirmación del paciente",
    accion: "Confirmar asistencia por teléfono",
    accionAprobada: "Confirmar asistencia por teléfono",
    estado: "aprobada",
    diasAtras: 8,
    nota: null,
  },
  {
    indice: 7,
    motivo: "Episodio con ruta completa: cerrar seguimiento",
    accion: "Cerrar episodio",
    accionAprobada: "Cerrar episodio y notificar al CESFAM de origen",
    estado: "aprobada",
    diasAtras: 5,
    nota: "Se agrega la notificación al CESFAM, que la propuesta no contemplaba.",
  },
  {
    indice: 8,
    motivo: "Sugerencia de reagendar por baja asistencia histórica",
    accion: "Reagendar en horario de tarde",
    accionAprobada: null,
    estado: "rechazada",
    diasAtras: 3,
    nota: "El paciente ya confirmó la hora de la mañana.",
  },
];

const FUENTES_SEED: Array<Omit<Fuente, "id">> = [
  { nombre: "HIS", salud: "verde", ultimaLecturaMin: 4, registros: 1204, detalle: "Lectura completa sin errores" },
  { nombre: "SIGTE", salud: "verde", ultimaLecturaMin: 22, registros: 318, detalle: "Lectura completa sin errores" },
  { nombre: "EXCEL_SOME", salud: "ambar", ultimaLecturaMin: 95, registros: 87, detalle: "3 planillas con columnas nuevas" },
  { nombre: "PDF", salud: "rojo", ultimaLecturaMin: 180, registros: 42, detalle: "17 documentos ilegibles" },
];

const INCIDENCIAS_SEED: Array<{ fuente: NombreFuente; indice: number; motivo: string }> = [
  { fuente: "EXCEL_SOME", indice: 5, motivo: "RUT no coincide con el registro del HIS" },
  { fuente: "EXCEL_SOME", indice: 5, motivo: "Posible duplicado" },
  { fuente: "PDF", indice: 10, motivo: "Fecha ilegible en el informe escaneado" },
  { fuente: "PDF", indice: 4, motivo: "Documento sin RUT legible" },
  { fuente: "HIS", indice: 1, motivo: "Fecha de agendamiento distinta entre fuentes" },
];

export function crearSeed(hoy: Date): DatosSeed {
  const pacientes: Paciente[] = PACIENTES.map((p, i) => ({ ...p, id: `pac-${i + 1}` }));

  const episodios: Episodio[] = PLANTILLAS.map((plantilla, i) => {
    const episodioId = `epi-${i + 1}`;
    const hitos: Hito[] = plantilla.hitos.map((h, j) => ({
      id: `${episodioId}-hito-${j + 1}`,
      episodioId,
      tipo: h.tipo,
      fecha: h.diasAtras === null ? null : fechaRelativa(hoy, -h.diasAtras),
      fuentes: h.fuentes,
      inconsistente: h.inconsistente ?? false,
      observacion: h.observacion ?? null,
    }));

    return {
      id: episodioId,
      pacienteId: pacientes[i % pacientes.length].id,
      especialidad: plantilla.especialidad,
      establecimiento: ESTABLECIMIENTOS[i % ESTABLECIMIENTOS.length],
      fechaIngreso: fechaRelativa(hoy, -plantilla.diasIngreso),
      fechaUltimoMovimiento: fechaRelativa(hoy, -plantilla.diasUltimoMovimiento),
      esGes: plantilla.esGes,
      plazoGesDias: plantilla.plazoGesDias,
      hitos,
    };
  });

  const propuestas: Propuesta[] = [
    ...PROPUESTAS_PENDIENTES.map((p, i) => ({
      id: `prop-${i + 1}`,
      episodioId: episodios[p.indice].id,
      agente: "contralor" as const,
      motivo: p.motivo,
      accionPropuesta: p.accion,
      accionAprobada: null,
      estado: "pendiente" as const,
      resolutor: null,
      fechaResolucion: null,
      nota: null,
    })),
    ...PROPUESTAS_RESUELTAS.map((p, i) => ({
      id: `prop-r-${i + 1}`,
      episodioId: episodios[p.indice].id,
      agente: "contralor" as const,
      motivo: p.motivo,
      accionPropuesta: p.accion,
      accionAprobada: p.accionAprobada,
      estado: p.estado,
      resolutor: "Gestora de lista de espera",
      fechaResolucion: fechaRelativa(hoy, -p.diasAtras),
      nota: p.nota,
    })),
  ];

  const fuentes: Fuente[] = FUENTES_SEED.map((f) => ({ ...f, id: `fue-${f.nombre}` }));

  const incidencias: Incidencia[] = INCIDENCIAS_SEED.map((inc, i) => ({
    id: `inc-${i + 1}`,
    fuenteId: `fue-${inc.fuente}`,
    episodioId: episodios[inc.indice].id,
    motivo: inc.motivo,
    estado: "abierta" as const,
  }));

  return { pacientes, episodios, propuestas, fuentes, incidencias };
}
```

- [ ] **Step 5: Correr el test y verificar que pasa**

Run: `npm test -- seed`
Expected: PASS, 9 tests. Si falla el caso de los tres niveles de riesgo, ajustar `diasIngreso` / `diasUltimoMovimiento` de las plantillas — no el test.

- [ ] **Step 6: Implementar el store**

Crear `src/lib/store/store.ts`. El singleton cuelga de `globalThis` porque el HMR de Next recarga los módulos y un `let` de módulo perdería las mutaciones entre peticiones.

```ts
import { crearSeed, type DatosSeed } from "@/lib/data/seed";
import { hoyServidor } from "@/lib/fecha";

export interface Store extends DatosSeed {
  /** Fecha con la que se generó el seed; las pantallas la usan como «hoy». */
  creadoEn: Date;
}

const CLAVE = Symbol.for("talacea.store");

type Contenedor = typeof globalThis & { [CLAVE]?: Store };

export function obtenerStore(): Store {
  const contenedor = globalThis as Contenedor;
  if (!contenedor[CLAVE]) {
    const hoy = hoyServidor();
    contenedor[CLAVE] = { ...crearSeed(hoy), creadoEn: hoy };
  }
  return contenedor[CLAVE];
}

/** Restablece el store al seed. Pensado para los tests. */
export function reiniciarStore(hoy: Date): void {
  (globalThis as Contenedor)[CLAVE] = { ...crearSeed(hoy), creadoEn: hoy };
}
```

- [ ] **Step 7: Verificar que compila y que la suite sigue verde**

Run: `npx tsc --noEmit && npm test`
Expected: sin errores de tipos; 35 tests en 5 archivos.

- [ ] **Step 8: Commit**

```bash
git add src/lib
git commit -m "feat: agregar seed determinista y store en memoria"
```

---

### Task 5: Consultas y mutaciones del store

**Files:**
- Create: `src/lib/store/consultas.ts`, `src/lib/store/consultas.test.ts`
- Create: `src/lib/store/mutaciones.ts`, `src/lib/store/mutaciones.test.ts`

**Interfaces:**
- Consumes: `obtenerStore`, `reiniciarStore`; dominio completo.
- Produces:
  - `obtenerMetricas(): Metricas` con `{ enEspera, fueraDePlazo, sinMovimiento, trazabilidadOk, flujoMensual }`
  - `obtenerCola(filtros: FiltrosCola): ItemCola[]` con `ItemCola = { episodio, paciente, riesgo, diasEspera, ges, propuesta }`
  - `obtenerListas(especialidad?: string): { especialidades: ResumenEspecialidad[]; items: ItemCola[] }`
  - `obtenerPacientes(): ItemCola[]`
  - `obtenerDetallePaciente(pacienteId: string): DetallePaciente | null`
  - `obtenerFuentes(): { fuentes: FuenteConIncidencias[] }`
  - `obtenerAprobaciones(): PropuestaResuelta[]`
  - `contarPendientes(): number`
  - `resolverPropuesta(id, entrada): Propuesta | null`
  - `resolverIncidencia(id): Incidencia | null`

- [ ] **Step 1: Escribir el test de consultas que falla**

Crear `src/lib/store/consultas.test.ts`:

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { reiniciarStore } from "./store";
import {
  contarPendientes,
  obtenerCola,
  obtenerDetallePaciente,
  obtenerFuentes,
  obtenerListas,
  obtenerMetricas,
} from "./consultas";

const HOY = new Date("2026-08-05T12:00:00Z");

beforeEach(() => reiniciarStore(HOY));

describe("obtenerMetricas", () => {
  it("cuenta todos los episodios en espera", () => {
    expect(obtenerMetricas().enEspera).toBe(12);
  });

  it("cuenta como fuera de plazo solo los GES vencidos", () => {
    expect(obtenerMetricas().fueraDePlazo).toBe(1);
  });

  it("expresa la trazabilidad como porcentaje entre 0 y 100", () => {
    const { trazabilidadOk } = obtenerMetricas();
    expect(trazabilidadOk).toBeGreaterThanOrEqual(0);
    expect(trazabilidadOk).toBeLessThanOrEqual(100);
  });

  it("entrega doce meses de flujo para el gráfico", () => {
    const { flujoMensual } = obtenerMetricas();
    expect(flujoMensual).toHaveLength(12);
    expect(flujoMensual[0]).toHaveProperty("ingresos");
    expect(flujoMensual[0]).toHaveProperty("egresos");
  });

  it("entrega doce meses distintos aunque hoy sea día 31", () => {
    // Restar meses sobre un día 29-31 desborda al mes siguiente: la serie
    // repetiría meses y saltearía otros. Con día 31 el bug es máximo.
    reiniciarStore(new Date("2026-03-31T12:00:00Z"));
    const meses = obtenerMetricas().flujoMensual.map((p) => p.mes);
    expect(new Set(meses).size).toBe(12);
  });
});

describe("obtenerCola", () => {
  it("solo trae episodios con propuesta pendiente", () => {
    const cola = obtenerCola({});
    expect(cola).toHaveLength(8);
    expect(cola.every((i) => i.propuesta.estado === "pendiente")).toBe(true);
  });

  it("ordena rojo antes que ámbar y ámbar antes que verde", () => {
    const riesgos = obtenerCola({}).map((i) => i.riesgo);
    const orden = { rojo: 0, ambar: 1, verde: 2 };
    const ordenados = [...riesgos].sort((a, b) => orden[a] - orden[b]);
    expect(riesgos).toEqual(ordenados);
  });

  it("filtra por riesgo", () => {
    const cola = obtenerCola({ riesgo: "rojo" });
    expect(cola.length).toBeGreaterThan(0);
    expect(cola.every((i) => i.riesgo === "rojo")).toBe(true);
  });

  it("adjunta el paciente de cada episodio", () => {
    expect(obtenerCola({})[0].paciente.nombre).toBeTruthy();
  });
});

describe("obtenerListas", () => {
  it("resume cada especialidad con su total y sus casos rojos", () => {
    const { especialidades } = obtenerListas();
    const trauma = especialidades.find((e) => e.nombre === "Traumatología")!;
    expect(trauma.total).toBe(2);
    expect(trauma.rojos).toBe(1);
  });

  it("filtra los items por especialidad", () => {
    const { items } = obtenerListas("Oftalmología");
    expect(items).toHaveLength(2);
    expect(items.every((i) => i.episodio.especialidad === "Oftalmología")).toBe(true);
  });
});

describe("obtenerDetallePaciente", () => {
  it("devuelve null para un paciente inexistente", () => {
    expect(obtenerDetallePaciente("pac-999")).toBeNull();
  });

  it("incluye la cobertura de fuentes del episodio", () => {
    const detalle = obtenerDetallePaciente("pac-1")!;
    expect(detalle.cobertura.filas).toHaveLength(5);
  });

  it("incluye los hitos ordenados por la ruta", () => {
    const detalle = obtenerDetallePaciente("pac-1")!;
    expect(detalle.cobertura.filas[0].tipo).toBe("derivacion");
  });

  it("informa los días sin movimiento del episodio", () => {
    const detalle = obtenerDetallePaciente("pac-1")!;
    expect(detalle.diasSinMovimiento).toBe(42);
  });
});

describe("obtenerFuentes", () => {
  it("adjunta a cada fuente sus incidencias abiertas", () => {
    const { fuentes } = obtenerFuentes();
    const pdf = fuentes.find((f) => f.nombre === "PDF")!;
    expect(pdf.incidencias).toHaveLength(2);
  });
});

describe("contarPendientes", () => {
  it("cuenta las propuestas sin resolver", () => {
    expect(contarPendientes()).toBe(8);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npm test -- consultas`
Expected: FAIL — no existe el módulo `./consultas`.

- [ ] **Step 3: Implementar las consultas**

Crear `src/lib/store/consultas.ts`:

```ts
import { coberturaFuentes, type Cobertura } from "@/lib/dominio/cobertura";
import { filtrarCola, type FiltrosCola } from "@/lib/dominio/cola";
import {
  clasificarRiesgo,
  diasEspera,
  diasSinMovimiento,
  estadoGes,
} from "@/lib/dominio/riesgo";
import type {
  Episodio,
  EstadoGes,
  Fuente,
  Incidencia,
  Paciente,
  Propuesta,
  Riesgo,
} from "@/lib/dominio/tipos";
import { obtenerStore } from "./store";

export interface ItemCola {
  episodio: Episodio;
  paciente: Paciente;
  riesgo: Riesgo;
  diasEspera: number;
  diasSinMovimiento: number;
  ges: EstadoGes;
  propuesta: Propuesta | null;
}

export interface PuntoFlujo {
  mes: string;
  ingresos: number;
  egresos: number;
}

export interface Metricas {
  enEspera: number;
  fueraDePlazo: number;
  sinMovimiento: number;
  trazabilidadOk: number;
  flujoMensual: PuntoFlujo[];
}

export interface ResumenEspecialidad {
  nombre: string;
  total: number;
  rojos: number;
}

export interface DetallePaciente {
  paciente: Paciente;
  episodio: Episodio;
  riesgo: Riesgo;
  diasEspera: number;
  diasSinMovimiento: number;
  ges: EstadoGes;
  cobertura: Cobertura;
  propuestas: Propuesta[];
}

export interface FuenteConIncidencias extends Fuente {
  incidencias: Incidencia[];
}

const ORDEN_RIESGO: Record<Riesgo, number> = { rojo: 0, ambar: 1, verde: 2 };

const MESES = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];

function construirItem(
  episodio: Episodio,
  pacientes: Paciente[],
  propuestas: Propuesta[],
  hoy: Date,
): ItemCola {
  return {
    episodio,
    paciente: pacientes.find((p) => p.id === episodio.pacienteId)!,
    riesgo: clasificarRiesgo(episodio, hoy),
    diasEspera: diasEspera(episodio, hoy),
    diasSinMovimiento: diasSinMovimiento(episodio, hoy),
    ges: estadoGes(episodio, hoy),
    propuesta:
      propuestas.find(
        (p) => p.episodioId === episodio.id && p.estado === "pendiente",
      ) ?? null,
  };
}

function ordenarPorRiesgo<T extends ItemCola>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const porRiesgo = ORDEN_RIESGO[a.riesgo] - ORDEN_RIESGO[b.riesgo];
    if (porRiesgo !== 0) return porRiesgo;
    // A igual riesgo, primero el que lleva más tiempo esperando.
    return b.diasEspera - a.diasEspera;
  });
}

function todosLosItems(): ItemCola[] {
  const { episodios, pacientes, propuestas, creadoEn } = obtenerStore();
  return episodios.map((e) => construirItem(e, pacientes, propuestas, creadoEn));
}

export function obtenerMetricas(): Metricas {
  const { episodios, creadoEn } = obtenerStore();
  const items = todosLosItems();

  const trazabilidades = episodios.map((e) => coberturaFuentes(e.hitos).porcentaje);
  const promedio =
    trazabilidades.reduce((suma, p) => suma + p, 0) / (trazabilidades.length || 1);

  // Flujo mensual derivado de las fechas del propio dataset: los ingresos son
  // episodios que entraron ese mes; los egresos, hitos de egreso registrados.
  const flujoMensual: PuntoFlujo[] = [];
  for (let atras = 11; atras >= 0; atras--) {
    // El día se fija en 1 antes de restar meses: con `setUTCMonth` sobre un día
    // 29-31 el mes destino desborda al siguiente y la serie repite y saltea meses.
    const fecha = new Date(
      Date.UTC(creadoEn.getUTCFullYear(), creadoEn.getUTCMonth() - atras, 1),
    );
    const clave = fecha.toISOString().slice(0, 7);

    flujoMensual.push({
      mes: MESES[fecha.getUTCMonth()],
      ingresos: episodios.filter((e) => e.fechaIngreso.startsWith(clave)).length,
      egresos: episodios.filter((e) =>
        e.hitos.some((h) => h.tipo === "egreso" && h.fecha?.startsWith(clave)),
      ).length,
    });
  }

  return {
    enEspera: episodios.length,
    fueraDePlazo: items.filter((i) => i.ges.aplica && i.ges.vencido).length,
    sinMovimiento: items.filter((i) => i.diasSinMovimiento > 30).length,
    trazabilidadOk: Math.round(promedio),
    flujoMensual,
  };
}

export function obtenerCola(filtros: FiltrosCola): ItemCola[] {
  const { creadoEn } = obtenerStore();
  const conPropuesta = todosLosItems().filter((i) => i.propuesta !== null);
  return ordenarPorRiesgo(filtrarCola(conPropuesta, filtros, creadoEn));
}

export function obtenerListas(especialidad?: string): {
  especialidades: ResumenEspecialidad[];
  items: ItemCola[];
} {
  const { creadoEn } = obtenerStore();
  const items = todosLosItems();

  const nombres = [...new Set(items.map((i) => i.episodio.especialidad))].sort();
  const especialidades = nombres.map((nombre) => {
    const delGrupo = items.filter((i) => i.episodio.especialidad === nombre);
    return {
      nombre,
      total: delGrupo.length,
      rojos: delGrupo.filter((i) => i.riesgo === "rojo").length,
    };
  });

  return {
    especialidades,
    items: ordenarPorRiesgo(filtrarCola(items, { especialidad }, creadoEn)),
  };
}

export function obtenerPacientes(): ItemCola[] {
  return ordenarPorRiesgo(todosLosItems());
}

export function obtenerDetallePaciente(pacienteId: string): DetallePaciente | null {
  const { pacientes, episodios, propuestas, creadoEn } = obtenerStore();

  const paciente = pacientes.find((p) => p.id === pacienteId);
  if (!paciente) return null;

  const episodio = episodios.find((e) => e.pacienteId === pacienteId);
  if (!episodio) return null;

  return {
    paciente,
    episodio,
    riesgo: clasificarRiesgo(episodio, creadoEn),
    diasEspera: diasEspera(episodio, creadoEn),
    diasSinMovimiento: diasSinMovimiento(episodio, creadoEn),
    ges: estadoGes(episodio, creadoEn),
    cobertura: coberturaFuentes(episodio.hitos),
    propuestas: propuestas.filter((p) => p.episodioId === episodio.id),
  };
}

export function obtenerFuentes(): { fuentes: FuenteConIncidencias[] } {
  const { fuentes, incidencias } = obtenerStore();
  return {
    fuentes: fuentes.map((f) => ({
      ...f,
      incidencias: incidencias.filter(
        (i) => i.fuenteId === f.id && i.estado === "abierta",
      ),
    })),
  };
}

export function obtenerAprobaciones(): Propuesta[] {
  const { propuestas } = obtenerStore();
  return propuestas
    .filter((p) => p.estado !== "pendiente")
    .sort((a, b) => (b.fechaResolucion ?? "").localeCompare(a.fechaResolucion ?? ""));
}

export function contarPendientes(): number {
  return obtenerStore().propuestas.filter((p) => p.estado === "pendiente").length;
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npm test -- consultas`
Expected: PASS, 15 tests.

- [ ] **Step 5: Escribir el test de mutaciones que falla**

Crear `src/lib/store/mutaciones.test.ts`:

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { reiniciarStore } from "./store";
import { contarPendientes, obtenerFuentes } from "./consultas";
import { resolverIncidencia, resolverPropuesta } from "./mutaciones";

const HOY = new Date("2026-08-05T12:00:00Z");

beforeEach(() => reiniciarStore(HOY));

describe("resolverPropuesta", () => {
  it("aprueba conservando la acción propuesta por el agente", () => {
    const resultado = resolverPropuesta("prop-1", { estado: "aprobada" })!;
    expect(resultado.estado).toBe("aprobada");
    expect(resultado.accionAprobada).toBe(resultado.accionPropuesta);
  });

  it("guarda la acción editada sin perder la original", () => {
    const resultado = resolverPropuesta("prop-1", {
      estado: "aprobada",
      accion: "Agendar en Hospital Regional",
    })!;
    expect(resultado.accionAprobada).toBe("Agendar en Hospital Regional");
    expect(resultado.accionPropuesta).toContain("Hospital B");
  });

  it("al rechazar no deja acción aprobada", () => {
    const resultado = resolverPropuesta("prop-2", {
      estado: "rechazada",
      nota: "Ya se resolvió por teléfono",
    })!;
    expect(resultado.accionAprobada).toBeNull();
    expect(resultado.nota).toBe("Ya se resolvió por teléfono");
  });

  it("descuenta la propuesta de las pendientes", () => {
    const antes = contarPendientes();
    resolverPropuesta("prop-1", { estado: "aprobada" });
    expect(contarPendientes()).toBe(antes - 1);
  });

  it("devuelve null si la propuesta no existe", () => {
    expect(resolverPropuesta("prop-999", { estado: "aprobada" })).toBeNull();
  });

  it("devuelve null si la propuesta ya estaba resuelta", () => {
    resolverPropuesta("prop-1", { estado: "aprobada" });
    expect(resolverPropuesta("prop-1", { estado: "rechazada" })).toBeNull();
  });
});

describe("resolverIncidencia", () => {
  it("marca la incidencia como resuelta y la saca de la fuente", () => {
    const antes = obtenerFuentes().fuentes.find((f) => f.nombre === "PDF")!;
    resolverIncidencia(antes.incidencias[0].id);
    const despues = obtenerFuentes().fuentes.find((f) => f.nombre === "PDF")!;
    expect(despues.incidencias).toHaveLength(antes.incidencias.length - 1);
  });

  it("devuelve null si la incidencia no existe", () => {
    expect(resolverIncidencia("inc-999")).toBeNull();
  });
});
```

- [ ] **Step 6: Correr el test y verificar que falla**

Run: `npm test -- mutaciones`
Expected: FAIL — no existe el módulo `./mutaciones`.

- [ ] **Step 7: Implementar las mutaciones**

Crear `src/lib/store/mutaciones.ts`:

```ts
import type { Incidencia, Propuesta } from "@/lib/dominio/tipos";
import { obtenerStore } from "./store";

export interface EntradaResolucion {
  estado: "aprobada" | "rechazada";
  /** Acción editada por la persona. Si falta, se aprueba la del agente. */
  accion?: string;
  nota?: string;
}

/** Quién resuelve. En un sistema real vendría de la sesión autenticada. */
const RESOLUTOR = "Gestora de lista de espera";

/**
 * Resuelve una propuesta pendiente. Devuelve `null` si no existe o si ya
 * estaba resuelta: una propuesta no se resuelve dos veces.
 */
export function resolverPropuesta(
  id: string,
  entrada: EntradaResolucion,
): Propuesta | null {
  const store = obtenerStore();
  const propuesta = store.propuestas.find((p) => p.id === id);

  if (!propuesta || propuesta.estado !== "pendiente") return null;

  propuesta.estado = entrada.estado;
  propuesta.accionAprobada =
    entrada.estado === "aprobada"
      ? (entrada.accion ?? propuesta.accionPropuesta)
      : null;
  propuesta.nota = entrada.nota ?? null;
  propuesta.resolutor = RESOLUTOR;
  propuesta.fechaResolucion = store.creadoEn.toISOString().slice(0, 10);

  return propuesta;
}

export function resolverIncidencia(id: string): Incidencia | null {
  const store = obtenerStore();
  const incidencia = store.incidencias.find((i) => i.id === id);

  if (!incidencia || incidencia.estado !== "abierta") return null;

  incidencia.estado = "resuelta";
  return incidencia;
}
```

- [ ] **Step 8: Correr toda la suite**

Run: `npm test`
Expected: PASS, 58 tests en 7 archivos.

- [ ] **Step 9: Commit**

```bash
git add src/lib/store
git commit -m "feat: agregar consultas y mutaciones sobre el store"
```

---

### Task 6: Route handlers

**Files:**
- Create: `src/app/api/metricas/route.ts`, `src/app/api/cola/route.ts`, `src/app/api/listas/route.ts`, `src/app/api/pacientes/route.ts`, `src/app/api/pacientes/[id]/route.ts`, `src/app/api/fuentes/route.ts`, `src/app/api/propuestas/[id]/route.ts`, `src/app/api/incidencias/[id]/route.ts`
- Create: `src/lib/api/esquemas.ts`
- Create: `src/app/api/propuestas/propuestas.test.ts`

**Interfaces:**
- Consumes: todas las consultas y mutaciones de la Task 5.
- Produces: los endpoints del spec. Formato de error uniforme: `{ error: string }` con status 400 (validación), 404 (no existe) o 409 (ya resuelta).

- [ ] **Step 1: Definir los esquemas de validación**

Crear `src/lib/api/esquemas.ts`:

```ts
import { z } from "zod";

export const esquemaRiesgo = z.enum(["rojo", "ambar", "verde"]);

export const esquemaResolucion = z.object({
  estado: z.enum(["aprobada", "rechazada"]),
  accion: z.string().trim().min(1).max(300).optional(),
  nota: z.string().trim().max(500).optional(),
});

export const esquemaIncidencia = z.object({
  estado: z.literal("resuelta"),
});

/** Respuesta de error uniforme para todos los handlers. */
export function error(mensaje: string, status: number): Response {
  return Response.json({ error: mensaje }, { status });
}
```

- [ ] **Step 2: Escribir el test de los handlers que falla**

Crear `src/app/api/propuestas/propuestas.test.ts`. Los route handlers se invocan directamente como funciones, sin levantar servidor.

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { reiniciarStore } from "@/lib/store/store";
import { PATCH } from "./[id]/route";

const HOY = new Date("2026-08-05T12:00:00Z");

beforeEach(() => reiniciarStore(HOY));

function peticion(cuerpo: unknown): Request {
  return new Request("http://localhost/api/propuestas/prop-1", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
}

describe("PATCH /api/propuestas/[id]", () => {
  it("aprueba y devuelve la propuesta resuelta", async () => {
    const res = await PATCH(peticion({ estado: "aprobada" }), {
      params: Promise.resolve({ id: "prop-1" }),
    });
    expect(res.status).toBe(200);
    const cuerpo = await res.json();
    expect(cuerpo.estado).toBe("aprobada");
    expect(cuerpo.accionAprobada).toBe(cuerpo.accionPropuesta);
  });

  it("rechaza un estado que no existe con 400", async () => {
    const res = await PATCH(peticion({ estado: "quizas" }), {
      params: Promise.resolve({ id: "prop-1" }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBeTruthy();
  });

  it("rechaza un cuerpo que no es JSON con 400", async () => {
    const req = new Request("http://localhost/api/propuestas/prop-1", {
      method: "PATCH",
      body: "no soy json",
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: "prop-1" }) });
    expect(res.status).toBe(400);
  });

  it("devuelve 404 si la propuesta no existe", async () => {
    const res = await PATCH(peticion({ estado: "aprobada" }), {
      params: Promise.resolve({ id: "prop-999" }),
    });
    expect(res.status).toBe(404);
  });

  it("devuelve 409 si la propuesta ya estaba resuelta", async () => {
    const params = { params: Promise.resolve({ id: "prop-1" }) };
    await PATCH(peticion({ estado: "aprobada" }), params);
    const res = await PATCH(peticion({ estado: "rechazada" }), {
      params: Promise.resolve({ id: "prop-1" }),
    });
    expect(res.status).toBe(409);
  });
});
```

- [ ] **Step 3: Correr el test y verificar que falla**

Run: `npm test -- propuestas`
Expected: FAIL — no existe `./[id]/route`.

- [ ] **Step 4: Implementar el handler de propuestas**

Crear `src/app/api/propuestas/[id]/route.ts`. La distinción entre 404 y 409 no la puede hacer `resolverPropuesta` (devuelve `null` en ambos casos), así que el handler consulta el store para diferenciarlos.

```ts
import { esquemaResolucion, error } from "@/lib/api/esquemas";
import { resolverPropuesta } from "@/lib/store/mutaciones";
import { obtenerStore } from "@/lib/store/store";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return error("El cuerpo de la petición no es JSON válido", 400);
  }

  const validado = esquemaResolucion.safeParse(cuerpo);
  if (!validado.success) {
    return error("Datos de resolución inválidos", 400);
  }

  const propuesta = resolverPropuesta(id, validado.data);
  if (!propuesta) {
    const existe = obtenerStore().propuestas.some((p) => p.id === id);
    return existe
      ? error("La propuesta ya fue resuelta", 409)
      : error("La propuesta no existe", 404);
  }

  return Response.json(propuesta);
}
```

- [ ] **Step 5: Correr el test y verificar que pasa**

Run: `npm test -- propuestas`
Expected: PASS, 5 tests.

- [ ] **Step 6: Implementar el handler de incidencias**

Crear `src/app/api/incidencias/[id]/route.ts`:

```ts
import { esquemaIncidencia, error } from "@/lib/api/esquemas";
import { resolverIncidencia } from "@/lib/store/mutaciones";
import { obtenerStore } from "@/lib/store/store";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return error("El cuerpo de la petición no es JSON válido", 400);
  }

  if (!esquemaIncidencia.safeParse(cuerpo).success) {
    return error("Datos de incidencia inválidos", 400);
  }

  const incidencia = resolverIncidencia(id);
  if (!incidencia) {
    const existe = obtenerStore().incidencias.some((i) => i.id === id);
    return existe
      ? error("La incidencia ya fue resuelta", 409)
      : error("La incidencia no existe", 404);
  }

  return Response.json(incidencia);
}
```

- [ ] **Step 7: Implementar los handlers de lectura**

Crear `src/app/api/metricas/route.ts`:

```ts
import { obtenerMetricas } from "@/lib/store/consultas";

export async function GET() {
  return Response.json(obtenerMetricas());
}
```

Crear `src/app/api/cola/route.ts`:

```ts
import { esquemaRiesgo, error } from "@/lib/api/esquemas";
import { obtenerCola } from "@/lib/store/consultas";

export async function GET(request: Request) {
  const parametro = new URL(request.url).searchParams.get("riesgo");

  if (parametro === null) return Response.json(obtenerCola({}));

  const riesgo = esquemaRiesgo.safeParse(parametro);
  if (!riesgo.success) return error("Riesgo inválido", 400);

  return Response.json(obtenerCola({ riesgo: riesgo.data }));
}
```

Crear `src/app/api/listas/route.ts`:

```ts
import { obtenerListas } from "@/lib/store/consultas";

export async function GET(request: Request) {
  const especialidad = new URL(request.url).searchParams.get("especialidad");
  return Response.json(obtenerListas(especialidad ?? undefined));
}
```

Crear `src/app/api/pacientes/route.ts`:

```ts
import { obtenerPacientes } from "@/lib/store/consultas";

export async function GET() {
  return Response.json(obtenerPacientes());
}
```

Crear `src/app/api/pacientes/[id]/route.ts`:

```ts
import { error } from "@/lib/api/esquemas";
import { obtenerDetallePaciente } from "@/lib/store/consultas";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const detalle = obtenerDetallePaciente(id);

  if (!detalle) return error("El paciente no existe", 404);

  return Response.json(detalle);
}
```

Crear `src/app/api/fuentes/route.ts`:

```ts
import { obtenerFuentes } from "@/lib/store/consultas";

export async function GET() {
  return Response.json(obtenerFuentes());
}
```

- [ ] **Step 8: Verificar tipos y suite completa**

Run: `npx tsc --noEmit && npm test`
Expected: sin errores; 63 tests en 8 archivos.

- [ ] **Step 9: Commit**

```bash
git add src/app/api src/lib/api
git commit -m "feat: agregar route handlers de lectura y resolución"
```

---

### Task 7: Primitivos de interfaz

**Files:**
- Create: `src/components/ui/semaforo.tsx`, `src/components/ui/chip.tsx`, `src/components/ui/boton.tsx`, `src/components/ui/tarjeta.tsx`, `src/components/ui/tabla.tsx`
- Create: `src/components/ui/semaforo.test.tsx`

**Interfaces:**
- Consumes: `Riesgo` de `tipos.ts`.
- Produces: `<Semaforo riesgo tamano? />`, `<Chip tono? >`, `<Boton tono? onClick? type? disabled? >`, `<Tarjeta titulo? acento? >`, `<Tabla columnas>` + `<Fila>` + `<Celda>`.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/components/ui/semaforo.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Semaforo } from "./semaforo";

describe("Semaforo", () => {
  it("expone el nivel de riesgo como texto accesible", () => {
    render(<Semaforo riesgo="rojo" />);
    expect(screen.getByRole("img", { name: /riesgo rojo/i })).toBeInTheDocument();
  });

  it("usa un color distinto por nivel", () => {
    const { rerender } = render(<Semaforo riesgo="rojo" />);
    const rojo = screen.getByRole("img").className;
    rerender(<Semaforo riesgo="verde" />);
    expect(screen.getByRole("img").className).not.toBe(rojo);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npm test -- semaforo`
Expected: FAIL — no existe `./semaforo`.

- [ ] **Step 3: Implementar el semáforo**

Crear `src/components/ui/semaforo.tsx`. El punto de color nunca es el único portador de la información: lleva siempre etiqueta accesible.

```tsx
import type { Riesgo } from "@/lib/dominio/tipos";

const COLOR: Record<Riesgo, string> = {
  rojo: "bg-rojo",
  ambar: "bg-ambar",
  verde: "bg-verde",
};

export const ETIQUETA_RIESGO: Record<Riesgo, string> = {
  rojo: "Riesgo rojo",
  ambar: "Riesgo ámbar",
  verde: "Riesgo verde",
};

export function Semaforo({
  riesgo,
  tamano = "normal",
}: {
  riesgo: Riesgo;
  tamano?: "normal" | "grande";
}) {
  const lado = tamano === "grande" ? "h-3.5 w-3.5" : "h-2.5 w-2.5";
  return (
    <span
      role="img"
      aria-label={ETIQUETA_RIESGO[riesgo]}
      className={`inline-block shrink-0 rounded-full ${lado} ${COLOR[riesgo]}`}
    />
  );
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npm test -- semaforo`
Expected: PASS, 2 tests.

- [ ] **Step 5: Implementar el resto de los primitivos**

Crear `src/components/ui/chip.tsx`:

```tsx
import type { ReactNode } from "react";

const TONO = {
  neutro: "border-tinta/40 text-tinta/70",
  agente: "border-agente text-agente",
  rojo: "border-rojo text-rojo",
  ambar: "border-ambar text-ambar",
  verde: "border-verde text-verde",
} as const;

export function Chip({
  children,
  tono = "neutro",
}: {
  children: ReactNode;
  tono?: keyof typeof TONO;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs whitespace-nowrap ${TONO[tono]}`}
    >
      {children}
    </span>
  );
}
```

Crear `src/components/ui/boton.tsx`:

```tsx
"use client";

import type { ButtonHTMLAttributes } from "react";

const TONO = {
  neutro: "border-tinta/40 text-tinta hover:bg-tinta/5",
  agente: "border-agente text-agente hover:bg-agente-fondo",
  rojo: "border-rojo text-rojo hover:bg-rojo/5",
} as const;

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  tono?: keyof typeof TONO;
}

export function Boton({ tono = "neutro", className = "", ...props }: Props) {
  return (
    <button
      {...props}
      className={`rounded border px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${TONO[tono]} ${className}`}
    />
  );
}
```

Crear `src/components/ui/tarjeta.tsx`:

```tsx
import type { ReactNode } from "react";
import type { Riesgo } from "@/lib/dominio/tipos";

const ACENTO: Record<Riesgo, string> = {
  rojo: "border-l-4 border-l-rojo",
  ambar: "border-l-4 border-l-ambar",
  verde: "border-l-4 border-l-verde",
};

export function Tarjeta({
  children,
  titulo,
  acento,
  className = "",
}: {
  children: ReactNode;
  titulo?: ReactNode;
  acento?: Riesgo;
  className?: string;
}) {
  return (
    <section
      className={`rounded-lg border border-borde bg-superficie ${acento ? ACENTO[acento] : ""} ${className}`}
    >
      {titulo && (
        <header className="border-b border-borde px-4 py-2 text-xs font-semibold tracking-wide uppercase">
          {titulo}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}
```

Crear `src/components/ui/tabla.tsx`:

```tsx
import type { ReactNode } from "react";

export function Tabla({
  encabezados,
  children,
}: {
  encabezados: string[];
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-tinta text-left">
            {encabezados.map((e) => (
              <th
                key={e}
                className="px-2 py-1.5 text-xs font-semibold tracking-wide uppercase opacity-60"
              >
                {e}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Fila({
  children,
  destacada = false,
}: {
  children: ReactNode;
  destacada?: boolean;
}) {
  return (
    <tr className={`border-b border-borde ${destacada ? "bg-rojo/5" : ""}`}>
      {children}
    </tr>
  );
}

export function Celda({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <td className={`px-2 py-2 align-middle ${className}`}>{children}</td>;
}
```

- [ ] **Step 6: Verificar tipos y suite**

Run: `npx tsc --noEmit && npm test`
Expected: sin errores; 65 tests.

- [ ] **Step 7: Commit**

```bash
git add src/components/ui
git commit -m "feat: agregar primitivos de interfaz"
```

---

### Task 8: Shell de navegación

**Files:**
- Create: `src/components/sidebar-nav.tsx`, `src/components/sidebar-nav.test.tsx`
- Modify: `src/app/layout.tsx`
- Create: `src/app/error.tsx`, `src/app/not-found.tsx`

**Interfaces:**
- Consumes: `contarPendientes()` de consultas.
- Produces: `<SidebarNav pendientes />` — Client Component que marca el enlace activo con `usePathname`. El layout queda listo para que todas las pantallas siguientes solo exporten su `page.tsx`.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/components/sidebar-nav.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SidebarNav } from "./sidebar-nav";

vi.mock("next/navigation", () => ({ usePathname: () => "/cola" }));

describe("SidebarNav", () => {
  it("agrupa los enlaces como en el wireframe", () => {
    render(<SidebarNav pendientes={8} />);
    expect(screen.getByText("Agentes")).toBeInTheDocument();
    expect(screen.getByText("Gestión")).toBeInTheDocument();
  });

  it("muestra el contador de aprobaciones pendientes", () => {
    render(<SidebarNav pendientes={8} />);
    expect(screen.getByRole("link", { name: /aprobaciones \(8\)/i })).toBeInTheDocument();
  });

  it("marca la ruta activa", () => {
    render(<SidebarNav pendientes={8} />);
    const activo = screen.getByRole("link", { name: /mi cola/i });
    expect(activo).toHaveAttribute("aria-current", "page");
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npm test -- sidebar`
Expected: FAIL — no existe `./sidebar-nav`.

- [ ] **Step 3: Implementar el sidebar**

Crear `src/components/sidebar-nav.tsx`. Los tres grupos son los del wireframe 1a.

```tsx
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

interface Enlace {
  href: string;
  etiqueta: string;
}

const GRUPOS: Array<{ titulo: string | null; enlaces: Enlace[] }> = [
  {
    titulo: null,
    enlaces: [
      { href: "/", etiqueta: "Dashboard" },
      { href: "/cola", etiqueta: "Mi cola" },
      { href: "/listas", etiqueta: "Listas de espera" },
      { href: "/pacientes", etiqueta: "Pacientes" },
    ],
  },
  {
    titulo: "Agentes",
    enlaces: [
      { href: "/agentes/recolector", etiqueta: "Recolector · fuentes" },
      { href: "/agentes/contralor", etiqueta: "Contralor · alertas" },
      { href: "/aprobaciones", etiqueta: "Aprobaciones" },
    ],
  },
  {
    titulo: "Gestión",
    enlaces: [
      { href: "/reportes", etiqueta: "Reportes GES" },
      { href: "/reglas", etiqueta: "Reglas de priorización" },
    ],
  },
];

export function SidebarNav({ pendientes }: { pendientes: number }) {
  const ruta = usePathname();

  return (
    <nav className="flex w-56 shrink-0 flex-col gap-1 border-r border-tinta p-4">
      <p className="mb-4 text-base font-semibold">Red Asistencial</p>

      {GRUPOS.map((grupo) => (
        <div key={grupo.titulo ?? "principal"} className="mb-3">
          {grupo.titulo && (
            <p className="mb-1 text-xs tracking-wide uppercase opacity-50">
              {grupo.titulo}
            </p>
          )}
          {grupo.enlaces.map((enlace) => {
            // Se compara contra el segmento completo: `startsWith` a secas haría
            // que /reportes-anexo marcara activo el enlace de /reportes.
            const activo =
              enlace.href === "/"
                ? ruta === "/"
                : ruta === enlace.href || ruta.startsWith(`${enlace.href}/`);
            const etiqueta =
              enlace.href === "/aprobaciones"
                ? `${enlace.etiqueta} (${pendientes})`
                : enlace.etiqueta;

            return (
              <Link
                key={enlace.href}
                href={enlace.href}
                aria-current={activo ? "page" : undefined}
                className={`block rounded px-2 py-1 text-sm ${
                  activo ? "bg-tinta text-papel" : "hover:bg-tinta/5"
                }`}
              >
                {etiqueta}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npm test -- sidebar`
Expected: PASS, 3 tests.

- [ ] **Step 5: Montar el layout**

Reemplazar `src/app/layout.tsx`:

```tsx
import type { Metadata } from "next";
import { SidebarNav } from "@/components/sidebar-nav";
import { contarPendientes } from "@/lib/store/consultas";
import "./globals.css";

export const metadata: Metadata = {
  title: "Red Asistencial · gestión de listas de espera",
  description: "Plataforma de gestión y trazabilidad de listas de espera",
};

// El store vive en memoria y muta entre peticiones: nunca se cachea.
export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-CL">
      <body className="flex min-h-screen">
        <SidebarNav pendientes={contarPendientes()} />
        <main className="min-w-0 flex-1 p-6">{children}</main>
      </body>
    </html>
  );
}
```

- [ ] **Step 6: Agregar las pantallas de error**

Crear `src/app/error.tsx`:

```tsx
"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="mb-2 text-xl font-semibold">Algo falló al cargar la pantalla</h1>
      <p className="mb-6 text-sm opacity-70">
        El error quedó registrado. Se puede reintentar sin perder el trabajo hecho.
      </p>
      <button
        onClick={reset}
        className="rounded border border-tinta px-3 py-1.5 text-sm"
      >
        Reintentar
      </button>
    </div>
  );
}
```

Crear `src/app/not-found.tsx`:

```tsx
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="mb-2 text-xl font-semibold">Esta página no existe</h1>
      <Link href="/" className="text-sm underline">
        Volver al dashboard
      </Link>
    </div>
  );
}
```

- [ ] **Step 7: Verificar en el navegador**

Run: `npm run dev` y abrir `http://localhost:3000`
Expected: el sidebar se ve con los tres grupos y el contador «Aprobaciones (8)». La página principal todavía es la de `create-next-app`; se reemplaza en la Task 9.

- [ ] **Step 8: Commit**

```bash
git add src/app src/components
git commit -m "feat: agregar shell de navegación y pantallas de error"
```

---

### Task 9: Dashboard (dirección 1a)

**Files:**
- Create: `src/components/kpi-card.tsx`
- Create: `src/components/grafico-flujo.tsx`, `src/components/grafico-flujo.test.tsx`
- Create: `src/components/fila-episodio.tsx`
- Modify: `src/app/page.tsx` (reemplazo completo)

**Interfaces:**
- Consumes: `obtenerMetricas()`, `obtenerPacientes()`, `ItemCola`, `PuntoFlujo`; primitivos de la Task 7.
- Produces: `<KpiCard etiqueta valor tono? />`, `<GraficoFlujo puntos />`, `<FilaEpisodio item />`.

**Nota de color, ya validada — no volver a elegir estos valores.** Las dos series del gráfico usan `#2b5fd9` (ingresos) y `#a8571b` (egresos). El par pasó los seis checks del validador de paletas sobre la superficie `#faf9f6`: banda de luminosidad, piso de croma, separación CVD (ΔE 28.5 protan / 24.4 tritan), piso de visión normal (ΔE 31.1) y contraste. **Deliberadamente no** se usan el rojo, el ámbar ni el verde del semáforo: esos colores están reservados para estado clínico y reutilizarlos en el gráfico haría leer una serie como una alerta.

- [ ] **Step 1: Implementar la tarjeta de KPI**

Crear `src/components/kpi-card.tsx`. Es un stat tile, no un gráfico: la cifra manda y no lleva decoración.

```tsx
export function KpiCard({
  etiqueta,
  valor,
  detalle,
  alerta = false,
}: {
  etiqueta: string;
  valor: string;
  detalle?: string;
  alerta?: boolean;
}) {
  return (
    <div className="rounded-lg border border-borde bg-superficie p-3">
      <p className="text-xs tracking-wide uppercase opacity-60">{etiqueta}</p>
      <p className={`mt-1 text-2xl font-semibold ${alerta ? "text-rojo" : ""}`}>
        {valor}
      </p>
      {detalle && <p className="mt-0.5 text-xs opacity-60">{detalle}</p>}
    </div>
  );
}
```

- [ ] **Step 2: Escribir el test del gráfico que falla**

Crear `src/components/grafico-flujo.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GraficoFlujo } from "./grafico-flujo";

const PUNTOS = [
  { mes: "ene", ingresos: 10, egresos: 4 },
  { mes: "feb", ingresos: 14, egresos: 9 },
  { mes: "mar", ingresos: 8, egresos: 11 },
];

describe("GraficoFlujo", () => {
  it("nombra ambas series en la leyenda y al final de cada línea", () => {
    render(<GraficoFlujo puntos={PUNTOS} />);
    // El nombre aparece varias veces a propósito: leyenda, etiqueta directa al
    // final de la línea y tabla alternativa. La identidad de una serie nunca
    // depende solo del color, así que se afirma la repetición, no la unicidad.
    expect(screen.getAllByText("Ingresos").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Egresos").length).toBeGreaterThanOrEqual(2);
  });

  it("describe el gráfico para lectores de pantalla", () => {
    render(<GraficoFlujo puntos={PUNTOS} />);
    expect(screen.getByRole("img", { name: /ingresos y egresos/i })).toBeInTheDocument();
  });

  it("ofrece los datos como tabla alternativa", () => {
    render(<GraficoFlujo puntos={PUNTOS} />);
    const tabla = screen.getByRole("table", { name: /ingresos y egresos/i });
    expect(tabla).toBeInTheDocument();
    expect(screen.getAllByRole("row")).toHaveLength(4); // encabezado + 3 meses
  });

  it("no se cae con un solo punto", () => {
    render(<GraficoFlujo puntos={[{ mes: "ene", ingresos: 3, egresos: 1 }]} />);
    expect(screen.getByRole("img")).toBeInTheDocument();
  });

  it("no se cae cuando todos los valores son cero", () => {
    render(
      <GraficoFlujo
        puntos={[
          { mes: "ene", ingresos: 0, egresos: 0 },
          { mes: "feb", ingresos: 0, egresos: 0 },
        ]}
      />,
    );
    expect(screen.getByRole("img")).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Correr el test y verificar que falla**

Run: `npm test -- grafico`
Expected: FAIL — no existe `./grafico-flujo`.

- [ ] **Step 4: Implementar el gráfico**

Crear `src/components/grafico-flujo.tsx`. Un solo eje y para ambas series (nunca dos escalas), líneas de 2px, grid recesivo, etiqueta directa al final de cada línea además de la leyenda, y crosshair con tooltip al pasar el cursor.

```tsx
"use client";

import { useState } from "react";
import type { PuntoFlujo } from "@/lib/store/consultas";

const INGRESOS = "#2b5fd9";
const EGRESOS = "#a8571b";

const ANCHO = 640;
const ALTO = 200;
const M = { arriba: 16, derecha: 64, abajo: 26, izquierda: 34 };

const AREA_ANCHO = ANCHO - M.izquierda - M.derecha;
const AREA_ALTO = ALTO - M.arriba - M.abajo;

export function GraficoFlujo({ puntos }: { puntos: PuntoFlujo[] }) {
  const [activo, setActivo] = useState<number | null>(null);

  const maximo = Math.max(1, ...puntos.flatMap((p) => [p.ingresos, p.egresos]));
  const paso = puntos.length > 1 ? AREA_ANCHO / (puntos.length - 1) : 0;

  const x = (i: number) =>
    puntos.length > 1 ? M.izquierda + i * paso : M.izquierda + AREA_ANCHO / 2;
  const y = (valor: number) => M.arriba + AREA_ALTO - (valor / maximo) * AREA_ALTO;

  const ruta = (clave: "ingresos" | "egresos") =>
    puntos.map((p, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(p[clave])}`).join(" ");

  const marcasY = [0, Math.round(maximo / 2), maximo];
  const punto = activo === null ? null : puntos[activo];

  return (
    <figure className="relative">
      <figcaption className="mb-2 flex items-center gap-4 text-xs">
        <span className="font-semibold">Ingresos y egresos por mes</span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4" style={{ background: INGRESOS }} />
          Ingresos
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-4" style={{ background: EGRESOS }} />
          Egresos
        </span>
      </figcaption>

      <svg
        viewBox={`0 0 ${ANCHO} ${ALTO}`}
        className="w-full"
        role="img"
        aria-label="Ingresos y egresos de la lista de espera por mes"
      >
        {marcasY.map((valor) => (
          <g key={valor}>
            <line
              x1={M.izquierda}
              x2={ANCHO - M.derecha}
              y1={y(valor)}
              y2={y(valor)}
              stroke="currentColor"
              strokeWidth={1}
              opacity={0.12}
            />
            <text
              x={M.izquierda - 6}
              y={y(valor) + 3}
              textAnchor="end"
              fontSize={9}
              fill="currentColor"
              opacity={0.5}
            >
              {valor}
            </text>
          </g>
        ))}

        {puntos.map((p, i) => (
          <text
            key={p.mes + i}
            x={x(i)}
            y={ALTO - 8}
            textAnchor="middle"
            fontSize={9}
            fill="currentColor"
            opacity={0.5}
          >
            {p.mes}
          </text>
        ))}

        {activo !== null && (
          <line
            x1={x(activo)}
            x2={x(activo)}
            y1={M.arriba}
            y2={M.arriba + AREA_ALTO}
            stroke="currentColor"
            strokeWidth={1}
            opacity={0.3}
          />
        )}

        <path d={ruta("ingresos")} fill="none" stroke={INGRESOS} strokeWidth={2} />
        <path d={ruta("egresos")} fill="none" stroke={EGRESOS} strokeWidth={2} />

        {activo !== null && punto && (
          <>
            <circle cx={x(activo)} cy={y(punto.ingresos)} r={4.5} fill={INGRESOS}
              stroke="var(--color-superficie)" strokeWidth={2} />
            <circle cx={x(activo)} cy={y(punto.egresos)} r={4.5} fill={EGRESOS}
              stroke="var(--color-superficie)" strokeWidth={2} />
          </>
        )}

        {/* Etiqueta directa al final de cada serie: la identidad no depende solo del color. */}
        {puntos.length > 0 && (
          <>
            <text x={ANCHO - M.derecha + 6} y={y(puntos.at(-1)!.ingresos) + 3}
              fontSize={10} fill={INGRESOS}>
              Ingresos
            </text>
            <text x={ANCHO - M.derecha + 6} y={y(puntos.at(-1)!.egresos) + 3}
              fontSize={10} fill={EGRESOS}>
              Egresos
            </text>
          </>
        )}

        {/* Zonas de captura del cursor, más anchas que las marcas. */}
        {puntos.map((p, i) => (
          <rect
            key={`hit-${p.mes}-${i}`}
            x={x(i) - (paso || AREA_ANCHO) / 2}
            y={M.arriba}
            width={paso || AREA_ANCHO}
            height={AREA_ALTO}
            fill="transparent"
            onMouseEnter={() => setActivo(i)}
            onMouseLeave={() => setActivo(null)}
          />
        ))}
      </svg>

      {activo !== null && punto && (
        <div
          className="pointer-events-none absolute top-6 rounded border border-borde bg-superficie px-2 py-1 text-xs shadow-sm"
          style={{ left: `${(x(activo) / ANCHO) * 100}%` }}
        >
          <p className="font-semibold">{punto.mes}</p>
          <p style={{ color: INGRESOS }}>Ingresos: {punto.ingresos}</p>
          <p style={{ color: EGRESOS }}>Egresos: {punto.egresos}</p>
        </div>
      )}

      <details className="mt-2 text-xs">
        <summary className="cursor-pointer opacity-60">Ver los datos como tabla</summary>
        <table className="mt-2 w-full text-left" aria-label="Ingresos y egresos por mes">
          <thead>
            <tr className="border-b border-borde">
              <th className="py-1 font-semibold">Mes</th>
              <th className="py-1 font-semibold">Ingresos</th>
              <th className="py-1 font-semibold">Egresos</th>
            </tr>
          </thead>
          <tbody>
            {puntos.map((p, i) => (
              <tr key={`${p.mes}-${i}`}>
                <td className="py-0.5">{p.mes}</td>
                <td className="py-0.5">{p.ingresos}</td>
                <td className="py-0.5">{p.egresos}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
```

- [ ] **Step 5: Correr el test y verificar que pasa**

Run: `npm test -- grafico`
Expected: PASS, 5 tests.

- [ ] **Step 6: Implementar la fila de episodio**

Crear `src/components/fila-episodio.tsx`, reutilizada por el dashboard, las listas y el listado de pacientes:

```tsx
import Link from "next/link";
import { Celda, Fila } from "@/components/ui/tabla";
import { Semaforo } from "@/components/ui/semaforo";
import { formatearRut } from "@/lib/dominio/rut";
import type { ItemCola } from "@/lib/store/consultas";

export function FilaEpisodio({ item }: { item: ItemCola }) {
  return (
    <Fila destacada={item.riesgo === "rojo"}>
      <Celda className="w-6">
        <Semaforo riesgo={item.riesgo} />
      </Celda>
      <Celda>
        <Link href={`/pacientes/${item.paciente.id}`} className="hover:underline">
          {item.paciente.nombre}
        </Link>
        <span className="block text-xs opacity-60">
          {formatearRut(item.paciente.rut)}
        </span>
      </Celda>
      <Celda>{item.episodio.especialidad}</Celda>
      <Celda>{item.diasEspera} días</Celda>
      <Celda className="text-xs">
        {item.ges.aplica
          ? `GES · día ${item.ges.diaActual} de ${item.ges.plazo}`
          : "No GES"}
      </Celda>
    </Fila>
  );
}
```

- [ ] **Step 7: Montar el dashboard**

Reemplazar `src/app/page.tsx`:

```tsx
import { FilaEpisodio } from "@/components/fila-episodio";
import { GraficoFlujo } from "@/components/grafico-flujo";
import { KpiCard } from "@/components/kpi-card";
import { Tabla } from "@/components/ui/tabla";
import { Tarjeta } from "@/components/ui/tarjeta";
import { obtenerMetricas, obtenerPacientes } from "@/lib/store/consultas";

export default function DashboardPage() {
  const metricas = obtenerMetricas();
  const items = obtenerPacientes();

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-lg font-semibold">Estado de las listas</h1>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard etiqueta="En espera" valor={metricas.enEspera.toLocaleString("es-CL")} />
        <KpiCard
          etiqueta="Fuera de plazo"
          valor={metricas.fueraDePlazo.toLocaleString("es-CL")}
          detalle="episodios GES vencidos"
          alerta={metricas.fueraDePlazo > 0}
        />
        <KpiCard
          etiqueta="Sin movimiento"
          valor={metricas.sinMovimiento.toLocaleString("es-CL")}
          detalle="más de 30 días"
        />
        <KpiCard
          etiqueta="Trazabilidad"
          valor={`${metricas.trazabilidadOk}%`}
          detalle="hitos con respaldo en alguna fuente"
        />
      </div>

      <Tarjeta>
        <GraficoFlujo puntos={metricas.flujoMensual} />
      </Tarjeta>

      <Tarjeta titulo="Casos priorizados">
        <Tabla encabezados={["", "Paciente", "Especialidad", "Espera", "Plazo"]}>
          {items.map((item) => (
            <FilaEpisodio key={item.episodio.id} item={item} />
          ))}
        </Tabla>
      </Tarjeta>
    </div>
  );
}
```

- [ ] **Step 8: Mirar la pantalla renderizada**

Run: `npm run dev` y abrir `http://localhost:3000`
Expected: cuatro KPIs, el gráfico con las dos líneas y sus etiquetas directas, y la tabla de casos. Revisar a ojo que las etiquetas del eje no se pisen y que el gráfico no desborde horizontalmente. El validador de paletas comprueba color, no geometría.

- [ ] **Step 9: Commit**

```bash
git add src/app/page.tsx src/components
git commit -m "feat: agregar dashboard con métricas y gráfico de flujo"
```

---

### Task 10: Mi cola con aprobación inline (dirección 1b)

**Files:**
- Create: `src/components/tarjeta-propuesta.tsx`, `src/components/tarjeta-propuesta.test.tsx`
- Create: `src/components/filtros-riesgo.tsx`
- Create: `src/app/cola/page.tsx`

**Interfaces:**
- Consumes: `obtenerCola`, `ItemCola`, primitivos.
- Produces: `<TarjetaPropuesta item />` — Client Component que resuelve la propuesta contra `PATCH /api/propuestas/[id]` y luego llama a `router.refresh()`.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/components/tarjeta-propuesta.test.tsx`. Cubre las tres rutas que importan: aprobar, editar antes de aprobar, y el fallo de red que debe dejar la propuesta visiblemente pendiente.

```tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ItemCola } from "@/lib/store/consultas";
import { TarjetaPropuesta } from "./tarjeta-propuesta";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const ITEM: ItemCola = {
  episodio: {
    id: "epi-1",
    pacienteId: "pac-1",
    especialidad: "Traumatología",
    establecimiento: "Hospital A",
    fechaIngreso: "2026-06-08",
    fechaUltimoMovimiento: "2026-06-24",
    esGes: true,
    plazoGesDias: 60,
    hitos: [],
  },
  paciente: {
    id: "pac-1",
    nombre: "María Soledad González Rojas",
    rut: 12345678,
    edad: 67,
    prevision: "FONASA B",
  },
  riesgo: "rojo",
  diasEspera: 58,
  diasSinMovimiento: 42,
  ges: { aplica: true, diaActual: 58, plazo: 60, vencido: false },
  propuesta: {
    id: "prop-1",
    episodioId: "epi-1",
    agente: "contralor",
    motivo: "GES en día 58 de 60 y sin hora agendada",
    accionPropuesta: "Agendar en Hospital B",
    accionAprobada: null,
    estado: "pendiente",
    resolutor: null,
    fechaResolucion: null,
    nota: null,
  },
};

afterEach(() => vi.restoreAllMocks());

describe("TarjetaPropuesta", () => {
  it("muestra el motivo y la acción propuesta por el agente", () => {
    render(<TarjetaPropuesta item={ITEM} />);
    // Se busca por un fragmento exclusivo del motivo: el encabezado de la
    // tarjeta también muestra "día 58 de 60" y la coincidencia sería ambigua.
    expect(screen.getByText(/sin hora agendada/i)).toBeInTheDocument();
    expect(screen.getByText(/agendar en hospital b/i)).toBeInTheDocument();
  });

  it("aprueba enviando el estado y refresca la vista", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    render(<TarjetaPropuesta item={ITEM} />);
    await userEvent.click(screen.getByRole("button", { name: /aprobar/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/propuestas/prop-1");
    expect(JSON.parse(String(init?.body))).toEqual({ estado: "aprobada" });
  });

  it("al editar envía la acción modificada", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));

    render(<TarjetaPropuesta item={ITEM} />);
    await userEvent.click(screen.getByRole("button", { name: /editar/i }));

    const campo = screen.getByRole("textbox", { name: /acción/i });
    await userEvent.clear(campo);
    await userEvent.type(campo, "Agendar en Hospital Regional");
    await userEvent.click(screen.getByRole("button", { name: /aprobar/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const cuerpo = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(cuerpo).toEqual({
      estado: "aprobada",
      accion: "Agendar en Hospital Regional",
    });
  });

  it("si la petición falla muestra el error y deja los botones disponibles", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "La propuesta ya fue resuelta" }), {
        status: 409,
      }),
    );

    render(<TarjetaPropuesta item={ITEM} />);
    await userEvent.click(screen.getByRole("button", { name: /aprobar/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/ya fue resuelta/i);
    expect(screen.getByRole("button", { name: /aprobar/i })).toBeEnabled();
  });

  it("si la red se cae muestra un error legible", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));

    render(<TarjetaPropuesta item={ITEM} />);
    await userEvent.click(screen.getByRole("button", { name: /aprobar/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/no se pudo/i);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npm test -- tarjeta-propuesta`
Expected: FAIL — no existe `./tarjeta-propuesta`.

- [ ] **Step 3: Implementar la tarjeta**

Crear `src/components/tarjeta-propuesta.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Boton } from "@/components/ui/boton";
import { Chip } from "@/components/ui/chip";
import { Semaforo } from "@/components/ui/semaforo";
import type { ItemCola } from "@/lib/store/consultas";

export function TarjetaPropuesta({ item }: { item: ItemCola }) {
  const router = useRouter();
  const propuesta = item.propuesta!;

  const [editando, setEditando] = useState(false);
  const [accion, setAccion] = useState(propuesta.accionPropuesta);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resolver(estado: "aprobada" | "rechazada") {
    setEnviando(true);
    setError(null);

    // Solo se envía `accion` si la persona efectivamente editó el texto.
    const cuerpo: Record<string, string> = { estado };
    if (estado === "aprobada" && accion !== propuesta.accionPropuesta) {
      cuerpo.accion = accion;
    }

    try {
      const respuesta = await fetch(`/api/propuestas/${propuesta.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(cuerpo),
      });

      if (!respuesta.ok) {
        const datos = await respuesta.json().catch(() => ({}));
        setError(datos.error ?? "No se pudo resolver la propuesta");
        return;
      }

      router.refresh();
    } catch {
      setError("No se pudo conectar con el servidor. La propuesta sigue pendiente.");
    } finally {
      setEnviando(false);
    }
  }

  const borde =
    item.riesgo === "rojo"
      ? "border-l-rojo"
      : item.riesgo === "ambar"
        ? "border-l-ambar"
        : "border-l-verde";

  return (
    <article
      className={`rounded-lg border border-borde border-l-4 bg-superficie p-3 ${borde}`}
    >
      <header className="flex flex-wrap items-center gap-2 text-sm">
        <Semaforo riesgo={item.riesgo} />
        <span className="font-medium">{item.paciente.nombre}</span>
        <span className="text-xs opacity-60">
          {item.ges.aplica
            ? `GES · día ${item.ges.diaActual} de ${item.ges.plazo}`
            : `sin movimiento ${item.diasSinMovimiento} días`}
        </span>
        <span className="ml-auto text-xs opacity-60">{item.episodio.especialidad}</span>
      </header>

      <div className="mt-2 flex flex-wrap items-start gap-2 rounded-md bg-agente-fondo p-2">
        <Chip tono="agente">Contralor</Chip>

        <div className="min-w-48 flex-1">
          <p className="text-sm">{propuesta.motivo}</p>

          {editando ? (
            <label className="mt-1 block">
              <span className="text-xs opacity-60">Acción</span>
              <input
                type="text"
                value={accion}
                onChange={(e) => setAccion(e.target.value)}
                className="mt-0.5 w-full rounded border border-agente bg-superficie px-2 py-1 text-sm"
              />
            </label>
          ) : (
            <p className="mt-1 text-xs opacity-70">Propone: {accion}</p>
          )}
        </div>

        <div className="flex gap-1.5">
          <Boton tono="agente" disabled={enviando} onClick={() => resolver("aprobada")}>
            Aprobar
          </Boton>
          {!editando && (
            <Boton disabled={enviando} onClick={() => setEditando(true)}>
              Editar
            </Boton>
          )}
          <Boton tono="rojo" disabled={enviando} onClick={() => resolver("rechazada")}>
            Rechazar
          </Boton>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-xs text-rojo">
          {error}
        </p>
      )}
    </article>
  );
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npm test -- tarjeta-propuesta`
Expected: PASS, 5 tests.

- [ ] **Step 5: Implementar los filtros de semáforo**

Crear `src/components/filtros-riesgo.tsx`. Los filtros viven en la URL, así el estado es compartible y el Server Component los lee de `searchParams`.

```tsx
import Link from "next/link";
import type { Riesgo } from "@/lib/dominio/tipos";

const OPCIONES: Array<{ valor: Riesgo; etiqueta: string; clase: string }> = [
  { valor: "rojo", etiqueta: "Rojo", clase: "border-rojo text-rojo" },
  { valor: "ambar", etiqueta: "Ámbar", clase: "border-ambar text-ambar" },
  { valor: "verde", etiqueta: "Verde", clase: "border-verde text-verde" },
];

export function FiltrosRiesgo({
  activo,
  conteos,
}: {
  activo?: Riesgo;
  conteos: Record<Riesgo, number>;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Link
        href="/cola"
        aria-current={activo ? undefined : "page"}
        className={`rounded-full border px-2.5 py-0.5 text-xs ${
          activo ? "border-tinta/40 opacity-70" : "border-tinta bg-tinta text-papel"
        }`}
      >
        Todo
      </Link>

      {OPCIONES.map((o) => (
        <Link
          key={o.valor}
          href={`/cola?riesgo=${o.valor}`}
          aria-current={activo === o.valor ? "page" : undefined}
          className={`rounded-full border px-2.5 py-0.5 text-xs ${o.clase} ${
            activo === o.valor ? "font-semibold" : "opacity-70"
          }`}
        >
          {o.etiqueta} {conteos[o.valor]}
        </Link>
      ))}
    </div>
  );
}
```

- [ ] **Step 6: Montar la pantalla**

Crear `src/app/cola/page.tsx`. En Next 15 `searchParams` también es una Promise.

```tsx
import { FiltrosRiesgo } from "@/components/filtros-riesgo";
import { TarjetaPropuesta } from "@/components/tarjeta-propuesta";
import type { Riesgo } from "@/lib/dominio/tipos";
import { obtenerCola } from "@/lib/store/consultas";

const RIESGOS: Riesgo[] = ["rojo", "ambar", "verde"];

function esRiesgo(valor: string | undefined): valor is Riesgo {
  return valor !== undefined && RIESGOS.includes(valor as Riesgo);
}

export default async function ColaPage({
  searchParams,
}: {
  searchParams: Promise<{ riesgo?: string }>;
}) {
  const { riesgo } = await searchParams;
  const filtro = esRiesgo(riesgo) ? riesgo : undefined;

  const todo = obtenerCola({});
  const items = filtro ? todo.filter((i) => i.riesgo === filtro) : todo;

  const conteos = {
    rojo: todo.filter((i) => i.riesgo === "rojo").length,
    ambar: todo.filter((i) => i.riesgo === "ambar").length,
    verde: todo.filter((i) => i.riesgo === "verde").length,
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Mi cola</h1>
        <p className="text-xs opacity-60">
          Priorizada por el Contralor · {todo.length} propuestas pendientes
        </p>
      </div>

      <FiltrosRiesgo activo={filtro} conteos={conteos} />

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-borde p-6 text-center text-sm opacity-60">
          No hay propuestas pendientes con este filtro.
        </p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {items.map((item) => (
            <TarjetaPropuesta key={item.propuesta!.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 7: Probar el flujo en el navegador**

Run: `npm run dev` y abrir `http://localhost:3000/cola`
Expected: las propuestas aparecen ordenadas por riesgo. Al aprobar una, desaparece de la cola y el contador del sidebar baja en uno. Al editar, el campo queda editable y la aprobación guarda el texto modificado.

- [ ] **Step 8: Verificar tipos y suite completa**

Run: `npx tsc --noEmit && npm test`
Expected: sin errores; 78 tests.

- [ ] **Step 9: Commit**

```bash
git add src/app/cola src/components
git commit -m "feat: agregar cola de trabajo con aprobación inline"
```

---

### Task 11: Listas de espera con panel de agentes (dirección 1e)

**Files:**
- Create: `src/components/panel-agentes.tsx`
- Create: `src/app/listas/page.tsx`
- Create: `src/app/pacientes/page.tsx`

**Interfaces:**
- Consumes: `obtenerListas`, `obtenerPacientes`, `FilaEpisodio`, primitivos.
- Produces: `<PanelAgentes item />` — panel lateral que explica por qué el caso está en su nivel de riesgo y muestra la propuesta pendiente si la hay.

- [ ] **Step 1: Implementar el panel de agentes**

Crear `src/components/panel-agentes.tsx`. La explicación se **deriva** del dominio, no se inventa texto: el panel dice exactamente los mismos hechos que usó `clasificarRiesgo`.

```tsx
import { Chip } from "@/components/ui/chip";
import { Semaforo, ETIQUETA_RIESGO } from "@/components/ui/semaforo";
import { coberturaFuentes } from "@/lib/dominio/cobertura";
import { DIAS_GES_POR_VENCER, DIAS_SIN_MOVIMIENTO } from "@/lib/dominio/tipos";
import type { ItemCola } from "@/lib/store/consultas";

/** Razones que explican el nivel asignado, en el mismo orden que las evalúa el dominio. */
function razones(item: ItemCola): string[] {
  const lista: string[] = [];

  if (item.ges.aplica && item.ges.vencido) {
    lista.push(`El plazo GES de ${item.ges.plazo} días ya venció.`);
  } else if (item.ges.aplica && item.ges.plazo - item.ges.diaActual <= DIAS_GES_POR_VENCER) {
    lista.push(
      `Quedan ${item.ges.plazo - item.ges.diaActual} días del plazo GES de ${item.ges.plazo}.`,
    );
  }

  if (item.diasSinMovimiento > DIAS_SIN_MOVIMIENTO) {
    lista.push(`Lleva ${item.diasSinMovimiento} días sin ningún movimiento registrado.`);
  }

  const cobertura = coberturaFuentes(item.episodio.hitos);
  if (cobertura.inconsistencias > 0) {
    const n = cobertura.inconsistencias;
    lista.push(
      `Hay ${n} ${n === 1 ? "hito" : "hitos"} con datos que no coinciden entre fuentes.`,
    );
  }
  if (cobertura.porcentaje < 60) {
    lista.push(`Solo el ${cobertura.porcentaje}% de la ruta tiene respaldo en alguna fuente.`);
  }

  if (lista.length === 0) {
    lista.push("En plazo y con movimiento reciente: no hay motivos de alerta.");
  }

  return lista;
}

export function PanelAgentes({ item }: { item: ItemCola | null }) {
  if (!item) {
    return (
      <aside className="w-64 shrink-0 border-l border-tinta bg-superficie p-4 text-sm opacity-60">
        Se selecciona un caso de la lista para ver por qué el Contralor lo priorizó.
      </aside>
    );
  }

  return (
    <aside className="w-64 shrink-0 border-l border-tinta bg-superficie p-4">
      <div className="mb-3 flex gap-1.5">
        <Chip tono="agente">Contralor</Chip>
        <Chip>Recolector</Chip>
      </div>

      <div className="mb-3 flex items-center gap-2 text-sm">
        <Semaforo riesgo={item.riesgo} tamano="grande" />
        <span className="font-medium">{ETIQUETA_RIESGO[item.riesgo]}</span>
      </div>

      <p className="mb-1 text-xs tracking-wide uppercase opacity-60">
        Por qué este caso está así
      </p>
      <ul className="mb-4 flex list-disc flex-col gap-1 pl-4 text-xs">
        {razones(item).map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>

      {item.propuesta && (
        <div className="rounded border border-agente bg-agente-fondo p-2">
          <p className="text-xs font-semibold text-agente">Acción propuesta</p>
          <p className="mt-1 text-xs">{item.propuesta.accionPropuesta}</p>
          <p className="mt-2 text-xs opacity-60">
            Se aprueba o rechaza desde Mi cola. Todo queda en el registro de auditoría.
          </p>
        </div>
      )}
    </aside>
  );
}
```

- [ ] **Step 2: Montar la pantalla de listas**

Crear `src/app/listas/page.tsx`. La selección viaja por la URL, de modo que el panel funciona sin estado de cliente.

```tsx
import Link from "next/link";
import { FilaEpisodio } from "@/components/fila-episodio";
import { PanelAgentes } from "@/components/panel-agentes";
import { Tabla } from "@/components/ui/tabla";
import { obtenerListas } from "@/lib/store/consultas";

export default async function ListasPage({
  searchParams,
}: {
  searchParams: Promise<{ especialidad?: string; caso?: string }>;
}) {
  const { especialidad, caso } = await searchParams;
  const { especialidades, items } = obtenerListas(especialidad);

  const seleccionado = items.find((i) => i.episodio.id === caso) ?? items[0] ?? null;

  return (
    <div className="flex gap-0">
      <div className="min-w-0 flex-1 pr-4">
        <h1 className="mb-1 text-lg font-semibold">
          {especialidad ?? "Todas las especialidades"} · {items.length} casos
        </h1>

        <div className="mb-4 flex flex-wrap gap-1.5">
          <Link
            href="/listas"
            className={`rounded-full border px-2.5 py-0.5 text-xs ${
              especialidad ? "border-tinta/40 opacity-70" : "border-tinta bg-tinta text-papel"
            }`}
          >
            Todas
          </Link>
          {especialidades.map((e) => (
            <Link
              key={e.nombre}
              href={`/listas?especialidad=${encodeURIComponent(e.nombre)}`}
              className={`rounded-full border px-2.5 py-0.5 text-xs ${
                especialidad === e.nombre
                  ? "border-tinta bg-tinta text-papel"
                  : "border-tinta/40 opacity-70"
              }`}
            >
              {e.nombre} ({e.total}
              {e.rojos > 0 ? ` · ${e.rojos} ${e.rojos === 1 ? "rojo" : "rojos"}` : ""})
            </Link>
          ))}
        </div>

        <Tabla encabezados={["", "Paciente", "Especialidad", "Espera", "Plazo"]}>
          {items.map((item) => (
            <FilaEpisodio key={item.episodio.id} item={item} />
          ))}
        </Tabla>
      </div>

      <PanelAgentes item={seleccionado} />
    </div>
  );
}
```

- [ ] **Step 3: Montar el listado de pacientes**

Crear `src/app/pacientes/page.tsx`:

```tsx
import { FilaEpisodio } from "@/components/fila-episodio";
import { Tabla } from "@/components/ui/tabla";
import { Tarjeta } from "@/components/ui/tarjeta";
import { obtenerPacientes } from "@/lib/store/consultas";

export default function PacientesPage() {
  const items = obtenerPacientes();

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold">Pacientes · {items.length}</h1>

      <Tarjeta>
        <Tabla encabezados={["", "Paciente", "Especialidad", "Espera", "Plazo"]}>
          {items.map((item) => (
            <FilaEpisodio key={item.episodio.id} item={item} />
          ))}
        </Tabla>
      </Tarjeta>
    </div>
  );
}
```

- [ ] **Step 4: Verificar en el navegador**

Run: `npm run dev`, abrir `/listas` y `/pacientes`
Expected: los chips de especialidad filtran, el panel derecho explica el caso destacado, y desde cualquier fila se llega a la ficha del paciente.

- [ ] **Step 5: Commit**

```bash
git add src/app/listas src/app/pacientes src/components/panel-agentes.tsx
git commit -m "feat: agregar listas por especialidad con panel de agentes"
```

---

### Task 12: Ficha de paciente con trazabilidad (direcciones 1c y 1d)

**Files:**
- Create: `src/components/timeline-trazabilidad.tsx`, `src/components/timeline-trazabilidad.test.tsx`
- Create: `src/components/ruta-horizontal.tsx`
- Create: `src/components/matriz-fuentes.tsx`, `src/components/matriz-fuentes.test.tsx`
- Create: `src/app/pacientes/[id]/page.tsx`, `src/app/pacientes/[id]/not-found.tsx`

**Interfaces:**
- Consumes: `obtenerDetallePaciente`, `Cobertura`, `FilaCobertura`, `ETIQUETA_HITO`, `ETIQUETA_FUENTE`, `fechaCorta`.
- Produces: `<TimelineTrazabilidad hitos diasSinMovimiento propuesta? />`, `<RutaHorizontal cobertura />`, `<MatrizFuentes cobertura />`.

- [ ] **Step 1: Escribir el test de la línea de tiempo que falla**

Crear `src/components/timeline-trazabilidad.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Hito } from "@/lib/dominio/tipos";
import { TimelineTrazabilidad } from "./timeline-trazabilidad";

const HITOS: Hito[] = [
  {
    id: "h1",
    episodioId: "e1",
    tipo: "derivacion",
    fecha: "2026-03-12",
    fuentes: ["SIGTE"],
    inconsistente: false,
    observacion: null,
  },
  {
    id: "h2",
    episodioId: "e1",
    tipo: "agendamiento",
    fecha: null,
    fuentes: [],
    inconsistente: false,
    observacion: null,
  },
];

describe("TimelineTrazabilidad", () => {
  it("muestra la fuente y la fecha de cada hito registrado", () => {
    render(<TimelineTrazabilidad hitos={HITOS} diasSinMovimiento={10} />);
    expect(screen.getByText(/SIGTE/)).toBeInTheDocument();
    expect(screen.getByText(/12 mar 2026/)).toBeInTheDocument();
  });

  it("marca el vacío de trazabilidad con los días sin movimiento", () => {
    render(<TimelineTrazabilidad hitos={HITOS} diasSinMovimiento={42} />);
    expect(screen.getByText(/42 días sin movimiento/i)).toBeInTheDocument();
    expect(screen.getByText(/ningún registro en ninguna fuente/i)).toBeInTheDocument();
  });

  it("muestra la propuesta del contralor cuando la hay", () => {
    render(
      <TimelineTrazabilidad
        hitos={HITOS}
        diasSinMovimiento={42}
        propuesta="Escalar a jefatura"
      />,
    );
    expect(screen.getByText(/escalar a jefatura/i)).toBeInTheDocument();
  });

  it("no muestra el bloque de vacío cuando todos los hitos tienen fuente", () => {
    render(<TimelineTrazabilidad hitos={[HITOS[0]]} diasSinMovimiento={3} />);
    expect(screen.queryByText(/ningún registro/i)).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npm test -- timeline`
Expected: FAIL — no existe `./timeline-trazabilidad`.

- [ ] **Step 3: Implementar la línea de tiempo**

Crear `src/components/timeline-trazabilidad.tsx`. El vacío no se omite: ocupa su propio nodo, con la línea punteada en rojo, tal como en el wireframe 1c.

```tsx
import { Chip } from "@/components/ui/chip";
import { ETIQUETA_FUENTE, ETIQUETA_HITO, type Hito } from "@/lib/dominio/tipos";
import { fechaCorta } from "@/lib/fecha";

export function TimelineTrazabilidad({
  hitos,
  diasSinMovimiento,
  propuesta,
}: {
  hitos: Hito[];
  diasSinMovimiento: number;
  propuesta?: string;
}) {
  return (
    <ol className="flex flex-col">
      {hitos.map((hito, i) => {
        const vacio = hito.fuentes.length === 0;
        const ultimo = i === hitos.length - 1;

        return (
          <li key={hito.id} className="grid grid-cols-[16px_1fr] gap-3">
            <div className="flex flex-col items-center">
              <span
                className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                  vacio ? "border-2 border-rojo bg-superficie" : "bg-tinta"
                }`}
              />
              {!ultimo && (
                <span
                  className={`w-px flex-1 ${vacio ? "bg-rojo/50" : "bg-tinta"}`}
                  style={
                    vacio
                      ? {
                          backgroundImage:
                            "repeating-linear-gradient(var(--color-rojo) 0 4px, transparent 4px 8px)",
                          backgroundColor: "transparent",
                        }
                      : undefined
                  }
                />
              )}
            </div>

            <div className="pb-5">
              {vacio ? (
                <>
                  <p className="text-sm font-medium text-rojo">
                    {diasSinMovimiento} días sin movimiento
                  </p>
                  <p className="text-xs opacity-60">
                    ningún registro en ninguna fuente
                  </p>
                  {propuesta && (
                    <div className="mt-1.5">
                      <Chip tono="agente">Contralor propone: {propuesta}</Chip>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <p className="text-sm font-medium">{ETIQUETA_HITO[hito.tipo]}</p>
                  <p className="text-xs opacity-60">
                    {hito.fuentes.map((f) => ETIQUETA_FUENTE[f]).join(" · ")}
                    {hito.fecha ? ` · ${fechaCorta(hito.fecha)}` : ""}
                  </p>
                  {hito.observacion && (
                    <p className="mt-1 text-xs text-rojo">{hito.observacion}</p>
                  )}
                </>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npm test -- timeline`
Expected: PASS, 5 tests.

- [ ] **Step 5: Escribir el test de la matriz que falla**

Crear `src/components/matriz-fuentes.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { coberturaFuentes } from "@/lib/dominio/cobertura";
import type { Hito } from "@/lib/dominio/tipos";
import { MatrizFuentes } from "./matriz-fuentes";

function hito(cambios: Partial<Hito> & Pick<Hito, "tipo">): Hito {
  return {
    id: `h-${cambios.tipo}`,
    episodioId: "e1",
    fecha: "2026-03-12",
    fuentes: [],
    inconsistente: false,
    observacion: null,
    ...cambios,
  };
}

describe("MatrizFuentes", () => {
  it("marca con texto accesible las celdas presentes y ausentes", () => {
    const cobertura = coberturaFuentes([hito({ tipo: "derivacion", fuentes: ["HIS"] })]);
    render(<MatrizFuentes cobertura={cobertura} />);
    expect(screen.getAllByLabelText("registrado").length).toBe(1);
    expect(screen.getAllByLabelText("sin registro").length).toBe(19);
  });

  it("destaca la fila inconsistente y explica el motivo", () => {
    const cobertura = coberturaFuentes([
      hito({
        tipo: "agendamiento",
        fuentes: ["HIS", "EXCEL_SOME"],
        inconsistente: true,
        observacion: "fechas distintas entre fuentes",
      }),
    ]);
    render(<MatrizFuentes cobertura={cobertura} />);
    expect(screen.getByText(/fechas distintas entre fuentes/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 6: Correr el test y verificar que falla**

Run: `npm test -- matriz`
Expected: FAIL — no existe `./matriz-fuentes`.

- [ ] **Step 7: Implementar la matriz y la ruta horizontal**

Crear `src/components/matriz-fuentes.tsx`. El check y el guion llevan etiqueta accesible: la cobertura no puede depender de un glifo.

```tsx
import { Chip } from "@/components/ui/chip";
import type { Cobertura } from "@/lib/dominio/cobertura";
import { ETIQUETA_HITO, FUENTES } from "@/lib/dominio/tipos";

export function MatrizFuentes({ cobertura }: { cobertura: Cobertura }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-tinta text-left">
            <th className="px-2 py-1.5 text-xs font-semibold uppercase opacity-60">
              Hito
            </th>
            {FUENTES.map((f) => (
              <th
                key={f}
                className="w-16 px-2 py-1.5 text-xs font-semibold uppercase opacity-60"
              >
                {f === "EXCEL_SOME" ? "Excel" : f}
              </th>
            ))}
            <th className="px-2 py-1.5 text-xs font-semibold uppercase opacity-60">
              Observación del contralor
            </th>
          </tr>
        </thead>
        <tbody>
          {cobertura.filas.map((fila) => (
            <tr
              key={fila.tipo}
              className={`border-b border-borde ${fila.inconsistente ? "bg-rojo/5" : ""}`}
            >
              <td className="px-2 py-2">{ETIQUETA_HITO[fila.tipo]}</td>

              {FUENTES.map((f) => (
                <td key={f} className="px-2 py-2 text-center">
                  {fila.celdas[f] ? (
                    <span aria-label="registrado" className="text-verde">
                      ✓
                    </span>
                  ) : (
                    <span aria-label="sin registro" className="opacity-25">
                      —
                    </span>
                  )}
                </td>
              ))}

              <td className="px-2 py-2 text-xs">
                {fila.inconsistente && fila.observacion ? (
                  <Chip tono="rojo">{fila.observacion}</Chip>
                ) : fila.presente ? (
                  ""
                ) : (
                  <span className="opacity-50">sin registro en ninguna fuente</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

Crear `src/components/ruta-horizontal.tsx`:

```tsx
import type { Cobertura } from "@/lib/dominio/cobertura";
import { ETIQUETA_HITO } from "@/lib/dominio/tipos";

export function RutaHorizontal({ cobertura }: { cobertura: Cobertura }) {
  return (
    <ol className="flex items-start gap-1.5">
      {cobertura.filas.map((fila, i) => (
        <li key={fila.tipo} className="flex flex-1 items-start gap-1.5">
          <div className="flex flex-1 flex-col items-center gap-1.5">
            <span
              aria-hidden
              className={`h-3.5 w-3.5 rounded-full ${
                fila.inconsistente
                  ? "bg-rojo"
                  : fila.presente
                    ? "bg-verde"
                    : "border-2 border-borde bg-superficie"
              }`}
            />
            <span
              className={`text-center text-xs ${fila.presente ? "" : "opacity-50"}`}
            >
              {ETIQUETA_HITO[fila.tipo]}
              <span className="sr-only">
                {fila.inconsistente
                  ? " registrado, con datos que no coinciden entre fuentes"
                  : fila.presente
                    ? " registrado"
                    : " sin registro"}
              </span>
            </span>
          </div>

          {i < cobertura.filas.length - 1 && (
            <span
              aria-hidden
              className={`mt-1.5 h-px flex-1 ${
                cobertura.filas[i + 1].presente ? "bg-tinta" : "bg-borde"
              }`}
            />
          )}
        </li>
      ))}
    </ol>
  );
}
```

- [ ] **Step 8: Correr el test y verificar que pasa**

Run: `npm test -- matriz`
Expected: PASS, 2 tests.

- [ ] **Step 9: Montar la ficha del paciente**

Crear `src/app/pacientes/[id]/page.tsx`:

```tsx
import { notFound } from "next/navigation";
import { MatrizFuentes } from "@/components/matriz-fuentes";
import { RutaHorizontal } from "@/components/ruta-horizontal";
import { TimelineTrazabilidad } from "@/components/timeline-trazabilidad";
import { Chip } from "@/components/ui/chip";
import { Semaforo } from "@/components/ui/semaforo";
import { Tarjeta } from "@/components/ui/tarjeta";
import { formatearRut } from "@/lib/dominio/rut";
import { obtenerDetallePaciente } from "@/lib/store/consultas";

export default async function PacientePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const detalle = obtenerDetallePaciente(id);

  if (!detalle) notFound();

  const { paciente, episodio, riesgo, diasEspera, diasSinMovimiento, ges, cobertura, propuestas } =
    detalle;
  const pendiente = propuestas.find((p) => p.estado === "pendiente");

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <header className="flex flex-wrap items-center gap-3">
        <Semaforo riesgo={riesgo} tamano="grande" />
        <div>
          <h1 className="text-lg font-semibold">{paciente.nombre}</h1>
          <p className="text-xs opacity-60">
            {formatearRut(paciente.rut)} · {paciente.edad} años · {paciente.prevision}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <Chip>{episodio.especialidad}</Chip>
          <Chip>{episodio.establecimiento}</Chip>
          {ges.aplica && (
            <Chip tono={ges.vencido ? "rojo" : "ambar"}>
              GES · día {ges.diaActual} de {ges.plazo}
            </Chip>
          )}
          <Chip>{diasEspera} días de espera</Chip>
        </div>
      </header>

      <Tarjeta
        titulo={`Recorrido · ${episodio.hitos.length} ${
          episodio.hitos.length === 1 ? "hito registrado" : "hitos registrados"
        }`}
      >
        <TimelineTrazabilidad
          hitos={episodio.hitos}
          diasSinMovimiento={diasSinMovimiento}
          propuesta={pendiente?.accionPropuesta}
        />
      </Tarjeta>

      <Tarjeta titulo="Ruta y cobertura de datos">
        <div className="mb-5">
          <RutaHorizontal cobertura={cobertura} />
        </div>
        <MatrizFuentes cobertura={cobertura} />
        <p className="mt-3 text-xs opacity-60">
          {cobertura.porcentaje}% de la ruta tiene respaldo en alguna fuente ·{" "}
          {cobertura.inconsistencias}{" "}
          {cobertura.inconsistencias === 1
            ? "inconsistencia entre fuentes"
            : "inconsistencias entre fuentes"}
        </p>
      </Tarjeta>
    </div>
  );
}
```

Crear `src/app/pacientes/[id]/not-found.tsx`:

```tsx
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="mb-2 text-xl font-semibold">Este paciente no existe</h1>
      <p className="mb-6 text-sm opacity-70">
        El identificador no corresponde a ningún paciente de la lista.
      </p>
      <Link href="/pacientes" className="text-sm underline">
        Volver al listado de pacientes
      </Link>
    </div>
  );
}
```

- [ ] **Step 10: Verificar en el navegador**

Run: `npm run dev`, abrir `/pacientes/pac-1` y también `/pacientes/pac-999`
Expected: la ficha muestra la línea de tiempo con el vacío marcado en rojo, la ruta horizontal y la matriz con la fila inconsistente destacada. El identificador inexistente muestra la pantalla de «Este paciente no existe».

- [ ] **Step 11: Verificar tipos y suite completa**

Run: `npx tsc --noEmit && npm test`
Expected: sin errores; 84 tests.

- [ ] **Step 12: Commit**

```bash
git add src/app/pacientes src/components
git commit -m "feat: agregar ficha de paciente con trazabilidad y matriz de fuentes"
```

---

### Task 13: Consolas de agentes y registro de auditoría (dirección 1f)

**Files:**
- Create: `src/components/consola-fuentes.tsx`, `src/components/boton-resolver.tsx`
- Create: `src/app/agentes/recolector/page.tsx`
- Create: `src/app/agentes/contralor/page.tsx`
- Create: `src/app/aprobaciones/page.tsx`

**Interfaces:**
- Consumes: `obtenerFuentes`, `obtenerCola`, `obtenerAprobaciones`, `FuenteConIncidencias`.
- Produces: `<ConsolaFuentes fuentes />`, `<BotonResolver incidenciaId />`.

- [ ] **Step 1: Implementar el botón de resolver incidencia**

Crear `src/components/boton-resolver.tsx`. Mismo criterio de error que la tarjeta de propuesta: si falla, la incidencia sigue visiblemente abierta.

```tsx
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Boton } from "@/components/ui/boton";

export function BotonResolver({ incidenciaId }: { incidenciaId: string }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resolver() {
    setEnviando(true);
    setError(null);

    try {
      const respuesta = await fetch(`/api/incidencias/${incidenciaId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ estado: "resuelta" }),
      });

      if (!respuesta.ok) {
        const datos = await respuesta.json().catch(() => ({}));
        setError(datos.error ?? "No se pudo resolver");
        return;
      }

      router.refresh();
    } catch {
      setError("No se pudo conectar con el servidor");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Boton onClick={resolver} disabled={enviando}>
        Resolver
      </Boton>
      {error && (
        <span role="alert" className="text-xs text-rojo">
          {error}
        </span>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Implementar la consola de fuentes**

Crear `src/components/consola-fuentes.tsx`:

```tsx
import { BotonResolver } from "@/components/boton-resolver";
import { Semaforo } from "@/components/ui/semaforo";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { Tarjeta } from "@/components/ui/tarjeta";
import { ETIQUETA_FUENTE } from "@/lib/dominio/tipos";
import type { FuenteConIncidencias } from "@/lib/store/consultas";

function tiempo(minutos: number): string {
  if (minutos < 60) return `hace ${minutos} min`;
  return `hace ${Math.floor(minutos / 60)} h`;
}

export function ConsolaFuentes({ fuentes }: { fuentes: FuenteConIncidencias[] }) {
  const incidencias = fuentes.flatMap((f) =>
    f.incidencias.map((i) => ({ incidencia: i, fuente: f })),
  );

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {fuentes.map((fuente) => (
          <div key={fuente.id} className="rounded-lg border border-borde bg-superficie p-3">
            <div className="flex items-center gap-2">
              <Semaforo riesgo={fuente.salud} />
              <span className="text-sm font-medium">
                {ETIQUETA_FUENTE[fuente.nombre]}
              </span>
            </div>
            <p className="mt-1 text-xs opacity-60">
              última lectura {tiempo(fuente.ultimaLecturaMin)} ·{" "}
              {fuente.registros.toLocaleString("es-CL")} registros
            </p>
            <p className="mt-0.5 text-xs opacity-60">{fuente.detalle}</p>
          </div>
        ))}
      </div>

      <Tarjeta titulo={`Requiere revisión humana · ${incidencias.length}`}>
        {incidencias.length === 0 ? (
          <p className="text-sm opacity-60">
            No hay incidencias abiertas. El Recolector está al día.
          </p>
        ) : (
          <Tabla encabezados={["", "Fuente", "Motivo", ""]}>
            {incidencias.map(({ incidencia, fuente }) => (
              <Fila key={incidencia.id}>
                <Celda className="w-6">
                  <Semaforo riesgo={fuente.salud} />
                </Celda>
                <Celda className="text-xs">{ETIQUETA_FUENTE[fuente.nombre]}</Celda>
                <Celda className="text-sm">{incidencia.motivo}</Celda>
                <Celda className="w-24">
                  <BotonResolver incidenciaId={incidencia.id} />
                </Celda>
              </Fila>
            ))}
          </Tabla>
        )}
      </Tarjeta>
    </div>
  );
}
```

- [ ] **Step 3: Montar la pantalla del Recolector**

Crear `src/app/agentes/recolector/page.tsx`:

```tsx
import { ConsolaFuentes } from "@/components/consola-fuentes";
import { obtenerFuentes } from "@/lib/store/consultas";

export default function RecolectorPage() {
  const { fuentes } = obtenerFuentes();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Agente Recolector · fuentes</h1>
        <p className="text-xs opacity-60">
          Estado de la ingesta y casos que el agente no pudo resolver solo
        </p>
      </div>

      <ConsolaFuentes fuentes={fuentes} />
    </div>
  );
}
```

- [ ] **Step 4: Montar la pantalla del Contralor**

Crear `src/app/agentes/contralor/page.tsx`. Reutiliza la tarjeta de la cola: las alertas del Contralor **son** sus propuestas pendientes, y se resuelven igual desde aquí.

```tsx
import Link from "next/link";
import { TarjetaPropuesta } from "@/components/tarjeta-propuesta";
import { obtenerCola } from "@/lib/store/consultas";

export default function ContralorPage() {
  const items = obtenerCola({});
  const rojos = items.filter((i) => i.riesgo === "rojo");

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Agente Contralor · alertas</h1>
        <p className="text-xs opacity-60">
          {items.length} casos levantados · {rojos.length} en rojo. Ninguna acción se
          ejecuta sin aprobación.
        </p>
      </div>

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-borde p-6 text-center text-sm opacity-60">
          El Contralor no tiene alertas abiertas.{" "}
          <Link href="/aprobaciones" className="underline">
            Ver el registro de auditoría
          </Link>
        </p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {items.map((item) => (
            <TarjetaPropuesta key={item.propuesta!.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 5: Montar el registro de auditoría**

Crear `src/app/aprobaciones/page.tsx`. Muestra explícitamente cuándo una persona modificó lo que propuso el agente.

```tsx
import { Chip } from "@/components/ui/chip";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { Tarjeta } from "@/components/ui/tarjeta";
import { obtenerAprobaciones, contarPendientes } from "@/lib/store/consultas";
import { fechaCorta } from "@/lib/fecha";

export default function AprobacionesPage() {
  const resueltas = obtenerAprobaciones();
  const pendientes = contarPendientes();

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Aprobaciones</h1>
        <p className="text-xs opacity-60">
          {pendientes} pendientes · {resueltas.length} resueltas
        </p>
      </div>

      <Tarjeta titulo="Registro de auditoría">
        {resueltas.length === 0 ? (
          <p className="text-sm opacity-60">Todavía no se ha resuelto ninguna propuesta.</p>
        ) : (
          <Tabla encabezados={["Fecha", "Estado", "Propuso el agente", "Se aprobó", "Quién"]}>
            {resueltas.map((p) => {
              const editada =
                p.accionAprobada !== null && p.accionAprobada !== p.accionPropuesta;

              return (
                <Fila key={p.id}>
                  <Celda className="text-xs whitespace-nowrap">
                    {p.fechaResolucion ? fechaCorta(p.fechaResolucion) : "—"}
                  </Celda>
                  <Celda>
                    <Chip tono={p.estado === "aprobada" ? "verde" : "rojo"}>
                      {p.estado === "aprobada" ? "Aprobada" : "Rechazada"}
                    </Chip>
                  </Celda>
                  <Celda className="text-xs">{p.accionPropuesta}</Celda>
                  <Celda className="text-xs">
                    {p.accionAprobada ?? <span className="opacity-50">—</span>}
                    {editada && (
                      <span className="mt-1 block">
                        <Chip tono="agente">modificada por una persona</Chip>
                      </span>
                    )}
                    {p.nota && <span className="mt-1 block opacity-60">{p.nota}</span>}
                  </Celda>
                  <Celda className="text-xs">{p.resolutor ?? "—"}</Celda>
                </Fila>
              );
            })}
          </Tabla>
        )}
      </Tarjeta>
    </div>
  );
}
```

- [ ] **Step 6: Verificar en el navegador**

Run: `npm run dev`, recorrer `/agentes/recolector`, `/agentes/contralor` y `/aprobaciones`
Expected: resolver una incidencia la saca de la tabla; aprobar desde la pantalla del Contralor la hace aparecer en el registro de auditoría con quién y cuándo.

- [ ] **Step 7: Commit**

```bash
git add src/app/agentes src/app/aprobaciones src/components
git commit -m "feat: agregar consolas de agentes y registro de auditoría"
```

---

### Task 14: Páginas pendientes de diseño

**Files:**
- Create: `src/components/pendiente-de-diseno.tsx`
- Create: `src/app/reportes/page.tsx`, `src/app/reglas/page.tsx`

**Interfaces:**
- Consumes: nada.
- Produces: `<PendienteDeDiseno titulo origen />`.

`/reportes` y `/reglas` aparecen en el sidebar del wireframe 1a pero **no tienen pantalla diseñada**. Se declaran como pendientes en vez de inventarles estructura: un enlace que lleva a una pantalla vacía sin explicación se lee como un bug.

- [ ] **Step 1: Implementar el marcador**

Crear `src/components/pendiente-de-diseno.tsx`:

```tsx
export function PendienteDeDiseno({
  titulo,
  descripcion,
}: {
  titulo: string;
  descripcion: string;
}) {
  return (
    <div className="max-w-xl">
      <h1 className="mb-2 text-lg font-semibold">{titulo}</h1>
      <div className="rounded-lg border border-dashed border-borde bg-superficie p-6">
        <p className="text-sm font-medium">Pendiente de diseño</p>
        <p className="mt-2 text-sm opacity-70">{descripcion}</p>
        <p className="mt-3 text-xs opacity-60">
          Esta sección aparece en la navegación del wireframe, pero no tiene pantalla
          diseñada todavía. Se implementa cuando exista el diseño.
        </p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Crear las dos páginas**

Crear `src/app/reportes/page.tsx`:

```tsx
import { PendienteDeDiseno } from "@/components/pendiente-de-diseno";

export default function ReportesPage() {
  return (
    <PendienteDeDiseno
      titulo="Reportes GES"
      descripcion="Reportería de cumplimiento de plazos GES por especialidad y establecimiento."
    />
  );
}
```

Crear `src/app/reglas/page.tsx`:

```tsx
import { PendienteDeDiseno } from "@/components/pendiente-de-diseno";

export default function ReglasPage() {
  return (
    <PendienteDeDiseno
      titulo="Reglas de priorización"
      descripcion="Configuración de los criterios que el Contralor aplica para clasificar los casos. Hoy los umbrales están fijos en el código: 5 días para el aviso de vencimiento GES y 30 días para marcar un caso sin movimiento."
    />
  );
}
```

- [ ] **Step 3: Verificar que ningún enlace del sidebar queda roto**

Run: `npm run dev` y hacer clic en los nueve enlaces del sidebar
Expected: las nueve rutas cargan; ninguna muestra 404.

- [ ] **Step 4: Commit**

```bash
git add src/app/reportes src/app/reglas src/components/pendiente-de-diseno.tsx
git commit -m "feat: declarar reportes y reglas como pendientes de diseño"
```

---

### Task 15: Prueba de humo end-to-end

**Files:**
- Create: `e2e/humo.spec.ts`
- Modify: `.gitignore` (agregar artefactos de Playwright)

**Interfaces:**
- Consumes: la aplicación completa por HTTP.
- Produces: nada que consuman otras tareas. Es la verificación final.

El store vive en memoria y las mutaciones persisten mientras el servidor siga corriendo. Por eso el recorrido **no** asume un número fijo de propuestas: lee el estado antes de actuar y comprueba el cambio relativo.

- [ ] **Step 1: Escribir el recorrido**

Crear `e2e/humo.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

test("el dashboard muestra las métricas y el gráfico", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Estado de las listas" })).toBeVisible();
  await expect(page.getByText("Fuera de plazo")).toBeVisible();
  await expect(
    page.getByRole("img", { name: /ingresos y egresos/i }),
  ).toBeVisible();
});

test("aprobar una propuesta la saca de la cola y baja el contador", async ({ page }) => {
  await page.goto("/cola");

  const tarjetas = page.getByRole("article");
  const antes = await tarjetas.count();
  test.skip(antes === 0, "No quedan propuestas pendientes en esta corrida");

  const contadorAntes = await page
    .getByRole("link", { name: /aprobaciones \(\d+\)/i })
    .innerText();
  const pendientesAntes = Number(contadorAntes.match(/\((\d+)\)/)![1]);

  await tarjetas.first().getByRole("button", { name: "Aprobar" }).click();

  await expect(tarjetas).toHaveCount(antes - 1);
  await expect(
    page.getByRole("link", { name: `Aprobaciones (${pendientesAntes - 1})` }),
  ).toBeVisible();
});

test("la propuesta aprobada queda en el registro de auditoría", async ({ page }) => {
  await page.goto("/aprobaciones");

  await expect(page.getByRole("heading", { name: "Aprobaciones" })).toBeVisible();
  await expect(page.getByText("Registro de auditoría")).toBeVisible();
  await expect(page.getByRole("row").first()).toBeVisible();
});

test("la ficha de paciente muestra la trazabilidad y la matriz de fuentes", async ({
  page,
}) => {
  await page.goto("/pacientes");
  await page.getByRole("link", { name: /González/ }).first().click();

  await expect(page).toHaveURL(/\/pacientes\/pac-/);
  await expect(page.getByText(/Recorrido ·/)).toBeVisible();
  await expect(page.getByText("Ruta y cobertura de datos")).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Hito" })).toBeVisible();
});

test("un paciente inexistente muestra la pantalla de no encontrado", async ({ page }) => {
  await page.goto("/pacientes/pac-999");
  await expect(page.getByText("Este paciente no existe")).toBeVisible();
});

test("la consola del recolector lista las fuentes y sus incidencias", async ({ page }) => {
  await page.goto("/agentes/recolector");

  // El nombre de la fuente aparece tanto en su tarjeta de estado como en la
  // columna de la tabla de incidencias: basta con que la primera sea visible.
  await expect(page.getByText("HIS · ficha clínica").first()).toBeVisible();
  await expect(page.getByText("PDF escaneados").first()).toBeVisible();
  await expect(page.getByText(/Requiere revisión humana/)).toBeVisible();
});

test("las secciones sin diseño lo declaran explícitamente", async ({ page }) => {
  await page.goto("/reportes");
  await expect(page.getByText("Pendiente de diseño")).toBeVisible();

  await page.goto("/reglas");
  await expect(page.getByText("Pendiente de diseño")).toBeVisible();
});
```

- [ ] **Step 2: Ignorar los artefactos de Playwright**

Agregar al final de `.gitignore`:

```
/test-results/
/playwright-report/
/blob-report/
/playwright/.cache/
```

- [ ] **Step 3: Correr los e2e**

Run: `npm run test:e2e`
Expected: PASS, 7 tests. Playwright levanta el servidor solo.

- [ ] **Step 4: Correr la verificación completa**

Run: `npx tsc --noEmit && npm run lint && npm test && npm run build`
Expected: sin errores de tipos, sin errores de lint, 87 tests unitarios en verde y build exitoso.

- [ ] **Step 5: Commit**

```bash
git add e2e .gitignore
git commit -m "test: agregar prueba de humo end-to-end"
```

---

## Verificación final

Antes de dar el trabajo por terminado, correr y **mirar la salida real** de cada comando:

```bash
npx tsc --noEmit     # sin errores de tipos
npm run lint         # sin errores de lint
npm test             # 87 tests unitarios en verde
npm run test:e2e     # 7 tests e2e en verde
npm run build        # build de producción exitoso
```

Y recorrer la aplicación en el navegador: las nueve rutas del sidebar cargan, aprobar una propuesta la mueve de la cola al registro de auditoría, y la ficha de paciente muestra el vacío de trazabilidad marcado en rojo.
