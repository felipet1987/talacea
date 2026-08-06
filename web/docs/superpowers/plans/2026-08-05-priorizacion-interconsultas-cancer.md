# Priorización de interconsultas por sospecha de cáncer — Plan de implementación

> **Avance: tareas 1 a 6 hechas (2026-08-05).** La capa de dominio está
> completa y verificada —216 pruebas, `tsc` y `eslint` limpios— en la rama
> `consume-api`, un commit por tarea. Faltan las siete de interfaz: 7 (rutas de
> API), 8 (componentes), 9 (formulario), 10 (páginas y navegación), 11
> (aprobaciones sobre la bitácora), 12 (ficha del paciente) y 13 (recorrido de
> punta a punta). Nada de esto se ve todavía en pantalla: el Priorizador existe
> en el dominio pero no tiene ruta.
>
> Dos desviaciones respecto del texto, ambas anotadas en su tarea: las
> interconsultas no llevan `plazoGesDias` y el episodio nace sin plazo GES
> (enmienda 4); y la segunda pendiente pasa de 0,38 a 0,45, porque con el valor
> del prototipo las cuatro quedaban dos en rojo y dos en verde y la cola nunca
> mostraba el nivel ámbar que la propia prueba de la tarea 4 exige.
>
> **Desbloqueado. En ejecución.** Este plan estuvo detenido esperando que el
> dominio se fuera a Python y volviera. Ya no espera: se ejecuta sobre el store
> en memoria, tal como está escrito.
>
> Las cuatro decisiones que lo bloqueaban quedaron tomadas:
>
> 1. **Base.** Se construye sobre el store en memoria, `consultas.ts` y
>    `mutaciones.ts`, que es lo único ejecutable hoy —la migración a Next va en
>    la fase 1 de 6— y lo que este plan ya detalla. Las fases 3 y 4 de la
>    migración lo reescribirán sobre repositorios Drizzle; se acepta ese costo a
>    cambio de tener la pantalla funcionando ahora.
> 2. **Pacientes.** Se reutiliza el catálogo existente, con nombre y RUT. La
>    anonimización del prototipo se descarta, y el panel conserva el bloque de
>    laboratorio.
> 3. **Vocabulario de riesgo.** Se reutiliza el tipo `Riesgo` para el puntaje del
>    modelo, como estaba escrito. Se asume que el rojo signifique «mucha espera»
>    en una pantalla y «alta probabilidad» en otra; a cambio no se introduce un
>    tercer vocabulario de severidad.
> 4. **GES.** *Esto enmienda el plan.* El episodio que nace al aceptar una
>    interconsulta **no lleva plazo GES**: se crea como episodio común y el plazo
>    se asigna después. El plan original lo hacía nacer con el `plazoGesDias`
>    declarado en la interconsulta. La razón del cambio es no inventar un dato
>    normativo que hoy no tiene origen en la tabla maestra. Afecta a las tareas 4
>    y 6, y se anota en cada una.
>
> La objeción a la tarea 2 —que `prioridad.ts` viviera en el repo equivocado— ya
> no aplica: `2026-08-05-migrar-api-a-nextjs-design.md` deja el dominio en
> TypeScript dentro de `web`, y `lib/dominio/` es justo donde el plan lo pone.
>
> La calibración del seed —doce revisadas con reparto 8/2/2, para que la tasa
> quede en 2/12 y cruce el umbral al rechazar una más— se conserva: es una
> decisión de producto, no un detalle de dónde vive el dato.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Incorporar a la plataforma una sección donde un modelo puntúa interconsultas por sospecha de cáncer y un médico contralor acepta, rechaza o escala cada recomendación, creando el episodio en la lista de espera cuando acepta.

**Architecture:** Dominio nuevo (`Interconsulta`) ligado al catálogo de pacientes existente y, al aceptarse, a un `Episodio` GES. Toda la lógica de umbrales y contadores vive en un módulo puro (`prioridad.ts`) con tests; el store en memoria gana dos colecciones (`interconsultas`, `auditoria`) y una mutación (`revisarInterconsulta`). La auditoría de propuestas y la de interconsultas se unifican en un solo tipo `RegistroAuditoria`, y la página `/aprobaciones` renderiza cada fila según su origen para no perder el detalle actual.

**Tech Stack:** Next.js 16 (App Router, Server Components), React 19, TypeScript, Tailwind v4, Zod 4, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-08-05-priorizacion-interconsultas-cancer-design.md`

## Global Constraints

- **Idioma:** todo el código, comentarios, copy de UI y mensajes de commit en español neutro, registro impersonal. Nada de voseo.
- **Directorio de trabajo:** `web/`. Todos los comandos se corren desde ahí.
- **Umbral de desviación:** `UMBRAL_DESVIACION = 0.2`, exportado desde `src/lib/dominio/tipos.ts`. `hayDesviacion` compara con `>` estricto.
- **Niveles de puntaje:** `> 0,6` rojo; `> 0,4` ámbar; resto verde. Se reutiliza el tipo `Riesgo` existente, no se crea un vocabulario nuevo de severidad.
- **Reloj:** ningún módulo llama a `new Date()` salvo `hoyServidor()` en `src/lib/fecha.ts`. Las fechas se reciben como parámetro o se leen de `store.creadoEn`.
- **Formato numérico:** es-CL con coma decimal, vía `src/lib/numero.ts`. Prohibido `.toFixed().replace('.', ',')`.
- **Color no es el único canal:** todo dato codificado por color lleva además texto o forma. Aplica al nivel de puntaje y al signo de los factores SHAP.
- **Estética:** paleta papel/tinta de `globals.css`. No se porta el azul institucional del prototipo, ni la banda del Ministerio, ni el chip de prototipo.
- **Autor de las revisiones:** la constante `MEDICO_CONTRALOR = "Médico contralor (Oncología)"`. Es un rol humano, distinto del Agente Contralor de software.
- **Comandos:** `npm test` (Vitest, una pasada), `npx vitest run <ruta>` para un archivo, `npm run lint`, `npm run test:e2e` (Playwright).
- **Commits:** uno por tarea, en español, con el prefijo convencional (`feat:`, `test:`, `refactor:`).

---

### Task 1: Formato numérico es-CL

**Files:**
- Create: `src/lib/numero.ts`
- Test: `src/lib/numero.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces: `decimal(valor: number, decimales: number): string`, `porcentaje(valor: number, decimales?: number): string`. `porcentaje` recibe una fracción entre 0 y 1 y devuelve el texto con el signo `%` pegado.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/lib/numero.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { decimal, porcentaje } from "./numero";

describe("decimal", () => {
  it("usa coma decimal", () => {
    expect(decimal(0.782, 3)).toBe("0,782");
  });

  it("usa punto como separador de miles", () => {
    expect(decimal(1204, 0)).toBe("1.204");
  });

  it("rellena decimales faltantes", () => {
    expect(decimal(9.8, 1)).toBe("9,8");
    expect(decimal(7, 2)).toBe("7,00");
  });
});

describe("porcentaje", () => {
  it("convierte la fracción y pega el signo sin espacio", () => {
    expect(porcentaje(0.72)).toBe("72%");
  });

  it("respeta los decimales pedidos", () => {
    expect(porcentaje(0.1667, 1)).toBe("16,7%");
  });

  it("no rompe con cero", () => {
    expect(porcentaje(0)).toBe("0%");
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/lib/numero.test.ts`
Expected: FAIL — `Failed to resolve import "./numero"`.

- [ ] **Step 3: Implementar**

Crear `src/lib/numero.ts`:

```ts
/**
 * Formato numérico es-CL: coma decimal y punto de miles.
 *
 * Se arma con `Intl` y no con `toFixed().replace('.', ',')`, que en cuanto
 * aparece un separador de miles produce un resultado incorrecto. El signo de
 * porcentaje se pega a mano porque el estilo `percent` de es-CL antepone un
 * espacio duro que aquí no se quiere.
 */
export function decimal(valor: number, decimales: number): string {
  return new Intl.NumberFormat("es-CL", {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(valor);
}

/** Recibe una fracción entre 0 y 1: `porcentaje(0.72)` es `"72%"`. */
export function porcentaje(valor: number, decimales = 0): string {
  return `${decimal(valor * 100, decimales)}%`;
}
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npx vitest run src/lib/numero.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/numero.ts src/lib/numero.test.ts
git commit -m "feat: formatear números en es-CL con Intl"
```

---

### Task 2: Tipos del dominio y lógica de prioridad

**Files:**
- Modify: `src/lib/dominio/tipos.ts` (agregar al final)
- Create: `src/lib/dominio/prioridad.ts`
- Test: `src/lib/dominio/prioridad.test.ts`

**Interfaces:**
- Consumes: `Riesgo` de `tipos.ts`.
- Produces: los tipos `DecisionInterconsulta`, `EstadoInterconsulta`, `Urgencia`, `FactorShap`, `PrediccionModelo`, `Interconsulta`, `MetricasModelo`, la constante `UMBRAL_DESVIACION`, y de `prioridad.ts`: `nivelPrioridad(probabilidad: number): Riesgo`, `contarDecisiones(ics: Interconsulta[]): ConteoDecisiones`, `tasaRechazo(ics: Interconsulta[]): number`, `hayDesviacion(tasa: number): boolean`.

- [ ] **Step 1: Agregar los tipos**

Añadir al final de `src/lib/dominio/tipos.ts`:

```ts
export type DecisionInterconsulta = "aceptada" | "rechazada" | "escalada";
export type EstadoInterconsulta = "pendiente" | "revisada";
export type Urgencia = "urgente" | "semi-urgente" | "no-urgente";

/** Tasa de rechazo médico sobre la cual se sospecha desviación del modelo. */
export const UMBRAL_DESVIACION = 0.2;

export const ETIQUETA_DECISION: Record<DecisionInterconsulta, string> = {
  aceptada: "Aceptada",
  rechazada: "Rechazada",
  escalada: "Escalada",
};

export const ETIQUETA_URGENCIA: Record<Urgencia, string> = {
  urgente: "Urgente",
  "semi-urgente": "Semi-urgente",
  "no-urgente": "No urgente",
};

/** Contribución de una variable a la predicción. El signo es la dirección. */
export interface FactorShap {
  variable: string;
  peso: number;
}

export interface PrediccionModelo {
  /** Probabilidad de cáncer, entre 0 y 1. */
  probabilidadCancer: number;
  urgencia: Urgencia;
  diagnosticos: Array<{ nombre: string; probabilidad: number }>;
  factores: FactorShap[];
}

export interface Interconsulta {
  id: string;
  pacienteId: string;
  motivoConsulta: string;
  comorbilidades: string;
  laboratorio: {
    hemoglobina: number;
    leucocitos: number;
    creatinina: number;
  };
  /**
   * Datos del episodio que se creará al aceptar. Viven aquí porque sin ellos
   * no se puede construir un `Episodio` válido en ese momento.
   */
  especialidad: string;
  establecimiento: string;
  plazoGesDias: number;
  prediccion: PrediccionModelo;
  estado: EstadoInterconsulta;
  decision: DecisionInterconsulta | null;
  fechaIngreso: string;
  fechaRevision: string | null;
  justificacion: string | null;
  /** Episodio generado al aceptar. `null` mientras no se acepte. */
  episodioId: string | null;
}

/**
 * Propiedades del modelo, no de su uso. Los contadores de decisiones no viven
 * aquí: se derivan de las interconsultas revisadas.
 */
export interface MetricasModelo {
  aucRoc: number;
  sensibilidad: number;
  especificidad: number;
  ultimoReentrenamiento: string;
  proximoReentrenamiento: string;
}
```

- [ ] **Step 2: Escribir el test que falla**

Crear `src/lib/dominio/prioridad.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { DecisionInterconsulta, Interconsulta } from "./tipos";
import { contarDecisiones, hayDesviacion, nivelPrioridad, tasaRechazo } from "./prioridad";

/** Interconsulta mínima: solo importan el estado y la decisión. */
function ic(decision: DecisionInterconsulta | null): Interconsulta {
  return {
    id: "ic-x",
    pacienteId: "pac-1",
    motivoConsulta: "Motivo",
    comorbilidades: "Ninguna",
    laboratorio: { hemoglobina: 13, leucocitos: 7, creatinina: 1 },
    especialidad: "Oncología",
    establecimiento: "Hospital Regional",
    plazoGesDias: 30,
    prediccion: {
      probabilidadCancer: 0.5,
      urgencia: "semi-urgente",
      diagnosticos: [],
      factores: [],
    },
    estado: decision === null ? "pendiente" : "revisada",
    decision,
    fechaIngreso: "2026-08-01",
    fechaRevision: decision === null ? null : "2026-08-02",
    justificacion: null,
    episodioId: null,
  };
}

describe("nivelPrioridad", () => {
  it("sobre 0,6 es rojo", () => {
    expect(nivelPrioridad(0.72)).toBe("rojo");
  });

  it("entre 0,4 y 0,6 es ámbar", () => {
    expect(nivelPrioridad(0.5)).toBe("ambar");
  });

  it("0,4 o menos es verde", () => {
    expect(nivelPrioridad(0.4)).toBe("verde");
    expect(nivelPrioridad(0.12)).toBe("verde");
  });

  it("los bordes son estrictos: 0,6 todavía es ámbar", () => {
    expect(nivelPrioridad(0.6)).toBe("ambar");
  });
});

describe("contarDecisiones", () => {
  it("cuenta cada decisión y solo las revisadas", () => {
    const conteo = contarDecisiones([
      ic("aceptada"),
      ic("aceptada"),
      ic("rechazada"),
      ic("escalada"),
      ic(null),
    ]);
    expect(conteo).toEqual({
      aceptadas: 2,
      rechazadas: 1,
      escaladas: 1,
      revisadas: 4,
    });
  });
});

describe("tasaRechazo", () => {
  it("divide las rechazadas por las revisadas", () => {
    const ics = [ic("aceptada"), ic("aceptada"), ic("rechazada"), ic(null)];
    expect(tasaRechazo(ics)).toBeCloseTo(1 / 3);
  });

  it("sin revisadas devuelve cero en vez de dividir por cero", () => {
    expect(tasaRechazo([ic(null)])).toBe(0);
    expect(tasaRechazo([])).toBe(0);
  });
});

describe("hayDesviacion", () => {
  it("el umbral exacto todavía no es desviación", () => {
    expect(hayDesviacion(0.2)).toBe(false);
  });

  it("por sobre el umbral sí lo es", () => {
    expect(hayDesviacion(0.2308)).toBe(true);
  });
});
```

- [ ] **Step 3: Correr el test y verificar que falla**

Run: `npx vitest run src/lib/dominio/prioridad.test.ts`
Expected: FAIL — no se resuelve `./prioridad`.

- [ ] **Step 4: Implementar**

Crear `src/lib/dominio/prioridad.ts`:

```ts
import { UMBRAL_DESVIACION, type Interconsulta, type Riesgo } from "./tipos";

export interface ConteoDecisiones {
  aceptadas: number;
  rechazadas: number;
  escaladas: number;
  /** Total con decisión tomada. Es el denominador de la tasa de rechazo. */
  revisadas: number;
}

/**
 * Traduce el puntaje del modelo a los tres niveles que la app ya usa, en vez
 * de introducir un vocabulario de severidad paralelo.
 */
export function nivelPrioridad(probabilidad: number): Riesgo {
  if (probabilidad > 0.6) return "rojo";
  if (probabilidad > 0.4) return "ambar";
  return "verde";
}

export function contarDecisiones(ics: Interconsulta[]): ConteoDecisiones {
  const cuenta = (d: Interconsulta["decision"]) =>
    ics.filter((ic) => ic.decision === d).length;

  const aceptadas = cuenta("aceptada");
  const rechazadas = cuenta("rechazada");
  const escaladas = cuenta("escalada");

  return {
    aceptadas,
    rechazadas,
    escaladas,
    revisadas: aceptadas + rechazadas + escaladas,
  };
}

/**
 * Proporción de recomendaciones que el médico contralor rechazó. Es la señal
 * de desviación: si el modelo se desalinea, las personas lo contradicen más.
 */
export function tasaRechazo(ics: Interconsulta[]): number {
  const { rechazadas, revisadas } = contarDecisiones(ics);
  if (revisadas === 0) return 0;
  return rechazadas / revisadas;
}

export function hayDesviacion(tasa: number): boolean {
  return tasa > UMBRAL_DESVIACION;
}
```

- [ ] **Step 5: Correr el test y verificar que pasa**

Run: `npx vitest run src/lib/dominio/prioridad.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 6: Commit**

```bash
git add src/lib/dominio/tipos.ts src/lib/dominio/prioridad.ts src/lib/dominio/prioridad.test.ts
git commit -m "feat: modelar la interconsulta y su nivel de prioridad"
```

---

### Task 3: Bitácora de auditoría unificada

Hasta ahora el registro de auditoría era implícito: la página `/aprobaciones` leía las propuestas resueltas. Esta tarea lo hace explícito con un tipo propio, para que las revisiones de interconsulta puedan escribir en el mismo lugar.

**Files:**
- Modify: `src/lib/dominio/tipos.ts` (agregar al final)
- Modify: `src/lib/data/seed.ts` (interfaz `DatosSeed`, y `crearSeed`)
- Modify: `src/lib/store/mutaciones.ts`
- Modify: `src/lib/store/mutaciones.test.ts`
- Modify: `src/lib/data/seed.test.ts`

**Interfaces:**
- Consumes: los tipos de la Tarea 2.
- Produces: `OrigenAuditoria`, `RegistroAuditoria`; `DatosSeed.auditoria: RegistroAuditoria[]`; la función interna `registrarAuditoria(entrada)` en `mutaciones.ts`, que asigna el id correlativo `aud-N`.

- [ ] **Step 1: Agregar el tipo**

Añadir al final de `src/lib/dominio/tipos.ts`:

```ts
export type OrigenAuditoria = "propuesta" | "interconsulta";

/**
 * Asiento de la bitácora: qué pasó, cuándo y quién lo hizo. El detalle propio
 * de cada origen no se aplana aquí; se lee del objeto que `referenciaId`
 * apunta, para que la fila de propuesta no pierda lo que hoy muestra.
 */
export interface RegistroAuditoria {
  id: string;
  /** Fecha en formato YYYY-MM-DD. */
  fecha: string;
  origen: OrigenAuditoria;
  /** Id de la propuesta o de la interconsulta que originó el registro. */
  referenciaId: string;
  accion: string;
  autor: string;
  detalle: string;
}
```

- [ ] **Step 2: Escribir los tests que fallan**

Añadir a `src/lib/store/mutaciones.test.ts` (dentro del archivo, siguiendo su estilo; si no existe un `describe` de auditoría, crear uno nuevo al final):

```ts
describe("bitácora de auditoría", () => {
  it("resolver una propuesta deja un asiento con quién y qué", () => {
    const antes = obtenerStore().auditoria.length;
    resolverPropuesta("prop-1", { estado: "aprobada" });

    const { auditoria } = obtenerStore();
    expect(auditoria.length).toBe(antes + 1);

    const ultimo = auditoria[auditoria.length - 1];
    expect(ultimo.origen).toBe("propuesta");
    expect(ultimo.referenciaId).toBe("prop-1");
    expect(ultimo.autor).toBe("Gestora de lista de espera");
    expect(ultimo.accion).toMatch(/aprobada/i);
  });

  it("una propuesta ya resuelta no vuelve a escribir en la bitácora", () => {
    resolverPropuesta("prop-1", { estado: "aprobada" });
    const antes = obtenerStore().auditoria.length;

    resolverPropuesta("prop-1", { estado: "rechazada" });
    expect(obtenerStore().auditoria.length).toBe(antes);
  });

  it("los ids de la bitácora no se repiten", () => {
    resolverPropuesta("prop-1", { estado: "aprobada" });
    resolverPropuesta("prop-2", { estado: "rechazada" });

    const ids = obtenerStore().auditoria.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
```

Verificar que el archivo importe `obtenerStore` desde `@/lib/store/store`; si no, agregar el import.

Añadir a `src/lib/data/seed.test.ts`:

```ts
it("la bitácora nace con un asiento por cada propuesta ya resuelta", () => {
  const { auditoria, propuestas } = crearSeed(HOY);
  const resueltas = propuestas.filter((p) => p.estado !== "pendiente");

  expect(resueltas.length).toBeGreaterThan(0);
  const dePropuestas = auditoria.filter((r) => r.origen === "propuesta");
  expect(dePropuestas.length).toBe(resueltas.length);
  expect(new Set(dePropuestas.map((r) => r.referenciaId))).toEqual(
    new Set(resueltas.map((p) => p.id)),
  );
});
```

- [ ] **Step 3: Correr los tests y verificar que fallan**

Run: `npx vitest run src/lib/store/mutaciones.test.ts src/lib/data/seed.test.ts`
Expected: FAIL — `auditoria` no existe en el store ni en `DatosSeed`.

- [ ] **Step 4: Agregar la colección al seed**

En `src/lib/data/seed.ts`, agregar `RegistroAuditoria` al bloque de imports de tipos y el campo a la interfaz:

```ts
export interface DatosSeed {
  pacientes: Paciente[];
  episodios: Episodio[];
  propuestas: Propuesta[];
  fuentes: Fuente[];
  incidencias: Incidencia[];
  auditoria: RegistroAuditoria[];
}
```

Dentro de `crearSeed`, después de construir `propuestas` y antes del `return`, agregar:

```ts
  // Un asiento por cada propuesta que nace resuelta: la bitácora no puede
  // mostrar menos historia de la que la app ya muestra en /aprobaciones.
  const auditoria: RegistroAuditoria[] = propuestas
    .filter((p) => p.estado !== "pendiente")
    .map((p, i) => ({
      id: `aud-${i + 1}`,
      fecha: p.fechaResolucion!,
      origen: "propuesta" as const,
      referenciaId: p.id,
      accion: `Propuesta ${p.id} ${p.estado}`,
      autor: p.resolutor!,
      detalle: p.nota ?? p.accionPropuesta,
    }));
```

Y devolverla:

```ts
  return { pacientes, episodios, propuestas, fuentes, incidencias, auditoria };
```

- [ ] **Step 5: Escribir en la bitácora desde las mutaciones**

En `src/lib/store/mutaciones.ts`, agregar `RegistroAuditoria` al import de tipos y, sobre `resolverPropuesta`, la función interna:

```ts
/**
 * Único punto de escritura de la bitácora. Todas las mutaciones que toman una
 * decisión pasan por aquí, para que ninguna quede sin asiento.
 */
function registrarAuditoria(entrada: Omit<RegistroAuditoria, "id">): RegistroAuditoria {
  const store = obtenerStore();
  // El correlativo se calcula sobre el largo actual: los asientos solo se
  // agregan, nunca se borran, así que no se repite.
  const registro: RegistroAuditoria = {
    id: `aud-${store.auditoria.length + 1}`,
    ...entrada,
  };
  store.auditoria.push(registro);
  return registro;
}
```

Dentro de `resolverPropuesta`, justo antes del `return propuesta;`:

```ts
  registrarAuditoria({
    fecha: propuesta.fechaResolucion,
    origen: "propuesta",
    referenciaId: propuesta.id,
    accion: `Propuesta ${propuesta.id} ${propuesta.estado}`,
    autor: RESOLUTOR,
    detalle: propuesta.nota ?? propuesta.accionPropuesta,
  });
```

- [ ] **Step 6: Correr los tests y verificar que pasan**

Run: `npx vitest run src/lib/store/mutaciones.test.ts src/lib/data/seed.test.ts`
Expected: PASS.

Nota: `crearSeed` genera ids `aud-1..aud-N` y `registrarAuditoria` continúa desde `length + 1`. El test de ids únicos cubre que no colisionen.

- [ ] **Step 7: Correr la suite completa**

Run: `npm test`
Expected: PASS. Si algún test comparaba `crearSeed(...)` contra un objeto literal completo, ajustarlo para incluir `auditoria`.

- [ ] **Step 8: Commit**

```bash
git add src/lib/dominio/tipos.ts src/lib/data/seed.ts src/lib/data/seed.test.ts src/lib/store/mutaciones.ts src/lib/store/mutaciones.test.ts
git commit -m "feat: registrar las decisiones en una bitácora de auditoría explícita"
```

---

### Task 4: Seed de interconsultas

**Files:**
- Modify: `src/lib/data/seed.ts`
- Modify: `src/lib/data/seed.test.ts`

**Interfaces:**
- Consumes: `Interconsulta` (Tarea 2), `tasaRechazo` y `hayDesviacion` (Tarea 2).
- Produces: `DatosSeed.interconsultas: Interconsulta[]` y `DatosSeed.metricasModelo: MetricasModelo`. Ids `ic-1..ic-12` para las históricas e `ic-p-1..ic-p-4` para las pendientes.

- [ ] **Step 1: Escribir los tests que fallan**

Añadir a `src/lib/data/seed.test.ts`:

```ts
describe("interconsultas del seed", () => {
  it("toda interconsulta apunta a un paciente existente", () => {
    const { interconsultas, pacientes } = crearSeed(HOY);
    const ids = new Set(pacientes.map((p) => p.id));
    expect(interconsultas.every((ic) => ids.has(ic.pacienteId))).toBe(true);
  });

  it("las revisadas están ligadas a un episodio existente o no lo requieren", () => {
    const { interconsultas, episodios } = crearSeed(HOY);
    const ids = new Set(episodios.map((e) => e.id));

    for (const ic of interconsultas.filter((x) => x.decision === "aceptada")) {
      expect(ic.episodioId).not.toBeNull();
      expect(ids.has(ic.episodioId!)).toBe(true);
    }
    for (const ic of interconsultas.filter((x) => x.decision !== "aceptada")) {
      expect(ic.episodioId).toBeNull();
    }
  });

  it("las pendientes no traen decisión ni fecha de revisión", () => {
    const { interconsultas } = crearSeed(HOY);
    const pendientes = interconsultas.filter((ic) => ic.estado === "pendiente");

    expect(pendientes.length).toBe(4);
    for (const ic of pendientes) {
      expect(ic.decision).toBeNull();
      expect(ic.fechaRevision).toBeNull();
      expect(ic.episodioId).toBeNull();
    }
  });

  it("hay pendientes de los tres niveles de prioridad", () => {
    const { interconsultas } = crearSeed(HOY);
    const niveles = new Set(
      interconsultas
        .filter((ic) => ic.estado === "pendiente")
        .map((ic) => nivelPrioridad(ic.prediccion.probabilidadCancer)),
    );
    expect(niveles).toEqual(new Set(["rojo", "ambar", "verde"]));
  });

  it("la tasa de rechazo arranca bajo el umbral", () => {
    const { interconsultas } = crearSeed(HOY);
    expect(tasaRechazo(interconsultas)).toBeCloseTo(2 / 12);
    expect(hayDesviacion(tasaRechazo(interconsultas))).toBe(false);
  });

  it("rechazar una recomendación más cruza el umbral", () => {
    const { interconsultas } = crearSeed(HOY);
    const pendiente = interconsultas.find((ic) => ic.estado === "pendiente")!;
    const despues = interconsultas.map((ic) =>
      ic.id === pendiente.id
        ? { ...ic, estado: "revisada" as const, decision: "rechazada" as const }
        : ic,
    );

    expect(tasaRechazo(despues)).toBeCloseTo(3 / 13);
    expect(hayDesviacion(tasaRechazo(despues))).toBe(true);
  });

  it("los factores SHAP traen pesos en ambas direcciones", () => {
    const { interconsultas } = crearSeed(HOY);
    const pesos = interconsultas.flatMap((ic) =>
      ic.prediccion.factores.map((f) => f.peso),
    );
    expect(pesos.some((p) => p > 0)).toBe(true);
    expect(pesos.some((p) => p < 0)).toBe(true);
  });
});
```

Agregar al bloque de imports del archivo:

```ts
import { hayDesviacion, nivelPrioridad, tasaRechazo } from "@/lib/dominio/prioridad";
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npx vitest run src/lib/data/seed.test.ts`
Expected: FAIL — `interconsultas` no existe en `DatosSeed`.

- [ ] **Step 3: Agregar los cuatro pacientes de las interconsultas pendientes**

En `src/lib/data/seed.ts`, agregar al final del arreglo `PACIENTES` (nunca al principio: la asignación de episodios usa el índice y reordenar cambiaría todos los casos existentes):

```ts
  { nombre: "Sergio Iván Moraga Tapia", rut: 9345612, edad: 58, prevision: "FONASA B" },
  { nombre: "Marcela Andrea Godoy Reyes", rut: 16789234, edad: 42, prevision: "FONASA C" },
  { nombre: "Raúl Vicente Espinoza Muñoz", rut: 6234891, edad: 71, prevision: "FONASA A" },
  { nombre: "Daniela Paz Herrera Campos", rut: 19234567, edad: 29, prevision: "FONASA D" },
```

- [ ] **Step 4: Definir las plantillas de interconsulta**

Agregar a `src/lib/data/seed.ts`, antes de `crearSeed`:

```ts
const METRICAS_MODELO: MetricasModelo = {
  aucRoc: 0.782,
  sensibilidad: 0.85,
  especificidad: 0.71,
  ultimoReentrenamiento: "28-07-2026",
  proximoReentrenamiento: "28-08-2026",
};

/**
 * Interconsultas ya revisadas, ligadas por índice a los episodios existentes.
 * El reparto —ocho aceptadas, dos rechazadas, dos escaladas— deja la tasa de
 * rechazo en 2/12, justo bajo el umbral de 20%: al rechazar una recomendación
 * más desde la pantalla, pasa a 3/13 y la alerta de desviación aparece.
 */
const INTERCONSULTAS_REVISADAS: Array<{
  indice: number;
  motivo: string;
  comorbilidades: string;
  probabilidad: number;
  decision: DecisionInterconsulta;
  diasIngreso: number;
  diasRevision: number;
  justificacion: string | null;
}> = [
  { indice: 0, motivo: "Nódulo mamario palpable de 2 cm", comorbilidades: "Hipertensión arterial", probabilidad: 0.81, decision: "aceptada", diasIngreso: 64, diasRevision: 63, justificacion: null },
  { indice: 1, motivo: "Rectorragia intermitente, 8 semanas", comorbilidades: "Diabetes mellitus tipo 2", probabilidad: 0.74, decision: "aceptada", diasIngreso: 75, diasRevision: 74, justificacion: null },
  { indice: 2, motivo: "Disfagia progresiva a sólidos", comorbilidades: "Reflujo gastroesofágico", probabilidad: 0.69, decision: "aceptada", diasIngreso: 32, diasRevision: 31, justificacion: null },
  { indice: 3, motivo: "Lesión pigmentada de bordes irregulares", comorbilidades: "Ninguna", probabilidad: 0.66, decision: "aceptada", diasIngreso: 58, diasRevision: 57, justificacion: null },
  { indice: 4, motivo: "Adenopatía cervical persistente, 6 semanas", comorbilidades: "Ex fumador", probabilidad: 0.71, decision: "aceptada", diasIngreso: 490, diasRevision: 489, justificacion: null },
  { indice: 5, motivo: "Hematuria macroscópica sin dolor", comorbilidades: "Hipertensión arterial", probabilidad: 0.77, decision: "aceptada", diasIngreso: 340, diasRevision: 339, justificacion: null },
  { indice: 6, motivo: "Tos con expectoración hemoptoica", comorbilidades: "EPOC", probabilidad: 0.63, decision: "aceptada", diasIngreso: 40, diasRevision: 39, justificacion: null },
  { indice: 7, motivo: "Masa abdominal palpable en hipocondrio derecho", comorbilidades: "Obesidad", probabilidad: 0.79, decision: "aceptada", diasIngreso: 120, diasRevision: 119, justificacion: null },
  { indice: 8, motivo: "Cefalea matinal de dos semanas", comorbilidades: "Migraña conocida", probabilidad: 0.44, decision: "rechazada", diasIngreso: 20, diasRevision: 19, justificacion: "Patrón compatible con la migraña que la paciente ya tiene en control. Se indica seguimiento en atención primaria." },
  { indice: 9, motivo: "Baja de peso de 3 kg en seis meses", comorbilidades: "Hipotiroidismo", probabilidad: 0.47, decision: "rechazada", diasIngreso: 26, diasRevision: 25, justificacion: "La baja de peso se explica por el ajuste reciente de levotiroxina." },
  { indice: 10, motivo: "Dolor lumbar con antecedente oncológico familiar", comorbilidades: "Artrosis", probabilidad: 0.55, decision: "escalada", diasIngreso: 14, diasRevision: 13, justificacion: "Escalada para segunda opinión: el antecedente familiar no está documentado." },
  { indice: 11, motivo: "Prurito persistente sin lesión cutánea", comorbilidades: "Insuficiencia renal crónica", probabilidad: 0.52, decision: "escalada", diasIngreso: 18, diasRevision: 17, justificacion: "Escalada para segunda opinión: conviene descartar causa renal antes de derivar." },
];

/** Las tres del prototipo más una cuarta de puntaje bajo. */
const INTERCONSULTAS_PENDIENTES: Array<{
  /** Índice dentro de los cuatro pacientes agregados al final del catálogo. */
  pacienteExtra: number;
  motivo: string;
  comorbilidades: string;
  laboratorio: { hemoglobina: number; leucocitos: number; creatinina: number };
  especialidad: string;
  plazoGesDias: number;
  probabilidad: number;
  urgencia: Urgencia;
  diagnosticos: Array<{ nombre: string; probabilidad: number }>;
  factores: FactorShap[];
  diasIngreso: number;
}> = [
  {
    pacienteExtra: 0,
    motivo: "Hematuria persistente, 6 semanas",
    comorbilidades: "Hipertensión arterial, diabetes mellitus tipo 2",
    laboratorio: { hemoglobina: 9.8, leucocitos: 7.2, creatinina: 1.8 },
    especialidad: "Urología",
    plazoGesDias: 30,
    probabilidad: 0.72,
    urgencia: "urgente",
    diagnosticos: [
      { nombre: "Cáncer de vejiga", probabilidad: 0.65 },
      { nombre: "Cáncer renal", probabilidad: 0.18 },
      { nombre: "Infección del tracto urinario", probabilidad: 0.17 },
    ],
    factores: [
      { variable: "Hematuria", peso: 0.35 },
      { variable: "Edad 58 años", peso: 0.18 },
      { variable: "Hemoglobina baja", peso: 0.15 },
      { variable: "Creatinina elevada", peso: 0.04 },
    ],
    diasIngreso: 4,
  },
  {
    pacienteExtra: 1,
    motivo: "Tos seca persistente, 4 semanas, no fumadora",
    comorbilidades: "Ninguna",
    laboratorio: { hemoglobina: 13.2, leucocitos: 6.8, creatinina: 0.9 },
    especialidad: "Broncopulmonar",
    plazoGesDias: 30,
    probabilidad: 0.38,
    urgencia: "semi-urgente",
    diagnosticos: [
      { nombre: "Tos post-viral", probabilidad: 0.42 },
      { nombre: "Asma", probabilidad: 0.35 },
      { nombre: "Cáncer de pulmón", probabilidad: 0.18 },
      { nombre: "Reflujo gastroesofágico", probabilidad: 0.05 },
    ],
    factores: [
      { variable: "Tos persistente", peso: 0.22 },
      { variable: "Edad 42 años", peso: -0.08 },
      { variable: "No fumadora", peso: -0.12 },
      { variable: "Laboratorio normal", peso: -0.15 },
    ],
    diasIngreso: 3,
  },
  {
    pacienteExtra: 2,
    motivo: "Baja de peso de 8 kg en 3 meses, astenia",
    comorbilidades: "EPOC, ex fumador",
    laboratorio: { hemoglobina: 10.1, leucocitos: 8.9, creatinina: 1.2 },
    especialidad: "Broncopulmonar",
    plazoGesDias: 30,
    probabilidad: 0.68,
    urgencia: "urgente",
    diagnosticos: [
      { nombre: "Cáncer de pulmón", probabilidad: 0.58 },
      { nombre: "Cáncer de páncreas", probabilidad: 0.16 },
      { nombre: "Cáncer gástrico", probabilidad: 0.12 },
      { nombre: "Síndrome consuntivo de otra causa", probabilidad: 0.14 },
    ],
    factores: [
      { variable: "Baja de peso", peso: 0.32 },
      { variable: "Edad 71 años", peso: 0.28 },
      { variable: "Antecedente tabáquico", peso: 0.18 },
      { variable: "Hemoglobina baja", peso: 0.12 },
    ],
    diasIngreso: 2,
  },
  {
    pacienteExtra: 3,
    motivo: "Nódulo tiroideo de 8 mm hallado en ecografía",
    comorbilidades: "Ninguna",
    laboratorio: { hemoglobina: 13.8, leucocitos: 6.1, creatinina: 0.8 },
    especialidad: "Endocrinología",
    plazoGesDias: 60,
    probabilidad: 0.21,
    urgencia: "no-urgente",
    diagnosticos: [
      { nombre: "Nódulo tiroideo benigno", probabilidad: 0.72 },
      { nombre: "Tiroiditis", probabilidad: 0.15 },
      { nombre: "Cáncer de tiroides", probabilidad: 0.13 },
    ],
    factores: [
      { variable: "Nódulo menor a 1 cm", peso: -0.24 },
      { variable: "Edad 29 años", peso: -0.18 },
      { variable: "Sin antecedentes familiares", peso: -0.11 },
      { variable: "Hallazgo incidental", peso: 0.09 },
    ],
    diasIngreso: 6,
  },
];
```

Agregar `DecisionInterconsulta`, `FactorShap`, `Interconsulta`, `MetricasModelo` y `Urgencia` al import de tipos del archivo.

- [ ] **Step 5: Construir las interconsultas en `crearSeed`**

Dentro de `crearSeed`, después de `auditoria` y antes del `return`:

```ts
  // Las revisadas se reparten en los episodios existentes: cada una es la
  // derivación que dio origen a ese episodio, con el puntaje que tuvo entonces.
  const revisadas: Interconsulta[] = INTERCONSULTAS_REVISADAS.map((r, i) => {
    const episodio = episodios[r.indice];
    return {
      id: `ic-${i + 1}`,
      pacienteId: episodio.pacienteId,
      motivoConsulta: r.motivo,
      comorbilidades: r.comorbilidades,
      laboratorio: { hemoglobina: 11.4, leucocitos: 7.5, creatinina: 1.1 },
      especialidad: episodio.especialidad,
      establecimiento: episodio.establecimiento,
      plazoGesDias: episodio.plazoGesDias ?? 30,
      prediccion: {
        probabilidadCancer: r.probabilidad,
        urgencia: r.probabilidad > 0.6 ? "urgente" : "semi-urgente",
        diagnosticos: [],
        factores: [
          { variable: "Motivo de derivación", peso: 0.24 },
          {
            variable: `Edad ${pacientes.find((pa) => pa.id === episodio.pacienteId)!.edad} años`,
            peso: 0.12,
          },
          { variable: "Comorbilidad registrada", peso: -0.06 },
        ],
      },
      estado: "revisada" as const,
      decision: r.decision,
      fechaIngreso: fechaRelativa(hoy, -r.diasIngreso),
      fechaRevision: fechaRelativa(hoy, -r.diasRevision),
      justificacion: r.justificacion,
      episodioId: r.decision === "aceptada" ? episodio.id : null,
    };
  });

  const pendientes: Interconsulta[] = INTERCONSULTAS_PENDIENTES.map((p, i) => ({
    id: `ic-p-${i + 1}`,
    // Los cuatro pacientes de las pendientes son los últimos del catálogo.
    pacienteId: pacientes[pacientes.length - 4 + p.pacienteExtra].id,
    motivoConsulta: p.motivo,
    comorbilidades: p.comorbilidades,
    laboratorio: p.laboratorio,
    especialidad: p.especialidad,
    establecimiento: "Hospital Regional",
    plazoGesDias: p.plazoGesDias,
    prediccion: {
      probabilidadCancer: p.probabilidad,
      urgencia: p.urgencia,
      diagnosticos: p.diagnosticos,
      factores: p.factores,
    },
    estado: "pendiente" as const,
    decision: null,
    fechaIngreso: fechaRelativa(hoy, -p.diasIngreso),
    fechaRevision: null,
    justificacion: null,
    episodioId: null,
  }));

  const interconsultas = [...revisadas, ...pendientes];
```

Actualizar la interfaz y el retorno:

```ts
export interface DatosSeed {
  pacientes: Paciente[];
  episodios: Episodio[];
  propuestas: Propuesta[];
  fuentes: Fuente[];
  incidencias: Incidencia[];
  auditoria: RegistroAuditoria[];
  interconsultas: Interconsulta[];
  metricasModelo: MetricasModelo;
}
```

```ts
  return {
    pacientes,
    episodios,
    propuestas,
    fuentes,
    incidencias,
    auditoria,
    interconsultas,
    metricasModelo: METRICAS_MODELO,
  };
```

- [ ] **Step 6: Agregar los asientos de las revisadas a la bitácora**

En `crearSeed`, después de construir `interconsultas`, extender `auditoria`. Como `auditoria` se declaró con `const`, cambiar su construcción para concatenar:

```ts
  auditoria.push(
    ...revisadas.map((ic, i) => ({
      id: `aud-ic-${i + 1}`,
      fecha: ic.fechaRevision!,
      origen: "interconsulta" as const,
      referenciaId: ic.id,
      accion: `Interconsulta ${ic.id} revisada: ${ic.decision}`,
      autor: MEDICO_CONTRALOR,
      detalle:
        ic.justificacion ??
        `El médico contralor ${ic.decision === "aceptada" ? "aceptó" : ic.decision === "rechazada" ? "rechazó" : "escaló"} la recomendación del modelo`,
    })),
  );
```

Definir la constante junto a las demás del archivo:

```ts
/** Quién revisa las interconsultas. En un sistema real vendría de la sesión. */
export const MEDICO_CONTRALOR = "Médico contralor (Oncología)";
```

Los ids `aud-ic-N` no colisionan con los `aud-N` de las propuestas ni con los que `registrarAuditoria` genera en tiempo de ejecución, que usan el largo total del arreglo. Para que ese cálculo no produzca duplicados, cambiar `registrarAuditoria` a un contador que busque el primer id libre:

```ts
function registrarAuditoria(entrada: Omit<RegistroAuditoria, "id">): RegistroAuditoria {
  const store = obtenerStore();
  // El correlativo lleva prefijo propio: los ids del seed usan otros, así que
  // contar el largo del arreglo podría chocar con uno ya existente.
  const registro: RegistroAuditoria = {
    id: `aud-run-${store.auditoria.length + 1}`,
    ...entrada,
  };
  store.auditoria.push(registro);
  return registro;
}
```

- [ ] **Step 7: Correr los tests**

Run: `npx vitest run src/lib/data/seed.test.ts src/lib/store/mutaciones.test.ts`
Expected: PASS.

- [ ] **Step 8: Correr la suite completa y arreglar lo que rompa**

Run: `npm test`
Expected: PASS. Los cuatro pacientes nuevos pueden romper tests que asuman un total de doce; ajustar esas afirmaciones a la cifra nueva o, mejor, a una comparación derivada.

- [ ] **Step 9: Commit**

```bash
git add src/lib/data/seed.ts src/lib/data/seed.test.ts src/lib/store/mutaciones.ts
git commit -m "feat: sembrar interconsultas con la tasa de rechazo calibrada al umbral"
```

---

### Task 5: Consultas de lectura

**Files:**
- Modify: `src/lib/store/consultas.ts`
- Modify: `src/lib/store/consultas.test.ts`

**Interfaces:**
- Consumes: todo lo anterior.
- Produces:
  - `ItemInterconsulta { interconsulta: Interconsulta; paciente: Paciente; nivel: Riesgo }`
  - `obtenerInterconsultas(): ItemInterconsulta[]` — pendientes primero, luego por puntaje descendente.
  - `obtenerInterconsulta(id: string): ItemInterconsulta | null`
  - `MetricasPriorizacion { modelo: MetricasModelo; conteo: ConteoDecisiones; tasaRechazo: number; desviacion: boolean; pendientes: number }`
  - `obtenerMetricasPriorizacion(): MetricasPriorizacion`
  - `EntradaBitacora` (unión discriminada) y `obtenerBitacora(origen?: OrigenAuditoria): EntradaBitacora[]`
  - `ResumenNavegacion.interconsultasPendientes: number` y `.interconsultasUrgentes: number`

- [ ] **Step 1: Escribir los tests que fallan**

Añadir a `src/lib/store/consultas.test.ts`:

```ts
describe("obtenerInterconsultas", () => {
  it("pone las pendientes primero", () => {
    const items = obtenerInterconsultas();
    const estados = items.map((i) => i.interconsulta.estado);
    const ultimaPendiente = estados.lastIndexOf("pendiente");
    expect(estados.slice(0, ultimaPendiente + 1).every((e) => e === "pendiente")).toBe(true);
  });

  it("dentro de las pendientes ordena por puntaje descendente", () => {
    const pendientes = obtenerInterconsultas().filter(
      (i) => i.interconsulta.estado === "pendiente",
    );
    const puntajes = pendientes.map((i) => i.interconsulta.prediccion.probabilidadCancer);
    expect([...puntajes].sort((a, b) => b - a)).toEqual(puntajes);
  });

  it("cada item trae su paciente y su nivel", () => {
    const item = obtenerInterconsultas()[0];
    expect(item.paciente.id).toBe(item.interconsulta.pacienteId);
    expect(["rojo", "ambar", "verde"]).toContain(item.nivel);
  });
});

describe("obtenerInterconsulta", () => {
  it("devuelve null si no existe", () => {
    expect(obtenerInterconsulta("ic-inexistente")).toBeNull();
  });

  it("devuelve la interconsulta con su paciente", () => {
    const item = obtenerInterconsulta("ic-p-1");
    expect(item).not.toBeNull();
    expect(item!.interconsulta.id).toBe("ic-p-1");
  });
});

describe("obtenerMetricasPriorizacion", () => {
  it("deriva los contadores de las interconsultas revisadas", () => {
    const m = obtenerMetricasPriorizacion();
    expect(m.conteo.revisadas).toBe(12);
    expect(m.conteo.aceptadas).toBe(8);
    expect(m.conteo.rechazadas).toBe(2);
    expect(m.conteo.escaladas).toBe(2);
    expect(m.pendientes).toBe(4);
  });

  it("no marca desviación al arrancar", () => {
    const m = obtenerMetricasPriorizacion();
    expect(m.tasaRechazo).toBeCloseTo(2 / 12);
    expect(m.desviacion).toBe(false);
  });

  it("expone las métricas fijas del modelo", () => {
    expect(obtenerMetricasPriorizacion().modelo.aucRoc).toBe(0.782);
  });
});

describe("obtenerBitacora", () => {
  it("trae entradas de los dos orígenes", () => {
    const origenes = new Set(obtenerBitacora().map((e) => e.origen));
    expect(origenes).toEqual(new Set(["propuesta", "interconsulta"]));
  });

  it("filtra por origen", () => {
    const soloIc = obtenerBitacora("interconsulta");
    expect(soloIc.length).toBeGreaterThan(0);
    expect(soloIc.every((e) => e.origen === "interconsulta")).toBe(true);
  });

  it("ordena de la más reciente a la más antigua", () => {
    const fechas = obtenerBitacora().map((e) => e.registro.fecha);
    expect([...fechas].sort((a, b) => b.localeCompare(a))).toEqual(fechas);
  });

  it("la entrada de interconsulta trae el paciente para poder nombrarlo", () => {
    const entrada = obtenerBitacora("interconsulta")[0];
    if (entrada.origen !== "interconsulta") throw new Error("origen inesperado");
    expect(entrada.paciente.id).toBe(entrada.interconsulta.pacienteId);
  });
});

describe("obtenerResumenNavegacion con interconsultas", () => {
  it("cuenta las pendientes y las de nivel rojo", () => {
    const r = obtenerResumenNavegacion();
    expect(r.interconsultasPendientes).toBe(4);
    expect(r.interconsultasUrgentes).toBe(2);
  });
});
```

Agregar los nombres nuevos al import desde `./consultas`.

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npx vitest run src/lib/store/consultas.test.ts`
Expected: FAIL — las funciones no existen.

- [ ] **Step 3: Implementar**

Añadir a `src/lib/store/consultas.ts`:

```ts
export interface ItemInterconsulta {
  interconsulta: Interconsulta;
  paciente: Paciente;
  /** Nivel derivado del puntaje del modelo. */
  nivel: Riesgo;
}

export interface MetricasPriorizacion {
  modelo: MetricasModelo;
  conteo: ConteoDecisiones;
  tasaRechazo: number;
  desviacion: boolean;
  pendientes: number;
}

export type EntradaBitacora =
  | {
      registro: RegistroAuditoria;
      origen: "propuesta";
      propuesta: Propuesta;
    }
  | {
      registro: RegistroAuditoria;
      origen: "interconsulta";
      interconsulta: Interconsulta;
      paciente: Paciente;
    };

function construirItemInterconsulta(
  interconsulta: Interconsulta,
  pacientes: Paciente[],
): ItemInterconsulta {
  return {
    interconsulta,
    paciente: pacientes.find((p) => p.id === interconsulta.pacienteId)!,
    nivel: nivelPrioridad(interconsulta.prediccion.probabilidadCancer),
  };
}

/**
 * Cola del Priorizador: primero lo que espera decisión y, dentro de cada
 * grupo, el puntaje más alto arriba.
 */
export function obtenerInterconsultas(): ItemInterconsulta[] {
  const { interconsultas, pacientes } = obtenerStore();

  return interconsultas
    .map((ic) => construirItemInterconsulta(ic, pacientes))
    .sort((a, b) => {
      const pendienteA = a.interconsulta.estado === "pendiente" ? 0 : 1;
      const pendienteB = b.interconsulta.estado === "pendiente" ? 0 : 1;
      if (pendienteA !== pendienteB) return pendienteA - pendienteB;
      return (
        b.interconsulta.prediccion.probabilidadCancer -
        a.interconsulta.prediccion.probabilidadCancer
      );
    });
}

export function obtenerInterconsulta(id: string): ItemInterconsulta | null {
  const { interconsultas, pacientes } = obtenerStore();
  const interconsulta = interconsultas.find((ic) => ic.id === id);
  if (!interconsulta) return null;
  return construirItemInterconsulta(interconsulta, pacientes);
}

export function obtenerMetricasPriorizacion(): MetricasPriorizacion {
  const { interconsultas, metricasModelo } = obtenerStore();
  const tasa = tasaRechazo(interconsultas);

  return {
    modelo: metricasModelo,
    conteo: contarDecisiones(interconsultas),
    tasaRechazo: tasa,
    desviacion: hayDesviacion(tasa),
    pendientes: interconsultas.filter((ic) => ic.estado === "pendiente").length,
  };
}

/**
 * Bitácora con el objeto de cada asiento resuelto. La unión discriminada le da
 * a cada fila lo que necesita sin obligar al tipo del registro a cargar campos
 * que solo uno de los dos orígenes usa.
 */
export function obtenerBitacora(origen?: OrigenAuditoria): EntradaBitacora[] {
  const { auditoria, propuestas, interconsultas, pacientes } = obtenerStore();

  return auditoria
    .filter((r) => origen === undefined || r.origen === origen)
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .flatMap((registro): EntradaBitacora[] => {
      if (registro.origen === "propuesta") {
        const propuesta = propuestas.find((p) => p.id === registro.referenciaId);
        // Un asiento sin su objeto no se puede renderizar: se omite en vez de
        // mostrar una fila a medias.
        return propuesta ? [{ registro, origen: "propuesta", propuesta }] : [];
      }

      const interconsulta = interconsultas.find((ic) => ic.id === registro.referenciaId);
      if (!interconsulta) return [];
      const paciente = pacientes.find((p) => p.id === interconsulta.pacienteId);
      if (!paciente) return [];
      return [{ registro, origen: "interconsulta", interconsulta, paciente }];
    });
}
```

Agregar a los imports del archivo:

```ts
import {
  contarDecisiones,
  hayDesviacion,
  nivelPrioridad,
  tasaRechazo,
  type ConteoDecisiones,
} from "@/lib/dominio/prioridad";
```

y a la lista de tipos importados desde `@/lib/dominio/tipos`: `Interconsulta`, `MetricasModelo`, `OrigenAuditoria`, `RegistroAuditoria`.

- [ ] **Step 4: Extender el resumen de navegación**

En la interfaz `ResumenNavegacion`, agregar:

```ts
  /** Interconsultas del Priorizador que esperan decisión médica. */
  interconsultasPendientes: number;
  /** De esas, cuántas están en nivel rojo. */
  interconsultasUrgentes: number;
```

Y en `obtenerResumenNavegacion`, antes del `return`:

```ts
  const pendientesIc = obtenerInterconsultas().filter(
    (i) => i.interconsulta.estado === "pendiente",
  );
```

sumando al objeto devuelto:

```ts
    interconsultasPendientes: pendientesIc.length,
    interconsultasUrgentes: pendientesIc.filter((i) => i.nivel === "rojo").length,
```

- [ ] **Step 5: Correr los tests**

Run: `npx vitest run src/lib/store/consultas.test.ts`
Expected: PASS.

Si el conteo de urgentes no da 2, revisar los puntajes de `INTERCONSULTAS_PENDIENTES`: los de 0,72 y 0,68 son los únicos sobre 0,6.

- [ ] **Step 6: Commit**

```bash
git add src/lib/store/consultas.ts src/lib/store/consultas.test.ts
git commit -m "feat: consultar la cola de interconsultas, sus métricas y la bitácora"
```

---

### Task 6: Mutación de revisión

**Files:**
- Modify: `src/lib/store/mutaciones.ts`
- Modify: `src/lib/store/mutaciones.test.ts`

**Interfaces:**
- Consumes: `registrarAuditoria` (Tarea 3), `MEDICO_CONTRALOR` (Tarea 4).
- Produces: `EntradaRevision { decision: DecisionInterconsulta; justificacion?: string }` y `revisarInterconsulta(id: string, entrada: EntradaRevision): Interconsulta | null`.

- [ ] **Step 1: Escribir los tests que fallan**

Añadir a `src/lib/store/mutaciones.test.ts`:

```ts
describe("revisarInterconsulta", () => {
  it("acepta y crea el episodio en la lista de espera", () => {
    const antes = obtenerStore().episodios.length;
    const ic = revisarInterconsulta("ic-p-1", { decision: "aceptada" });

    expect(ic).not.toBeNull();
    expect(ic!.estado).toBe("revisada");
    expect(ic!.decision).toBe("aceptada");
    expect(ic!.episodioId).not.toBeNull();

    const { episodios } = obtenerStore();
    expect(episodios.length).toBe(antes + 1);

    const episodio = episodios.find((e) => e.id === ic!.episodioId)!;
    expect(episodio.pacienteId).toBe(ic!.pacienteId);
    expect(episodio.especialidad).toBe(ic!.especialidad);
    expect(episodio.esGes).toBe(true);
    expect(episodio.plazoGesDias).toBe(ic!.plazoGesDias);
    expect(episodio.hitos.map((h) => h.tipo)).toEqual(["derivacion"]);
  });

  it("rechazar no crea episodio", () => {
    const antes = obtenerStore().episodios.length;
    const ic = revisarInterconsulta("ic-p-2", {
      decision: "rechazada",
      justificacion: "Paciente joven sin factores de riesgo",
    });

    expect(ic!.episodioId).toBeNull();
    expect(ic!.justificacion).toBe("Paciente joven sin factores de riesgo");
    expect(obtenerStore().episodios.length).toBe(antes);
  });

  it("escalar deja la interconsulta revisada y sin episodio", () => {
    const ic = revisarInterconsulta("ic-p-3", { decision: "escalada" });
    expect(ic!.estado).toBe("revisada");
    expect(ic!.decision).toBe("escalada");
    expect(ic!.episodioId).toBeNull();
  });

  it("deja un asiento en la bitácora con el médico contralor como autor", () => {
    revisarInterconsulta("ic-p-1", { decision: "aceptada" });

    const { auditoria } = obtenerStore();
    const ultimo = auditoria[auditoria.length - 1];
    expect(ultimo.origen).toBe("interconsulta");
    expect(ultimo.referenciaId).toBe("ic-p-1");
    expect(ultimo.autor).toBe("Médico contralor (Oncología)");
  });

  it("sin justificación el detalle explica igual qué se hizo", () => {
    revisarInterconsulta("ic-p-1", { decision: "aceptada" });
    const { auditoria } = obtenerStore();
    expect(auditoria[auditoria.length - 1].detalle).toMatch(/aceptó/i);
  });

  it("devuelve null si la interconsulta no existe", () => {
    expect(revisarInterconsulta("ic-inexistente", { decision: "aceptada" })).toBeNull();
  });

  it("devuelve null si ya fue revisada, y no duplica el episodio", () => {
    revisarInterconsulta("ic-p-1", { decision: "aceptada" });
    const episodios = obtenerStore().episodios.length;

    expect(revisarInterconsulta("ic-p-1", { decision: "rechazada" })).toBeNull();
    expect(obtenerStore().episodios.length).toBe(episodios);
  });

  it("una interconsulta del seed ya revisada no se puede revisar de nuevo", () => {
    expect(revisarInterconsulta("ic-1", { decision: "rechazada" })).toBeNull();
  });
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npx vitest run src/lib/store/mutaciones.test.ts`
Expected: FAIL — `revisarInterconsulta` no existe.

- [ ] **Step 3: Implementar**

Añadir a `src/lib/store/mutaciones.ts`:

```ts
export interface EntradaRevision {
  decision: DecisionInterconsulta;
  /** Observaciones del médico. Opcional. */
  justificacion?: string;
}

const VERBO: Record<DecisionInterconsulta, string> = {
  aceptada: "aceptó",
  rechazada: "rechazó",
  escalada: "escaló",
};

/**
 * Crea el episodio que la interconsulta aceptada origina. Nace GES: una
 * sospecha de cáncer tiene plazo garantizado, así que el caso entra de
 * inmediato a la lógica de riesgo y empieza a contar contra ese plazo.
 */
function crearEpisodioDesdeInterconsulta(
  interconsulta: Interconsulta,
  fecha: string,
): Episodio {
  // El id se deriva del de la interconsulta y no del largo del arreglo: así
  // no colisiona con los `epi-N` del seed.
  const id = `epi-${interconsulta.id}`;

  return {
    id,
    pacienteId: interconsulta.pacienteId,
    especialidad: interconsulta.especialidad,
    establecimiento: interconsulta.establecimiento,
    fechaIngreso: interconsulta.fechaIngreso,
    fechaUltimoMovimiento: fecha,
    esGes: true,
    plazoGesDias: interconsulta.plazoGesDias,
    hitos: [
      {
        id: `${id}-hito-1`,
        episodioId: id,
        tipo: "derivacion",
        fecha: interconsulta.fechaIngreso,
        fuentes: ["HIS"],
        inconsistente: false,
        observacion: "Aceptada en la priorización de interconsultas",
      },
    ],
  };
}

/**
 * Registra la decisión del médico contralor sobre una interconsulta. Devuelve
 * `null` si no existe o si ya fue revisada: una interconsulta no se revisa
 * dos veces.
 */
export function revisarInterconsulta(
  id: string,
  entrada: EntradaRevision,
): Interconsulta | null {
  const store = obtenerStore();
  const interconsulta = store.interconsultas.find((ic) => ic.id === id);

  if (!interconsulta || interconsulta.estado !== "pendiente") return null;

  const fecha = store.creadoEn.toISOString().slice(0, 10);

  interconsulta.estado = "revisada";
  interconsulta.decision = entrada.decision;
  interconsulta.fechaRevision = fecha;
  interconsulta.justificacion = entrada.justificacion ?? null;

  if (entrada.decision === "aceptada") {
    const episodio = crearEpisodioDesdeInterconsulta(interconsulta, fecha);
    store.episodios.push(episodio);
    interconsulta.episodioId = episodio.id;
  }

  registrarAuditoria({
    fecha,
    origen: "interconsulta",
    referenciaId: interconsulta.id,
    accion: `Interconsulta ${interconsulta.id} revisada: ${interconsulta.decision}`,
    autor: MEDICO_CONTRALOR,
    detalle:
      entrada.justificacion ??
      `El médico contralor ${VERBO[entrada.decision]} la recomendación del modelo`,
  });

  return interconsulta;
}
```

Agregar `DecisionInterconsulta`, `Episodio` e `Interconsulta` al import de tipos, y `MEDICO_CONTRALOR` desde `@/lib/data/seed`.

- [ ] **Step 4: Correr los tests**

Run: `npx vitest run src/lib/store/mutaciones.test.ts`
Expected: PASS.

- [ ] **Step 5: Correr la suite completa**

Run: `npm test`
Expected: PASS. Los tests de `obtenerMetricas` y del gráfico de flujo pueden verse afectados si alguno fija el total de episodios; ajustarlos si el conteo cambió por un episodio creado en otro test — cada test reinicia el store con `reiniciarStore`, así que no debería haber contaminación.

- [ ] **Step 6: Commit**

```bash
git add src/lib/store/mutaciones.ts src/lib/store/mutaciones.test.ts
git commit -m "feat: revisar interconsultas y crear el episodio GES al aceptar"
```

---

### Task 7: Rutas de API

**Files:**
- Modify: `src/lib/api/esquemas.ts`
- Create: `src/app/api/interconsultas/route.ts`
- Create: `src/app/api/interconsultas/[id]/route.ts`
- Test: `src/app/api/interconsultas/interconsultas.test.ts`

**Interfaces:**
- Consumes: `revisarInterconsulta` (Tarea 6), `obtenerInterconsultas` (Tarea 5), `error` de `esquemas.ts`.
- Produces: `esquemaRevision` y los handlers `GET` y `PATCH`.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/app/api/interconsultas/interconsultas.test.ts`:

```ts
import { beforeEach, describe, expect, it } from "vitest";
import { reiniciarStore } from "@/lib/store/store";
import { GET } from "./route";
import { PATCH } from "./[id]/route";

const HOY = new Date("2026-08-05T12:00:00Z");

beforeEach(() => reiniciarStore(HOY));

function peticion(cuerpo: unknown): Request {
  return new Request("http://localhost/api/interconsultas/ic-p-1", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("GET /api/interconsultas", () => {
  it("devuelve la cola con las pendientes primero", async () => {
    const res = await GET();
    expect(res.status).toBe(200);

    const cuerpo = await res.json();
    expect(Array.isArray(cuerpo)).toBe(true);
    expect(cuerpo[0].interconsulta.estado).toBe("pendiente");
  });
});

describe("PATCH /api/interconsultas/[id]", () => {
  it("acepta y devuelve la interconsulta revisada", async () => {
    const res = await PATCH(peticion({ decision: "aceptada" }), params("ic-p-1"));
    expect(res.status).toBe(200);

    const cuerpo = await res.json();
    expect(cuerpo.decision).toBe("aceptada");
    expect(cuerpo.episodioId).not.toBeNull();
  });

  it("guarda la justificación cuando viene", async () => {
    const res = await PATCH(
      peticion({ decision: "rechazada", justificacion: "Sin factores de riesgo" }),
      params("ic-p-2"),
    );
    expect((await res.json()).justificacion).toBe("Sin factores de riesgo");
  });

  it("rechaza una decisión que no existe con 400", async () => {
    const res = await PATCH(peticion({ decision: "quizas" }), params("ic-p-1"));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBeTruthy();
  });

  it("rechaza un cuerpo que no es JSON con 400", async () => {
    const req = new Request("http://localhost/api/interconsultas/ic-p-1", {
      method: "PATCH",
      body: "no soy json",
    });
    expect((await PATCH(req, params("ic-p-1"))).status).toBe(400);
  });

  it("rechaza una justificación demasiado larga con 400", async () => {
    const res = await PATCH(
      peticion({ decision: "escalada", justificacion: "x".repeat(501) }),
      params("ic-p-1"),
    );
    expect(res.status).toBe(400);
  });

  it("devuelve 404 si la interconsulta no existe", async () => {
    const res = await PATCH(peticion({ decision: "aceptada" }), params("ic-p-99"));
    expect(res.status).toBe(404);
  });

  it("devuelve 409 si ya estaba revisada", async () => {
    await PATCH(peticion({ decision: "aceptada" }), params("ic-p-1"));
    const res = await PATCH(peticion({ decision: "rechazada" }), params("ic-p-1"));
    expect(res.status).toBe(409);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/app/api/interconsultas/interconsultas.test.ts`
Expected: FAIL — no se resuelven `./route` ni `./[id]/route`.

- [ ] **Step 3: Agregar el esquema**

Añadir a `src/lib/api/esquemas.ts`:

```ts
export const esquemaRevision = z.object({
  decision: z.enum(["aceptada", "rechazada", "escalada"]),
  justificacion: z.string().trim().max(500).optional(),
});
```

- [ ] **Step 4: Implementar las rutas**

Crear `src/app/api/interconsultas/route.ts`:

```ts
import { obtenerInterconsultas } from "@/lib/store/consultas";

export async function GET() {
  return Response.json(obtenerInterconsultas());
}
```

Crear `src/app/api/interconsultas/[id]/route.ts`:

```ts
import { esquemaRevision, error } from "@/lib/api/esquemas";
import { revisarInterconsulta } from "@/lib/store/mutaciones";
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

  const validado = esquemaRevision.safeParse(cuerpo);
  if (!validado.success) {
    return error("Datos de revisión inválidos", 400);
  }

  const interconsulta = revisarInterconsulta(id, validado.data);
  if (!interconsulta) {
    const existe = obtenerStore().interconsultas.some((ic) => ic.id === id);
    return existe
      ? error("La interconsulta ya fue revisada", 409)
      : error("La interconsulta no existe", 404);
  }

  return Response.json(interconsulta);
}
```

- [ ] **Step 5: Correr el test**

Run: `npx vitest run src/app/api/interconsultas/interconsultas.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 6: Commit**

```bash
git add src/lib/api/esquemas.ts src/app/api/interconsultas
git commit -m "feat: exponer la cola de interconsultas y su revisión por API"
```

---

### Task 8: Componentes de presentación

**Files:**
- Create: `src/components/factores-shap.tsx`
- Create: `src/components/factores-shap.test.tsx`
- Create: `src/components/panel-modelo.tsx`
- Create: `src/components/alerta-desviacion.tsx`
- Create: `src/components/fila-interconsulta.tsx`
- Create: `src/components/fila-interconsulta.test.tsx`

**Interfaces:**
- Consumes: `ItemInterconsulta`, `MetricasPriorizacion`, `porcentaje`, `decimal`, `nivelPrioridad`.
- Produces: `<FactoresShap factores={...} />`, `<PanelModelo metricas={...} />`, `<AlertaDesviacion tasa={...} />`, `<FilaInterconsulta item={...} />`.

- [ ] **Step 1: Escribir los tests que fallan**

Crear `src/components/factores-shap.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FactoresShap } from "./factores-shap";

const FACTORES = [
  { variable: "Hematuria", peso: 0.35 },
  { variable: "No fumadora", peso: -0.12 },
];

describe("FactoresShap", () => {
  it("nombra cada variable", () => {
    render(<FactoresShap factores={FACTORES} />);
    expect(screen.getByText("Hematuria")).toBeInTheDocument();
    expect(screen.getByText("No fumadora")).toBeInTheDocument();
  });

  it("el signo va en el texto y no solo en el color", () => {
    render(<FactoresShap factores={FACTORES} />);
    expect(screen.getByText("+0,35")).toBeInTheDocument();
    expect(screen.getByText("−0,12")).toBeInTheDocument();
  });

  it("dice en palabras la dirección de cada factor", () => {
    render(<FactoresShap factores={FACTORES} />);
    expect(screen.getByLabelText(/hematuria aumenta el riesgo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/no fumadora disminuye el riesgo/i)).toBeInTheDocument();
  });

  it("ordena por magnitud, no por signo", () => {
    render(
      <FactoresShap
        factores={[
          { variable: "Débil", peso: 0.05 },
          { variable: "Fuerte", peso: -0.4 },
        ]}
      />,
    );
    const filas = screen.getAllByRole("listitem");
    expect(filas[0]).toHaveTextContent("Fuerte");
  });
});
```

Crear `src/components/fila-interconsulta.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ItemInterconsulta } from "@/lib/store/consultas";
import { FilaInterconsulta } from "./fila-interconsulta";

const ITEM: ItemInterconsulta = {
  interconsulta: {
    id: "ic-p-1",
    pacienteId: "pac-13",
    motivoConsulta: "Hematuria persistente, 6 semanas",
    comorbilidades: "Hipertensión arterial",
    laboratorio: { hemoglobina: 9.8, leucocitos: 7.2, creatinina: 1.8 },
    especialidad: "Urología",
    establecimiento: "Hospital Regional",
    plazoGesDias: 30,
    prediccion: {
      probabilidadCancer: 0.72,
      urgencia: "urgente",
      diagnosticos: [{ nombre: "Cáncer de vejiga", probabilidad: 0.65 }],
      factores: [{ variable: "Hematuria", peso: 0.35 }],
    },
    estado: "pendiente",
    decision: null,
    fechaIngreso: "2026-08-01",
    fechaRevision: null,
    justificacion: null,
    episodioId: null,
  },
  paciente: {
    id: "pac-13",
    nombre: "Sergio Iván Moraga Tapia",
    rut: 9345612,
    edad: 58,
    prevision: "FONASA B",
  },
  nivel: "rojo",
};

describe("FilaInterconsulta", () => {
  it("muestra el paciente, el motivo y el puntaje", () => {
    render(<FilaInterconsulta item={ITEM} />);
    expect(screen.getByText(/moraga tapia/i)).toBeInTheDocument();
    expect(screen.getByText(/hematuria persistente/i)).toBeInTheDocument();
    expect(screen.getByText("72%")).toBeInTheDocument();
  });

  it("el nivel no depende solo del color", () => {
    render(<FilaInterconsulta item={ITEM} />);
    expect(screen.getByText(/prioridad alta/i)).toBeInTheDocument();
  });

  it("enlaza al panel de revisión del caso", () => {
    render(<FilaInterconsulta item={ITEM} />);
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "/agentes/priorizador/ic-p-1",
    );
  });

  it("cuando ya fue revisada muestra la decisión en vez de invitar a revisar", () => {
    render(
      <FilaInterconsulta
        item={{
          ...ITEM,
          interconsulta: {
            ...ITEM.interconsulta,
            estado: "revisada",
            decision: "rechazada",
            fechaRevision: "2026-08-04",
          },
        }}
      />,
    );
    expect(screen.getByText("Rechazada")).toBeInTheDocument();
    expect(screen.queryByText("Pendiente")).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npx vitest run src/components/factores-shap.test.tsx src/components/fila-interconsulta.test.tsx`
Expected: FAIL — no se resuelven los componentes.

- [ ] **Step 3: Implementar `FactoresShap`**

Crear `src/components/factores-shap.tsx`:

```tsx
import type { FactorShap } from "@/lib/dominio/tipos";
import { decimal } from "@/lib/numero";

/**
 * Contribución de cada variable a la predicción. La dirección viaja por tres
 * canales: el signo del número, el lado hacia el que crece la barra desde el
 * eje central, y el texto del `aria-label`. El color es el cuarto, no el único.
 */
export function FactoresShap({ factores }: { factores: FactorShap[] }) {
  // Se ordena por magnitud: lo que más pesa va arriba, empuje hacia donde
  // empuje. El máximo fija la escala para que las barras sean comparables.
  const ordenados = [...factores].sort((a, b) => Math.abs(b.peso) - Math.abs(a.peso));
  const maximo = Math.max(...ordenados.map((f) => Math.abs(f.peso)), 0.01);

  return (
    <div>
      <ul className="flex flex-col gap-2">
        {ordenados.map((factor) => {
          const aumenta = factor.peso > 0;
          const ancho = (Math.abs(factor.peso) / maximo) * 50;

          return (
            <li
              key={factor.variable}
              className="grid grid-cols-[1fr_7rem_3rem] items-center gap-2"
              aria-label={`${factor.variable} ${aumenta ? "aumenta" : "disminuye"} el riesgo en ${decimal(Math.abs(factor.peso), 2)}`}
            >
              <span className="truncate text-xs">{factor.variable}</span>

              <span aria-hidden className="relative flex h-2 items-center">
                <span className="absolute inset-y-0 left-1/2 w-px bg-borde" />
                <span
                  className={`absolute h-2 rounded-sm ${aumenta ? "bg-rojo" : "bg-verde"}`}
                  style={
                    aumenta
                      ? { left: "50%", width: `${ancho}%` }
                      : { right: "50%", width: `${ancho}%` }
                  }
                />
              </span>

              <span className="text-right font-mono text-xs tabular-nums opacity-70">
                {aumenta ? "+" : "−"}
                {decimal(Math.abs(factor.peso), 2)}
              </span>
            </li>
          );
        })}
      </ul>

      <p className="mt-3 border-t border-borde pt-2 text-xs opacity-60">
        A la derecha, lo que aumenta el riesgo. A la izquierda, lo que lo disminuye.
      </p>
    </div>
  );
}
```

- [ ] **Step 4: Implementar `FilaInterconsulta`**

Crear `src/components/fila-interconsulta.tsx`:

```tsx
import Link from "next/link";
import { Chip } from "@/components/ui/chip";
import { Semaforo } from "@/components/ui/semaforo";
import { ETIQUETA_DECISION, ETIQUETA_URGENCIA, type Riesgo } from "@/lib/dominio/tipos";
import { porcentaje } from "@/lib/numero";
import type { ItemInterconsulta } from "@/lib/store/consultas";

/** Nombre del nivel en términos de prioridad, no de riesgo del episodio. */
const ETIQUETA_NIVEL: Record<Riesgo, string> = {
  rojo: "Prioridad alta",
  ambar: "Prioridad media",
  verde: "Prioridad baja",
};

const TONO_DECISION = {
  aceptada: "verde",
  rechazada: "rojo",
  escalada: "ambar",
} as const;

export function FilaInterconsulta({ item }: { item: ItemInterconsulta }) {
  const { interconsulta: ic, paciente, nivel } = item;
  const pendiente = ic.estado === "pendiente";

  return (
    <article className={`rounded-lg border border-borde bg-superficie ${
      nivel === "rojo" ? "border-l-4 border-l-rojo" :
      nivel === "ambar" ? "border-l-4 border-l-ambar" : "border-l-4 border-l-verde"
    }`}>
      <Link
        href={`/agentes/priorizador/${ic.id}`}
        className="block p-4 hover:bg-tinta/5"
      >
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold">{paciente.nombre}</span>
          {pendiente ? (
            <Chip tono="ambar">Pendiente</Chip>
          ) : (
            <Chip tono={TONO_DECISION[ic.decision!]}>
              {ETIQUETA_DECISION[ic.decision!]}
            </Chip>
          )}
        </div>

        <p className="mb-3 text-sm opacity-80">{ic.motivoConsulta}</p>

        <div className="flex flex-wrap items-baseline gap-3">
          <span className="text-2xl font-semibold tabular-nums">
            {porcentaje(ic.prediccion.probabilidadCancer)}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs">
            <Semaforo riesgo={nivel} />
            {ETIQUETA_NIVEL[nivel]}
          </span>
          <span className="text-xs opacity-60">
            {ETIQUETA_URGENCIA[ic.prediccion.urgencia]} · {ic.especialidad}
          </span>
        </div>
      </Link>
    </article>
  );
}
```

- [ ] **Step 5: Implementar `AlertaDesviacion` y `PanelModelo`**

Crear `src/components/alerta-desviacion.tsx`:

```tsx
import { UMBRAL_DESVIACION } from "@/lib/dominio/tipos";
import { porcentaje } from "@/lib/numero";

export function AlertaDesviacion({ tasa }: { tasa: number }) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-ambar border-l-4 border-l-ambar bg-ambar/5 p-4"
    >
      <p className="text-sm font-semibold">Posible desviación del modelo</p>
      <p className="mt-1 text-sm opacity-80">
        La tasa de rechazo médico ({porcentaje(tasa, 1)}) supera el umbral definido de{" "}
        {porcentaje(UMBRAL_DESVIACION)}. Conviene revisar el modelo antes de seguir
        apoyándose en su puntaje.
      </p>
    </div>
  );
}
```

Crear `src/components/panel-modelo.tsx`:

```tsx
import { Tarjeta } from "@/components/ui/tarjeta";
import { decimal, porcentaje } from "@/lib/numero";
import type { MetricasPriorizacion } from "@/lib/store/consultas";

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs tracking-wide uppercase opacity-60">{etiqueta}</dt>
      <dd className="text-lg font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}

export function PanelModelo({ metricas }: { metricas: MetricasPriorizacion }) {
  const { modelo, conteo, tasaRechazo, desviacion } = metricas;

  return (
    <div className="flex flex-col gap-4">
      <Tarjeta titulo="Rendimiento del modelo">
        <dl className="grid grid-cols-2 gap-4">
          <Dato etiqueta="AUC-ROC" valor={decimal(modelo.aucRoc, 3)} />
          <Dato etiqueta="Casos revisados" valor={String(conteo.revisadas)} />
          <Dato etiqueta="Sensibilidad" valor={porcentaje(modelo.sensibilidad)} />
          <Dato etiqueta="Especificidad" valor={porcentaje(modelo.especificidad)} />
        </dl>

        <div className="mt-4 border-t border-borde pt-3">
          <dt className="text-xs tracking-wide uppercase opacity-60">
            Tasa de rechazo médico
          </dt>
          <dd
            className={`text-lg font-semibold tabular-nums ${desviacion ? "text-ambar" : ""}`}
          >
            {porcentaje(tasaRechazo, 1)}
            {desviacion && <span className="ml-2 text-xs">sobre el umbral</span>}
          </dd>
        </div>
      </Tarjeta>

      <Tarjeta titulo="Retroalimentación clínica">
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex justify-between">
            <dt className="opacity-70">Aceptadas</dt>
            <dd className="font-semibold tabular-nums">{conteo.aceptadas}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="opacity-70">Rechazadas</dt>
            <dd className="font-semibold tabular-nums">{conteo.rechazadas}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="opacity-70">Escaladas</dt>
            <dd className="font-semibold tabular-nums">{conteo.escaladas}</dd>
          </div>
        </dl>

        <div className="mt-4 border-t border-borde pt-3 text-xs opacity-70">
          <p>Último reentrenamiento: {modelo.ultimoReentrenamiento}</p>
          <p>Próximo reentrenamiento: {modelo.proximoReentrenamiento}</p>
        </div>
      </Tarjeta>
    </div>
  );
}
```

- [ ] **Step 6: Correr los tests**

Run: `npx vitest run src/components/factores-shap.test.tsx src/components/fila-interconsulta.test.tsx`
Expected: PASS, 8 tests.

- [ ] **Step 7: Commit**

```bash
git add src/components/factores-shap.tsx src/components/factores-shap.test.tsx src/components/fila-interconsulta.tsx src/components/fila-interconsulta.test.tsx src/components/panel-modelo.tsx src/components/alerta-desviacion.tsx
git commit -m "feat: componer la cola, las métricas del modelo y los factores SHAP"
```

---

### Task 9: Formulario de revisión

**Files:**
- Create: `src/components/formulario-revision.tsx`
- Create: `src/components/formulario-revision.test.tsx`

**Interfaces:**
- Consumes: `PATCH /api/interconsultas/[id]` (Tarea 7).
- Produces: `<FormularioRevision interconsultaId="ic-p-1" />`.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/components/formulario-revision.test.tsx`:

```tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FormularioRevision } from "./formulario-revision";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

afterEach(() => vi.restoreAllMocks());

function respuestaOk() {
  return vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(JSON.stringify({}), { status: 200 }));
}

describe("FormularioRevision", () => {
  it("acepta enviando la decisión y refresca la vista", async () => {
    const fetchMock = respuestaOk();

    render(<FormularioRevision interconsultaId="ic-p-1" />);
    await userEvent.click(screen.getByRole("button", { name: /aceptar/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/interconsultas/ic-p-1");
    expect(JSON.parse(String(init?.body))).toEqual({ decision: "aceptada" });
  });

  it("envía la justificación escrita", async () => {
    const fetchMock = respuestaOk();

    render(<FormularioRevision interconsultaId="ic-p-2" />);
    await userEvent.type(
      screen.getByRole("textbox", { name: /observaciones/i }),
      "Sin factores de riesgo",
    );
    await userEvent.click(screen.getByRole("button", { name: /rechazar/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      decision: "rechazada",
      justificacion: "Sin factores de riesgo",
    });
  });

  it("escalar sin texto deja igual constancia del motivo", async () => {
    const fetchMock = respuestaOk();

    render(<FormularioRevision interconsultaId="ic-p-3" />);
    await userEvent.click(screen.getByRole("button", { name: /escalar/i }));

    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      decision: "escalada",
      justificacion: "Escalada para segunda opinión",
    });
  });

  it("si la petición falla muestra el error y deja los botones disponibles", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "La interconsulta ya fue revisada" }), {
        status: 409,
      }),
    );

    render(<FormularioRevision interconsultaId="ic-p-1" />);
    await userEvent.click(screen.getByRole("button", { name: /aceptar/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/ya fue revisada/i);
    expect(screen.getByRole("button", { name: /aceptar/i })).toBeEnabled();
  });

  it("si la red se cae muestra un error legible", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));

    render(<FormularioRevision interconsultaId="ic-p-1" />);
    await userEvent.click(screen.getByRole("button", { name: /aceptar/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/no se pudo/i);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/components/formulario-revision.test.tsx`
Expected: FAIL — no se resuelve `./formulario-revision`.

- [ ] **Step 3: Implementar**

Crear `src/components/formulario-revision.tsx`:

```tsx
"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Boton } from "@/components/ui/boton";
import type { DecisionInterconsulta } from "@/lib/dominio/tipos";

export function FormularioRevision({
  interconsultaId,
}: {
  interconsultaId: string;
}) {
  const router = useRouter();
  const idCampo = useId();
  const [justificacion, setJustificacion] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revisar(decision: DecisionInterconsulta) {
    setEnviando(true);
    setError(null);

    // Escalar sin texto igual necesita motivo: la bitácora no puede quedar con
    // un asiento que no explique por qué el caso salió del circuito normal.
    const texto =
      justificacion.trim() ||
      (decision === "escalada" ? "Escalada para segunda opinión" : "");

    try {
      const respuesta = await fetch(`/api/interconsultas/${interconsultaId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(texto ? { decision, justificacion: texto } : { decision }),
      });

      if (!respuesta.ok) {
        const datos = await respuesta.json().catch(() => ({}));
        setError(datos.error ?? "No se pudo registrar la decisión");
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
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor={idCampo} className="mb-1 block text-xs font-semibold">
          Observaciones o justificación (opcional)
        </label>
        <textarea
          id={idCampo}
          rows={3}
          value={justificacion}
          onChange={(e) => setJustificacion(e.target.value)}
          maxLength={500}
          placeholder="Por ejemplo: paciente joven sin factores de riesgo, conviene seguimiento en atención primaria antes de derivar."
          className="w-full rounded border border-borde bg-superficie p-2 text-sm"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Boton tono="neutro" disabled={enviando} onClick={() => revisar("aceptada")}>
          Aceptar recomendación
        </Boton>
        <Boton tono="rojo" disabled={enviando} onClick={() => revisar("rechazada")}>
          Rechazar recomendación
        </Boton>
        <Boton tono="agente" disabled={enviando} onClick={() => revisar("escalada")}>
          Escalar a segunda opinión
        </Boton>
      </div>

      {error && (
        <span role="alert" className="text-xs text-rojo">
          {error}
        </span>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Correr el test**

Run: `npx vitest run src/components/formulario-revision.test.tsx`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add src/components/formulario-revision.tsx src/components/formulario-revision.test.tsx
git commit -m "feat: registrar la decisión médica desde el panel de revisión"
```

---

### Task 10: Páginas del Priorizador y enlace en la navegación

**Files:**
- Create: `src/app/agentes/priorizador/page.tsx`
- Create: `src/app/agentes/priorizador/[id]/page.tsx`
- Modify: `src/components/sidebar-nav.tsx`
- Modify: `src/components/sidebar-nav.test.tsx`

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: las rutas `/agentes/priorizador` y `/agentes/priorizador/[id]`.

- [ ] **Step 1: Escribir el test del sidebar que falla**

Añadir a `src/components/sidebar-nav.test.tsx` (usando el objeto `ResumenNavegacion` de prueba que el archivo ya define; agregarle `interconsultasPendientes: 4` e `interconsultasUrgentes: 2`):

```tsx
it("enlaza a la priorización con las interconsultas pendientes", () => {
  render(<SidebarNav resumen={RESUMEN} />);
  const enlace = screen.getByRole("link", {
    name: /priorización, 4 interconsultas pendientes/i,
  });
  expect(enlace).toHaveAttribute("href", "/agentes/priorizador");
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/components/sidebar-nav.test.tsx`
Expected: FAIL — el enlace no existe.

- [ ] **Step 3: Agregar el enlace**

En `src/components/sidebar-nav.tsx`, dentro del grupo `"Agentes"`, después del enlace de `/agentes/contralor`:

```ts
      {
        href: "/agentes/priorizador",
        etiqueta: "Priorización",
        cifra: (r) => ({
          valor: r.interconsultasPendientes,
          urgente: r.interconsultasUrgentes > 0,
          descripcion: `${r.interconsultasPendientes} ${
            r.interconsultasPendientes === 1
              ? "interconsulta pendiente"
              : "interconsultas pendientes"
          }`,
        }),
      },
```

- [ ] **Step 4: Correr el test**

Run: `npx vitest run src/components/sidebar-nav.test.tsx`
Expected: PASS.

- [ ] **Step 5: Crear la página de la cola**

Crear `src/app/agentes/priorizador/page.tsx`:

```tsx
import { AlertaDesviacion } from "@/components/alerta-desviacion";
import { FilaInterconsulta } from "@/components/fila-interconsulta";
import { PanelModelo } from "@/components/panel-modelo";
import {
  obtenerInterconsultas,
  obtenerMetricasPriorizacion,
} from "@/lib/store/consultas";

export default function PriorizadorPage() {
  const items = obtenerInterconsultas();
  const metricas = obtenerMetricasPriorizacion();
  const pendientes = items.filter((i) => i.interconsulta.estado === "pendiente");

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">
          Agente Priorizador · interconsultas por sospecha de cáncer
        </h1>
        <p className="text-xs opacity-60">
          {pendientes.length}{" "}
          {pendientes.length === 1
            ? "interconsulta espera decisión médica"
            : "interconsultas esperan decisión médica"}{" "}
          · el puntaje del modelo ordena la cola, no decide.
        </p>
      </div>

      {metricas.desviacion && <AlertaDesviacion tasa={metricas.tasaRechazo} />}

      <div className="flex flex-col gap-4 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          {items.map((item) => (
            <FilaInterconsulta key={item.interconsulta.id} item={item} />
          ))}
        </div>

        <div className="lg:w-72 lg:shrink-0">
          <PanelModelo metricas={metricas} />
        </div>
      </div>

      <p className="rounded-lg border border-borde bg-superficie p-3 text-xs opacity-70">
        <strong className="font-semibold">Uso responsable:</strong> el puntaje del
        modelo es una ayuda a la priorización y no reemplaza el juicio clínico. Toda
        interconsulta requiere revisión y decisión de un médico contralor antes de
        generar una acción sobre el paciente.
      </p>

      <footer className="text-xs opacity-50">
        <p>
          Priorización basada en evidencia: NHS 2WW (BMJ Open 2022, n=371.799) y
          Doctor-in-the-Loop (febrero 2025).
        </p>
        <p>
          Aprendizaje supervisado con retroalimentación clínica: Monitoring strategies
          for clinical ML (ScienceDirect, 2025).
        </p>
      </footer>
    </div>
  );
}
```

- [ ] **Step 6: Crear la página de revisión**

Crear `src/app/agentes/priorizador/[id]/page.tsx`:

```tsx
import Link from "next/link";
import { notFound } from "next/navigation";
import { FactoresShap } from "@/components/factores-shap";
import { FormularioRevision } from "@/components/formulario-revision";
import { Chip } from "@/components/ui/chip";
import { Semaforo } from "@/components/ui/semaforo";
import { Tarjeta } from "@/components/ui/tarjeta";
import { formatearRut } from "@/lib/dominio/rut";
import {
  ETIQUETA_DECISION,
  ETIQUETA_URGENCIA,
  type Riesgo,
} from "@/lib/dominio/tipos";
import { fechaCorta } from "@/lib/fecha";
import { decimal, porcentaje } from "@/lib/numero";
import { obtenerInterconsulta } from "@/lib/store/consultas";

const ETIQUETA_NIVEL: Record<Riesgo, string> = {
  rojo: "Prioridad alta",
  ambar: "Prioridad media",
  verde: "Prioridad baja",
};

export default async function RevisionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const item = obtenerInterconsulta(id);

  if (!item) notFound();

  const { interconsulta: ic, paciente, nivel } = item;

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <Link href="/agentes/priorizador" className="text-xs underline opacity-70">
        Volver a la cola
      </Link>

      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold">{paciente.nombre}</h1>
        <span className="text-xs opacity-60">
          {formatearRut(paciente.rut)} · {paciente.edad} años · {paciente.prevision}
        </span>
        {ic.estado === "pendiente" ? (
          <Chip tono="ambar">Pendiente de revisión</Chip>
        ) : (
          <Chip tono="neutro">{ETIQUETA_DECISION[ic.decision!]}</Chip>
        )}
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <Tarjeta titulo="Presentación clínica">
          <p className="text-sm">{ic.motivoConsulta}</p>
          <dl className="mt-3 flex flex-col gap-1 text-xs">
            <div className="flex gap-2">
              <dt className="opacity-60">Comorbilidades:</dt>
              <dd>{ic.comorbilidades}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="opacity-60">Derivada el:</dt>
              <dd>{fechaCorta(ic.fechaIngreso)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="opacity-60">Especialidad solicitada:</dt>
              <dd>{ic.especialidad}</dd>
            </div>
          </dl>

          <div className="mt-3 border-t border-borde pt-2 font-mono text-xs opacity-80">
            Hb {decimal(ic.laboratorio.hemoglobina, 1)} g/dL · Leucocitos{" "}
            {decimal(ic.laboratorio.leucocitos, 1)} ×10³/µL · Creatinina{" "}
            {decimal(ic.laboratorio.creatinina, 1)} mg/dL
          </div>
        </Tarjeta>

        <Tarjeta titulo="Predicción del modelo">
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="text-3xl font-semibold tabular-nums">
              {porcentaje(ic.prediccion.probabilidadCancer, 1)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs">
              <Semaforo riesgo={nivel} />
              {ETIQUETA_NIVEL[nivel]}
            </span>
          </div>
          <p className="mt-1 text-xs opacity-60">
            Riesgo de cáncer · categoría {ETIQUETA_URGENCIA[ic.prediccion.urgencia]}
          </p>

          {ic.prediccion.diagnosticos.length > 0 && (
            <>
              <p className="mt-4 text-xs tracking-wide uppercase opacity-60">
                Diagnósticos más probables
              </p>
              <ol className="mt-1 flex flex-col gap-1 text-sm">
                {ic.prediccion.diagnosticos.map((d, i) => (
                  <li key={d.nombre} className="flex justify-between gap-2">
                    <span>
                      {i + 1}. {d.nombre}
                    </span>
                    <span className="font-mono text-xs tabular-nums opacity-70">
                      {decimal(d.probabilidad, 2)}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </Tarjeta>
      </div>

      <Tarjeta titulo="Qué empuja la predicción (SHAP)">
        <FactoresShap factores={ic.prediccion.factores} />
      </Tarjeta>

      <Tarjeta titulo="Decisión del médico contralor">
        {ic.estado === "pendiente" ? (
          <FormularioRevision interconsultaId={ic.id} />
        ) : (
          <dl className="flex flex-col gap-2 text-sm">
            <div className="flex gap-2">
              <dt className="opacity-60">Decisión:</dt>
              <dd className="font-semibold">{ETIQUETA_DECISION[ic.decision!]}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="opacity-60">Revisada el:</dt>
              <dd>{fechaCorta(ic.fechaRevision!)}</dd>
            </div>
            {ic.justificacion && (
              <div className="flex gap-2">
                <dt className="opacity-60">Justificación:</dt>
                <dd>{ic.justificacion}</dd>
              </div>
            )}
            {ic.episodioId && (
              <div className="flex gap-2">
                <dt className="opacity-60">Episodio generado:</dt>
                <dd>
                  <Link href={`/pacientes/${paciente.id}`} className="underline">
                    Ver el caso en la lista de espera
                  </Link>
                </dd>
              </div>
            )}
          </dl>
        )}
      </Tarjeta>
    </div>
  );
}
```

- [ ] **Step 7: Verificar que compila y que la suite pasa**

Run: `npm run lint && npm test`
Expected: PASS ambos. Si `formatearRut` tiene otra firma, ajustar la llamada según `src/lib/dominio/rut.ts`.

- [ ] **Step 8: Verificar en el navegador**

Run: `npm run dev` y abrir `http://localhost:3000/agentes/priorizador`.
Expected: la cola muestra cuatro pendientes arriba y doce revisadas abajo; el panel lateral marca 12 casos revisados y 16,7% de rechazo, sin alerta. Al entrar a un caso pendiente y rechazarlo, al volver a la cola aparece la alerta de desviación.

- [ ] **Step 9: Commit**

```bash
git add src/app/agentes/priorizador src/components/sidebar-nav.tsx src/components/sidebar-nav.test.tsx
git commit -m "feat: agregar las pantallas del Priorizador de interconsultas"
```

---

### Task 11: Página de aprobaciones sobre la bitácora

**Files:**
- Create: `src/components/bitacora-auditoria.tsx`
- Create: `src/components/bitacora-auditoria.test.tsx`
- Modify: `src/app/aprobaciones/page.tsx`

**Interfaces:**
- Consumes: `EntradaBitacora`, `obtenerBitacora` (Tarea 5).
- Produces: `<BitacoraAuditoria entradas={...} />`.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/components/bitacora-auditoria.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { EntradaBitacora } from "@/lib/store/consultas";
import { BitacoraAuditoria } from "./bitacora-auditoria";

const ENTRADAS: EntradaBitacora[] = [
  {
    registro: {
      id: "aud-1",
      fecha: "2026-08-04",
      origen: "propuesta",
      referenciaId: "prop-r-2",
      accion: "Propuesta prop-r-2 aprobada",
      autor: "Gestora de lista de espera",
      detalle: "Se agrega la notificación al CESFAM.",
    },
    origen: "propuesta",
    propuesta: {
      id: "prop-r-2",
      episodioId: "epi-8",
      agente: "contralor",
      motivo: "Episodio con ruta completa",
      accionPropuesta: "Cerrar episodio",
      accionAprobada: "Cerrar episodio y notificar al CESFAM de origen",
      estado: "aprobada",
      resolutor: "Gestora de lista de espera",
      fechaResolucion: "2026-08-04",
      nota: "Se agrega la notificación al CESFAM.",
    },
  },
  {
    registro: {
      id: "aud-ic-9",
      fecha: "2026-08-03",
      origen: "interconsulta",
      referenciaId: "ic-9",
      accion: "Interconsulta ic-9 revisada: rechazada",
      autor: "Médico contralor (Oncología)",
      detalle: "Patrón compatible con la migraña ya en control.",
    },
    origen: "interconsulta",
    interconsulta: {
      id: "ic-9",
      pacienteId: "pac-9",
      motivoConsulta: "Cefalea matinal de dos semanas",
      comorbilidades: "Migraña conocida",
      laboratorio: { hemoglobina: 13, leucocitos: 7, creatinina: 1 },
      especialidad: "Neurología",
      establecimiento: "Hospital Regional",
      plazoGesDias: 30,
      prediccion: {
        probabilidadCancer: 0.44,
        urgencia: "semi-urgente",
        diagnosticos: [],
        factores: [],
      },
      estado: "revisada",
      decision: "rechazada",
      fechaIngreso: "2026-07-16",
      fechaRevision: "2026-08-03",
      justificacion: "Patrón compatible con la migraña ya en control.",
      episodioId: null,
    },
    paciente: {
      id: "pac-9",
      nombre: "Patricia Andrea Núñez Bravo",
      rut: 14567890,
      edad: 49,
      prevision: "FONASA B",
    },
  },
];

describe("BitacoraAuditoria", () => {
  it("muestra las dos acciones con su autor", () => {
    render(<BitacoraAuditoria entradas={ENTRADAS} />);
    expect(screen.getByText(/gestora de lista de espera/i)).toBeInTheDocument();
    expect(screen.getByText(/médico contralor/i)).toBeInTheDocument();
  });

  it("la fila de propuesta conserva lo propuesto y lo aprobado", () => {
    render(<BitacoraAuditoria entradas={ENTRADAS} />);
    expect(screen.getByText("Cerrar episodio")).toBeInTheDocument();
    expect(
      screen.getByText("Cerrar episodio y notificar al CESFAM de origen"),
    ).toBeInTheDocument();
    expect(screen.getByText(/modificada por una persona/i)).toBeInTheDocument();
  });

  it("la fila de interconsulta nombra al paciente y su puntaje", () => {
    render(<BitacoraAuditoria entradas={ENTRADAS} />);
    expect(screen.getByText(/núñez bravo/i)).toBeInTheDocument();
    expect(screen.getByText(/44%/)).toBeInTheDocument();
  });

  it("si no hay asientos lo dice en vez de mostrar una tabla vacía", () => {
    render(<BitacoraAuditoria entradas={[]} />);
    expect(screen.getByText(/todavía no se ha registrado/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/components/bitacora-auditoria.test.tsx`
Expected: FAIL — no se resuelve `./bitacora-auditoria`.

- [ ] **Step 3: Implementar**

Crear `src/components/bitacora-auditoria.tsx`:

```tsx
import { Chip } from "@/components/ui/chip";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { ETIQUETA_DECISION } from "@/lib/dominio/tipos";
import { fechaCorta } from "@/lib/fecha";
import { porcentaje } from "@/lib/numero";
import type { EntradaBitacora } from "@/lib/store/consultas";

/**
 * La bitácora ordena y filtra; el detalle lo aporta cada origen. Aplanar los
 * dos a un mismo juego de columnas haría perder la comparación entre lo que el
 * agente propuso y lo que la persona aprobó.
 */
function DetallePropuesta({
  entrada,
}: {
  entrada: Extract<EntradaBitacora, { origen: "propuesta" }>;
}) {
  const { propuesta } = entrada;
  const editada =
    propuesta.accionAprobada !== null &&
    propuesta.accionAprobada !== propuesta.accionPropuesta;

  return (
    <>
      <Celda className="text-xs">{propuesta.accionPropuesta}</Celda>
      <Celda className="text-xs">
        {propuesta.accionAprobada ?? <span className="opacity-50">—</span>}
        {editada && (
          <span className="mt-1 block">
            <Chip tono="agente">modificada por una persona</Chip>
          </span>
        )}
        {propuesta.nota && (
          <span className="mt-1 block opacity-60">{propuesta.nota}</span>
        )}
      </Celda>
    </>
  );
}

function DetalleInterconsulta({
  entrada,
}: {
  entrada: Extract<EntradaBitacora, { origen: "interconsulta" }>;
}) {
  const { interconsulta, paciente } = entrada;

  return (
    <>
      <Celda className="text-xs">
        {paciente.nombre}
        <span className="block opacity-60">{interconsulta.motivoConsulta}</span>
      </Celda>
      <Celda className="text-xs">
        El modelo estimó {porcentaje(interconsulta.prediccion.probabilidadCancer)} de
        sospecha
        {interconsulta.justificacion && (
          <span className="mt-1 block opacity-60">{interconsulta.justificacion}</span>
        )}
      </Celda>
    </>
  );
}

export function BitacoraAuditoria({ entradas }: { entradas: EntradaBitacora[] }) {
  if (entradas.length === 0) {
    return (
      <p className="text-sm opacity-60">
        Todavía no se ha registrado ninguna decisión.
      </p>
    );
  }

  return (
    <Tabla encabezados={["Fecha", "Origen", "Acción", "Qué se propuso", "Qué se resolvió", "Quién"]}>
      {entradas.map((entrada) => (
        <Fila key={entrada.registro.id}>
          <Celda className="text-xs whitespace-nowrap">
            {fechaCorta(entrada.registro.fecha)}
          </Celda>
          <Celda>
            <Chip tono={entrada.origen === "propuesta" ? "agente" : "neutro"}>
              {entrada.origen === "propuesta" ? "Propuesta" : "Interconsulta"}
            </Chip>
          </Celda>
          <Celda className="text-xs">
            {entrada.origen === "propuesta"
              ? entrada.propuesta.estado === "aprobada"
                ? "Aprobada"
                : "Rechazada"
              : ETIQUETA_DECISION[entrada.interconsulta.decision!]}
          </Celda>
          {entrada.origen === "propuesta" ? (
            <DetallePropuesta entrada={entrada} />
          ) : (
            <DetalleInterconsulta entrada={entrada} />
          )}
          <Celda className="text-xs">{entrada.registro.autor}</Celda>
        </Fila>
      ))}
    </Tabla>
  );
}
```

- [ ] **Step 4: Correr el test**

Run: `npx vitest run src/components/bitacora-auditoria.test.tsx`
Expected: PASS, 4 tests.

- [ ] **Step 5: Reescribir la página de aprobaciones**

Reemplazar el contenido de `src/app/aprobaciones/page.tsx`:

```tsx
import Link from "next/link";
import { BitacoraAuditoria } from "@/components/bitacora-auditoria";
import { Tarjeta } from "@/components/ui/tarjeta";
import type { OrigenAuditoria } from "@/lib/dominio/tipos";
import {
  contarPendientes,
  obtenerBitacora,
  obtenerMetricasPriorizacion,
} from "@/lib/store/consultas";

const FILTROS: Array<{ valor: OrigenAuditoria | undefined; etiqueta: string }> = [
  { valor: undefined, etiqueta: "Todo" },
  { valor: "propuesta", etiqueta: "Propuestas" },
  { valor: "interconsulta", etiqueta: "Interconsultas" },
];

export default async function AprobacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ origen?: string }>;
}) {
  const { origen } = await searchParams;
  // Un valor de origen desconocido se ignora en vez de vaciar la tabla.
  const activo = FILTROS.find((f) => f.valor === origen)?.valor;

  const entradas = obtenerBitacora(activo);
  const pendientes = contarPendientes();
  const { pendientes: interconsultasPendientes } = obtenerMetricasPriorizacion();

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Aprobaciones</h1>
        <p className="text-xs opacity-60">
          {pendientes} {pendientes === 1 ? "propuesta" : "propuestas"} y{" "}
          {interconsultasPendientes}{" "}
          {interconsultasPendientes === 1 ? "interconsulta" : "interconsultas"} sin
          resolver · {entradas.length}{" "}
          {entradas.length === 1 ? "decisión registrada" : "decisiones registradas"}
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FILTROS.map((filtro) => (
          <Link
            key={filtro.etiqueta}
            href={filtro.valor ? `/aprobaciones?origen=${filtro.valor}` : "/aprobaciones"}
            aria-current={activo === filtro.valor ? "page" : undefined}
            className={`rounded-full border px-2.5 py-0.5 text-xs ${
              activo === filtro.valor
                ? "border-tinta bg-tinta text-papel"
                : "border-tinta/40 opacity-70"
            }`}
          >
            {filtro.etiqueta}
          </Link>
        ))}
      </div>

      <Tarjeta titulo="Registro de auditoría">
        <BitacoraAuditoria entradas={entradas} />
      </Tarjeta>
    </div>
  );
}
```

- [ ] **Step 6: Correr la suite completa**

Run: `npm test`
Expected: PASS. El e2e de Playwright que afirma `getByRole("cell", { name: accion, exact: true })` con dos coincidencias sigue siendo válido: la fila de propuesta conserva ambas columnas. Se verifica en la Tarea 13.

- [ ] **Step 7: Commit**

```bash
git add src/components/bitacora-auditoria.tsx src/components/bitacora-auditoria.test.tsx src/app/aprobaciones/page.tsx
git commit -m "feat: unificar la auditoría de propuestas e interconsultas en una bitácora"
```

---

### Task 12: Historia de priorización en la ficha del paciente

**Files:**
- Modify: `src/lib/store/consultas.ts` (`DetallePaciente` y `obtenerDetallePaciente`)
- Modify: `src/lib/store/consultas.test.ts`
- Modify: `src/app/pacientes/[id]/page.tsx`
- Modify: `src/app/pacientes/[id]/page.test.tsx`

**Interfaces:**
- Consumes: `Interconsulta`, `nivelPrioridad`.
- Produces: `DetallePaciente.interconsulta: Interconsulta | null`.

- [ ] **Step 1: Escribir los tests que fallan**

Añadir a `src/lib/store/consultas.test.ts`:

```ts
describe("obtenerDetallePaciente con interconsulta previa", () => {
  it("trae la interconsulta que dio origen al episodio", () => {
    const { interconsultas } = obtenerStore();
    const aceptada = interconsultas.find((ic) => ic.decision === "aceptada")!;

    const detalle = obtenerDetallePaciente(aceptada.pacienteId)!;
    expect(detalle.interconsulta).not.toBeNull();
    expect(detalle.interconsulta!.id).toBe(aceptada.id);
  });

  it("es null cuando el episodio no vino de una interconsulta", () => {
    const { interconsultas, episodios } = obtenerStore();
    const conIc = new Set(interconsultas.map((ic) => ic.pacienteId));
    const sinIc = episodios.find((e) => !conIc.has(e.pacienteId));

    if (!sinIc) return; // todos los episodios del seed tienen interconsulta
    expect(obtenerDetallePaciente(sinIc.pacienteId)!.interconsulta).toBeNull();
  });
});
```

El primer caso usa `obtenerStore` desde `@/lib/store/store`; agregarlo al bloque de imports del archivo si no está.

Añadir a `src/app/pacientes/[id]/page.test.tsx` un caso que verifique que la ficha muestra el puntaje. Usar el patrón que el archivo ya emplea para renderizar la página; el aserto nuevo es:

```tsx
expect(screen.getByText(/sospecha estimada por el modelo/i)).toBeInTheDocument();
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npx vitest run src/lib/store/consultas.test.ts "src/app/pacientes/[id]/page.test.tsx"`
Expected: FAIL — `interconsulta` no existe en `DetallePaciente`.

- [ ] **Step 3: Extender la consulta**

En `src/lib/store/consultas.ts`, agregar a `DetallePaciente`:

```ts
  /** Interconsulta que originó el episodio, si vino de la priorización. */
  interconsulta: Interconsulta | null;
```

Y dentro de `obtenerDetallePaciente`, tomar `interconsultas` del store y agregar al objeto devuelto:

```ts
    // Se busca por episodio y no por paciente: una persona podría tener más de
    // una interconsulta, y solo interesa la que dio origen a este episodio.
    interconsulta:
      interconsultas.find((ic) => ic.episodioId === episodio.id) ?? null,
```

- [ ] **Step 4: Mostrarla en la ficha**

En `src/app/pacientes/[id]/page.tsx`, extraer `interconsulta` del `detalle` y agregar, después de la tarjeta de trazabilidad:

```tsx
      {interconsulta && (
        <Tarjeta titulo="Priorización previa a la derivación">
          <p className="text-sm">
            Sospecha estimada por el modelo:{" "}
            <span className="font-semibold tabular-nums">
              {porcentaje(interconsulta.prediccion.probabilidadCancer, 1)}
            </span>
          </p>
          <p className="mt-1 text-xs opacity-70">
            {interconsulta.motivoConsulta} · revisada el{" "}
            {fechaCorta(interconsulta.fechaRevision!)} por el médico contralor.
          </p>
          <Link
            href={`/agentes/priorizador/${interconsulta.id}`}
            className="mt-2 inline-block text-xs underline"
          >
            Ver la revisión completa
          </Link>
        </Tarjeta>
      )}
```

Agregar los imports de `Link` (`next/link`), `porcentaje` (`@/lib/numero`) y `fechaCorta` (`@/lib/fecha`) si no están.

- [ ] **Step 5: Correr los tests**

Run: `npx vitest run src/lib/store/consultas.test.ts "src/app/pacientes/[id]/page.test.tsx"`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/lib/store/consultas.ts src/lib/store/consultas.test.ts "src/app/pacientes/[id]/page.tsx" "src/app/pacientes/[id]/page.test.tsx"
git commit -m "feat: mostrar la priorización previa en la ficha del paciente"
```

---

### Task 13: Recorrido de punta a punta

**Files:**
- Modify: `e2e/humo.spec.ts`

**Interfaces:**
- Consumes: todas las pantallas anteriores.
- Produces: nada; es verificación.

- [ ] **Step 1: Escribir el test**

Añadir a `e2e/humo.spec.ts`:

```ts
test("aceptar una interconsulta la lleva a la lista de espera y a la bitácora", async ({
  page,
}) => {
  await page.goto("/agentes/priorizador");

  const pendientes = page.getByRole("article").filter({ hasText: "Pendiente" });
  const antes = await pendientes.count();
  test.skip(antes === 0, "No quedan interconsultas pendientes en esta corrida");

  const nombre = await pendientes.first().locator("span").first().innerText();
  await pendientes.first().getByRole("link").click();

  await expect(page).toHaveURL(/\/agentes\/priorizador\/ic-/);
  await expect(page.getByRole("heading", { name: nombre })).toBeVisible();

  await page.getByRole("button", { name: /aceptar recomendación/i }).click();

  // La decisión queda a la vista en el mismo panel, sin volver a la cola.
  await expect(page.getByText("Aceptada")).toBeVisible();
  await expect(
    page.getByRole("link", { name: /ver el caso en la lista de espera/i }),
  ).toBeVisible();

  await page.goto("/agentes/priorizador");
  await expect(
    page.getByRole("article").filter({ hasText: "Pendiente" }),
  ).toHaveCount(antes - 1);

  await page.goto("/aprobaciones?origen=interconsulta");
  await expect(page.getByRole("cell", { name: new RegExp(nombre) }).first()).toBeVisible();
});

test("rechazar interconsultas hasta cruzar el umbral levanta la alerta de desviación", async ({
  page,
}) => {
  await page.goto("/agentes/priorizador");
  await expect(page.getByRole("alert")).toHaveCount(0);

  const pendiente = page.getByRole("article").filter({ hasText: "Pendiente" }).first();
  test.skip((await pendiente.count()) === 0, "No quedan interconsultas pendientes");

  await pendiente.getByRole("link").click();
  await page.getByRole("button", { name: /rechazar recomendación/i }).click();
  await expect(page.getByText("Rechazada")).toBeVisible();

  await page.goto("/agentes/priorizador");
  await expect(page.getByRole("alert")).toContainText(/desviación del modelo/i);
});
```

- [ ] **Step 2: Correr los e2e**

Run: `npm run test:e2e`
Expected: PASS. Los dos tests nuevos dependen del store en memoria, que se comparte entre ellos dentro de una misma corrida del servidor: el primero acepta una y el segundo rechaza otra, así que las cuentas no chocan. Si Playwright los corre en paralelo y se interfieren, agregar `test.describe.configure({ mode: "serial" })` alrededor de ambos.

- [ ] **Step 3: Verificación final**

Run: `npm run lint && npm test && npm run test:e2e`
Expected: PASS los tres.

- [ ] **Step 4: Commit**

```bash
git add e2e/humo.spec.ts
git commit -m "test: cubrir de punta a punta la revisión de interconsultas"
```

---

## Notas de riesgo

- **Los cuatro pacientes nuevos** pueden romper tests existentes que fijen el total del catálogo. Se atienden en el paso 8 de la Tarea 4.
- **La calibración de la tasa** (2/12 contra 3/13) depende del reparto exacto de decisiones en `INTERCONSULTAS_REVISADAS`. Cambiar ese arreglo obliga a revisar los tests de la Tarea 4 y la Tarea 5.
- **`registrarAuditoria`** usa el largo del arreglo para el correlativo, con prefijo `aud-run-` para no chocar con los `aud-N` y `aud-ic-N` del seed. Si más adelante se borran asientos, el correlativo deja de ser único y hay que cambiarlo por un contador en el store.
