# Distribución por especialidad y filtro por rango — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Acercar el tablero a la maqueta con lo que los datos sostienen: un gráfico de distribución por especialidad, un filtro por rango de espera, y la espera escrita en la misma unidad en toda la pantalla.

**Architecture:** El cálculo vive en `src/lib/dominio/espera.ts`, que ya existe y ya resume por especialidad; se le agrega una función pura de filtro. El gráfico es un componente sin lógica que recibe las filas por props. El tablero orquesta: calcula el resumen sobre todos los episodios, aplica los dos filtros en orden, y nombra ambos en el subtítulo.

**Tech Stack:** Next.js 16 (App Router, Server Components), React 19, TypeScript, Tailwind 4, Vitest + Testing Library.

## Global Constraints

- **Idioma:** todo el código, comentarios, copy de UI y mensajes de commit en español neutro, registro impersonal. Nada de voseo.
- **Directorio de trabajo:** `web/`. Todos los comandos se corren desde ahí.
- **Rangos:** `sobre-1-anio` = 365; `sobre-2-anios` = 730; `sobre-5-anios` = 1825, con comparación **estricta** (`diasEspera > minimo`). `todos` **no compara**: devuelve la lista entera. Tratarlo como umbral de cero descartaría los episodios derivados hoy, que es justo el caso que un tablero de listas de espera no puede perder.
- **Unidad de espera:** siempre vía `esperaLegible` de `@/lib/dominio/espera`. Prohibido escribir `${dias} días` a mano en pantallas.
- **Color no es el único canal:** cada segmento del gráfico lleva su cifra como texto; la especialidad activa se distingue además por negrita, no solo por opacidad.
- **Reloj:** ningún módulo llama a `new Date()` salvo `hoyServidor()` en `src/lib/fecha.ts`.
- **Comandos:** `npm test`, `npx vitest run <ruta>`, `npm run lint`, `npx tsc --noEmit`.
- **Commits:** uno por tarea, en español, con prefijo convencional.

---

### Task 1: Filtro por rango de espera

**Files:**
- Modify: `src/lib/dominio/espera.ts` (agregar al final)
- Modify: `src/lib/dominio/espera.test.ts` (agregar al final)

**Interfaces:**
- Consumes: nada.
- Produces: `RangoEspera`, `MINIMO_DEL_RANGO: Record<RangoEspera, number>`, `ETIQUETA_RANGO: Record<RangoEspera, string>`, `esRango(valor: string | undefined): RangoEspera`, y `filtrarPorRango<T extends { diasEspera: number }>(episodios: T[], rango: RangoEspera): T[]`.

- [ ] **Step 1: Escribir los tests que fallan**

Añadir al final de `src/lib/dominio/espera.test.ts`:

```ts
describe("filtrarPorRango", () => {
  const casos = [ep("A", 100, "verde"), ep("B", 400, "verde"), ep("C", 2190, "ambar")];

  it("«todos» no descarta nada", () => {
    expect(filtrarPorRango(casos, "todos")).toHaveLength(3);
  });

  it("deja solo lo que supera el mínimo del rango", () => {
    expect(filtrarPorRango(casos, "sobre-1-anio").map((e) => e.diasEspera)).toEqual([
      400, 2190,
    ]);
    expect(filtrarPorRango(casos, "sobre-5-anios").map((e) => e.diasEspera)).toEqual([
      2190,
    ]);
  });

  it("el límite es estricto: un año exacto no es «más de un año»", () => {
    expect(filtrarPorRango([ep("A", 365, "verde")], "sobre-1-anio")).toHaveLength(0);
    expect(filtrarPorRango([ep("A", 366, "verde")], "sobre-1-anio")).toHaveLength(1);
  });

  it("«todos» conserva un episodio derivado hoy, con cero días de espera", () => {
    expect(filtrarPorRango([ep("A", 0, "verde")], "todos")).toHaveLength(1);
  });

  it("puede dejar la lista vacía, y eso es una respuesta válida", () => {
    expect(filtrarPorRango(casos, "sobre-5-anios").length).toBeLessThan(casos.length);
    expect(filtrarPorRango([ep("A", 10, "verde")], "sobre-5-anios")).toEqual([]);
  });
});

describe("esRango", () => {
  it("acepta los cuatro valores conocidos", () => {
    expect(esRango("sobre-2-anios")).toBe("sobre-2-anios");
    expect(esRango("todos")).toBe("todos");
  });

  it("un valor desconocido o ausente cae en «todos»: no vacía el tablero", () => {
    expect(esRango("cualquier-cosa")).toBe("todos");
    expect(esRango(undefined)).toBe("todos");
  });
});
```

Agregar `esRango` y `filtrarPorRango` al import que el archivo ya tiene de `./espera`.

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npx vitest run src/lib/dominio/espera.test.ts`
Expected: FAIL — `filtrarPorRango` y `esRango` no existen.

- [ ] **Step 3: Implementar**

Añadir al final de `src/lib/dominio/espera.ts`:

```ts
export type RangoEspera = "todos" | "sobre-1-anio" | "sobre-2-anios" | "sobre-5-anios";

/** Días que hay que superar para entrar en cada rango. `todos` no exige nada. */
export const MINIMO_DEL_RANGO: Record<RangoEspera, number> = {
  todos: 0,
  "sobre-1-anio": 365,
  "sobre-2-anios": 730,
  "sobre-5-anios": 1825,
};

export const ETIQUETA_RANGO: Record<RangoEspera, string> = {
  todos: "Cualquier espera",
  "sobre-1-anio": "Más de 1 año",
  "sobre-2-anios": "Más de 2 años",
  "sobre-5-anios": "Más de 5 años",
};

/**
 * Un valor desconocido cae en `todos` en vez de vaciar la lista: un filtro mal
 * escrito en la URL se leería como «no hay pacientes», que es lo contrario de
 * lo que pasa.
 */
export function esRango(valor: string | undefined): RangoEspera {
  return valor !== undefined && valor in MINIMO_DEL_RANGO
    ? (valor as RangoEspera)
    : "todos";
}

/**
 * Deja los episodios que superan el mínimo del rango.
 *
 * La comparación es estricta: «más de un año» excluye al que lleva exactamente
 * 365 días, porque eso es lo que dice la etiqueta.
 */
export function filtrarPorRango<T extends { diasEspera: number }>(
  episodios: T[],
  rango: RangoEspera,
): T[] {
  // `todos` no es un umbral de cero: es la ausencia de filtro. Con `> 0` un
  // episodio derivado hoy quedaría fuera del tablero sin que nadie lo pidiera.
  if (rango === "todos") return episodios;
  return episodios.filter((e) => e.diasEspera > MINIMO_DEL_RANGO[rango]);
}
```

- [ ] **Step 4: Correr los tests y verificar que pasan**

Run: `npx vitest run src/lib/dominio/espera.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/dominio/espera.ts src/lib/dominio/espera.test.ts
git commit -m "feat: filtrar episodios por rango de espera"
```

---

### Task 2: Gráfico de distribución por especialidad

**Files:**
- Create: `src/components/distribucion-especialidad.tsx`
- Test: `src/components/distribucion-especialidad.test.tsx`

**Interfaces:**
- Consumes: `ResumenEspecialidadEspera` y `esperaLegible` de `@/lib/dominio/espera`.
- Produces: `<DistribucionEspecialidad filas={...} activa={...} />`, donde `filas: ResumenEspecialidadEspera[]` y `activa?: string`.

Recordatorio de la forma que ya devuelve `resumenPorEspecialidad`:

```ts
interface ResumenEspecialidadEspera {
  nombre: string;
  alta: number;
  media: number;
  baja: number;
  total: number;
  esperaMaximaDias: number;
  esperaMedianaDias: number;
}
```

- [ ] **Step 1: Escribir el test que falla**

Crear `src/components/distribucion-especialidad.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ResumenEspecialidadEspera } from "@/lib/dominio/espera";
import { DistribucionEspecialidad } from "./distribucion-especialidad";

const FILAS: ResumenEspecialidadEspera[] = [
  {
    nombre: "Urología",
    alta: 0,
    media: 2,
    baja: 1,
    total: 3,
    esperaMaximaDias: 2190,
    esperaMedianaDias: 100,
  },
  {
    nombre: "Neurocirugía",
    alta: 1,
    media: 0,
    baja: 0,
    total: 1,
    esperaMaximaDias: 96,
    esperaMedianaDias: 96,
  },
];

describe("DistribucionEspecialidad", () => {
  it("dibuja una fila por especialidad, con su nombre y su total", () => {
    render(<DistribucionEspecialidad filas={FILAS} />);
    expect(screen.getByText("Urología")).toBeInTheDocument();
    expect(screen.getByText("Neurocirugía")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("muestra la espera más larga de cada especialidad en su unidad legible", () => {
    render(<DistribucionEspecialidad filas={FILAS} />);
    expect(screen.getByText("6 años")).toBeInTheDocument();
    expect(screen.getByText("96 días")).toBeInTheDocument();
  });

  it("nombra cada segmento con su cifra, no solo con el color", () => {
    render(<DistribucionEspecialidad filas={FILAS} />);
    expect(
      screen.getByLabelText(/urología: 0 de prioridad alta, 2 media, 1 baja/i),
    ).toBeInTheDocument();
  });

  it("destaca la especialidad activa con algo más que la opacidad", () => {
    render(<DistribucionEspecialidad filas={FILAS} activa="Urología" />);
    expect(screen.getByText("Urología")).toHaveClass("font-semibold");
    expect(screen.getByText("Neurocirugía")).not.toHaveClass("font-semibold");
  });

  it("sin especialidad activa ninguna queda destacada", () => {
    render(<DistribucionEspecialidad filas={FILAS} />);
    expect(screen.getByText("Urología")).not.toHaveClass("font-semibold");
  });

  it("sin filas no dibuja nada en vez de un eje vacío", () => {
    const { container } = render(<DistribucionEspecialidad filas={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/components/distribucion-especialidad.test.tsx`
Expected: FAIL — no se resuelve `./distribucion-especialidad`.

- [ ] **Step 3: Implementar**

Crear `src/components/distribucion-especialidad.tsx`:

```tsx
import {
  esperaLegible,
  type ResumenEspecialidadEspera,
} from "@/lib/dominio/espera";

/**
 * Cuántos esperan en cada especialidad, y en qué prioridad.
 *
 * Barras horizontales y no verticales: los nombres de especialidad son largos
 * y en vertical habría que rotarlos hasta volverlos ilegibles.
 *
 * Se reutilizan los tres colores del semáforo porque prioridad *es* un estado,
 * que es para lo que esa paleta existe. Cada segmento lleva su cifra en el
 * `aria-label` de la fila, así que la identidad nunca viaja solo en el color.
 */

const SEGMENTOS = [
  { clave: "alta" as const, etiqueta: "alta", color: "bg-rojo" },
  { clave: "media" as const, etiqueta: "media", color: "bg-ambar" },
  { clave: "baja" as const, etiqueta: "baja", color: "bg-verde" },
];

export function DistribucionEspecialidad({
  filas,
  activa,
}: {
  filas: ResumenEspecialidadEspera[];
  activa?: string;
}) {
  if (filas.length === 0) return null;

  // La escala la fija la especialidad más cargada: así los anchos se comparan
  // entre sí y no contra el ancho del contenedor.
  const techo = Math.max(...filas.map((f) => f.total));

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {filas.map((fila) => {
          const seleccionada = fila.nombre === activa;
          return (
            <li
              key={fila.nombre}
              className={`grid grid-cols-[9rem_1fr_5rem] items-center gap-3 ${
                activa !== undefined && !seleccionada ? "opacity-40" : ""
              }`}
              aria-label={`${fila.nombre}: ${fila.alta} de prioridad alta, ${fila.media} media, ${fila.baja} baja. La espera más larga es de ${esperaLegible(fila.esperaMaximaDias)}.`}
            >
              <span
                className={`truncate text-xs ${seleccionada ? "font-semibold" : ""}`}
              >
                {fila.nombre}
              </span>

              <span aria-hidden className="flex h-3 items-center gap-0.5">
                {SEGMENTOS.map((segmento) => {
                  const valor = fila[segmento.clave];
                  if (valor === 0) return null;
                  return (
                    <span
                      key={segmento.clave}
                      className={`h-3 rounded-sm ${segmento.color}`}
                      style={{ width: `${(valor / techo) * 100}%` }}
                    />
                  );
                })}
              </span>

              <span className="text-right text-xs tabular-nums opacity-70">
                {esperaLegible(fila.esperaMaximaDias)}
              </span>
            </li>
          );
        })}
      </ul>

      <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-borde pt-2 text-xs opacity-60">
        {SEGMENTOS.map((segmento) => (
          <span key={segmento.clave} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden
              className={`inline-block h-2 w-2 rounded-sm ${segmento.color}`}
            />
            Prioridad {segmento.etiqueta}
          </span>
        ))}
        <span>A la derecha, la espera más larga de cada especialidad.</span>
      </p>
    </div>
  );
}
```

El separador entre segmentos es `gap-0.5` en el contenedor flex, que deja el color de la superficie entre uno y otro sin necesidad de un borde.

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `npx vitest run src/components/distribucion-especialidad.test.tsx`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add src/components/distribucion-especialidad.tsx src/components/distribucion-especialidad.test.tsx
git commit -m "feat: dibujar la distribución de la espera por especialidad"
```

---

### Task 3: Espera legible en la tabla

**Files:**
- Modify: `src/components/fila-episodio.tsx`
- Modify: `src/components/fila-episodio.test.tsx`

**Interfaces:**
- Consumes: `esperaLegible` de `@/lib/dominio/espera`.
- Produces: nada nuevo; cambia lo que la celda de espera muestra.

Hoy la celda escribe los días a mano —`{item.diasEspera} días` y, en un episodio egresado, `{item.diasEspera} días en total`—, así que la misma espera aparece como «2190 días» en la tabla y como «6 años» en el chip de su especialidad.

- [ ] **Step 1: Actualizar el test**

En `src/components/fila-episodio.test.tsx`, cambiar las aserciones que fijan la espera en días. Buscar cada `expect(screen.getByText("NN días"))` y ajustarla a lo que `esperaLegible` devuelve para ese valor: bajo 365 no cambia; a partir de ahí pasa a años.

Añadir además este caso al final del archivo:

```tsx
it("una espera de años no se escribe en días", () => {
  render(
    <table>
      <tbody>
        <FilaEpisodio item={{ ...ITEM, diasEspera: 2190 }} />
      </tbody>
    </table>,
  );

  expect(screen.getByText("6 años")).toBeInTheDocument();
  expect(screen.queryByText("2190 días")).not.toBeInTheDocument();
});
```

Usar el mismo nombre de fixture y la misma forma de renderizar que ya emplean los casos existentes del archivo; si el fixture no se llama `ITEM`, ajustar el nombre.

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/components/fila-episodio.test.tsx`
Expected: FAIL — la celda sigue escribiendo «2190 días».

- [ ] **Step 3: Implementar**

En `src/components/fila-episodio.tsx`, agregar el import:

```tsx
import { esperaLegible } from "@/lib/dominio/espera";
```

y reemplazar las dos escrituras de la espera:

```tsx
{esperaLegible(item.diasEspera)}
```

```tsx
{esperaLegible(item.diasEspera)} en total
```

- [ ] **Step 4: Correr los tests**

Run: `npx vitest run src/components/fila-episodio.test.tsx`
Expected: PASS.

- [ ] **Step 5: Correr la suite completa**

Run: `npm test`
Expected: PASS. Otras pruebas —las del tablero y las de `/listas`— pueden fijar esperas en días; ajustarlas a la unidad nueva, no silenciarlas.

- [ ] **Step 6: Commit**

```bash
git add src/components/fila-episodio.tsx src/components/fila-episodio.test.tsx
git commit -m "refactor: escribir la espera en una sola unidad en toda la pantalla"
```

---

### Task 4: Tablero con rango, gráfico y estado vacío

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/app/dashboard.test.tsx`

**Interfaces:**
- Consumes: `filtrarPorRango`, `esRango`, `ETIQUETA_RANGO` (Tarea 1); `DistribucionEspecialidad` (Tarea 2).
- Produces: la ruta `/` acepta `?especialidad=&rango=`.

- [ ] **Step 1: Escribir los tests que fallan**

Añadir a `src/app/dashboard.test.tsx`, usando el helper `ep` y el patrón `sinFiltro` que el archivo ya define:

```tsx
it("ofrece filtrar por rango de espera", async () => {
  vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
  vi.mocked(obtenerPacientes).mockResolvedValue([ep("Urología", 2190, "ambar")]);

  render(await DashboardPage(sinFiltro));

  expect(screen.getByRole("link", { name: "Más de 5 años" })).toHaveAttribute(
    "href",
    "/?rango=sobre-5-anios",
  );
});

it("el rango acota el desglose sin cambiar los chips de especialidad", async () => {
  vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
  vi.mocked(obtenerPacientes).mockResolvedValue([
    ep("Urología", 2190, "ambar"),
    ep("Neurocirugía", 96, "rojo"),
  ]);

  render(
    await DashboardPage({
      searchParams: Promise.resolve({ rango: "sobre-1-anio" }),
    }),
  );

  expect(screen.getByText(/0 de prioridad alta · 1 media · 0 baja/)).toBeInTheDocument();
  // Los chips siguen mostrando las dos especialidades: el filtro acota la
  // lista, no el catálogo de filtros.
  expect(screen.getByRole("link", { name: /neurocirugía/i })).toBeInTheDocument();
});

it("el subtítulo nombra los dos filtros activos", async () => {
  vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
  vi.mocked(obtenerPacientes).mockResolvedValue([ep("Urología", 2190, "ambar")]);

  render(
    await DashboardPage({
      searchParams: Promise.resolve({
        especialidad: "Urología",
        rango: "sobre-2-anios",
      }),
    }),
  );

  expect(screen.getByText(/Urología · Más de 2 años/)).toBeInTheDocument();
});

it("un rango desconocido se comporta como «cualquier espera»", async () => {
  vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
  vi.mocked(obtenerPacientes).mockResolvedValue([ep("Urología", 10, "verde")]);

  render(
    await DashboardPage({ searchParams: Promise.resolve({ rango: "inventado" }) }),
  );

  expect(screen.getByText(/0 de prioridad alta · 0 media · 1 baja/)).toBeInTheDocument();
});

it("si los filtros no dejan episodios lo dice, en vez de una tabla vacía", async () => {
  vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
  vi.mocked(obtenerPacientes).mockResolvedValue([ep("Urología", 10, "verde")]);

  render(
    await DashboardPage({
      searchParams: Promise.resolve({ rango: "sobre-5-anios" }),
    }),
  );

  expect(screen.getByText(/ningún episodio cumple/i)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /quitar los filtros/i })).toHaveAttribute(
    "href",
    "/",
  );
});
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npx vitest run src/app/dashboard.test.tsx`
Expected: FAIL — no existen los chips de rango ni el estado vacío.

- [ ] **Step 3: Aplicar los dos filtros en orden**

En `src/app/page.tsx`, ampliar los imports:

```tsx
import { DistribucionEspecialidad } from "@/components/distribucion-especialidad";
import {
  ETIQUETA_RANGO,
  esRango,
  esperaLegible,
  filtrarPorRango,
  resumenPorEspecialidad,
  resumenPorPrioridad,
  type RangoEspera,
} from "@/lib/dominio/espera";
```

y reemplazar la resolución de parámetros por:

```tsx
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ especialidad?: string; rango?: string }>;
}) {
  const [parametros, metricas, todos] = await Promise.all([
    searchParams,
    obtenerMetricas(),
    obtenerPacientes(),
  ]);

  // El resumen se calcula sobre todos los episodios: los chips de especialidad
  // no deben cambiar al filtrar, o el catálogo de filtros se iría achicando
  // hasta dejar al usuario sin camino de vuelta.
  const porEspecialidad = resumenPorEspecialidad(todos);
  const activa = porEspecialidad.find((e) => e.nombre === parametros.especialidad)
    ?.nombre;
  const rango = esRango(parametros.rango);

  const deLaEspecialidad = activa
    ? todos.filter((e) => e.especialidad === activa)
    : todos;
  const episodios = filtrarPorRango(deLaEspecialidad, rango);

  const prioridad = resumenPorPrioridad(episodios);
  const filaActiva = porEspecialidad.find((e) => e.nombre === activa);
  const hayFiltros = activa !== undefined || rango !== "todos";
```

- [ ] **Step 4: Nombrar los dos filtros en el subtítulo**

Reemplazar el bloque del subtítulo por:

```tsx
      <div>
        <h1 className="text-lg font-semibold">Estado de las listas</h1>
        <p className="text-xs opacity-60">
          {activa ?? "Todas las especialidades"}
          {rango !== "todos" && ` · ${ETIQUETA_RANGO[rango]}`} · {prioridad.total}{" "}
          {prioridad.total === 1 ? "episodio en espera" : "episodios en espera"}
          {filaActiva &&
            ` · el más antiguo lleva ${esperaLegible(filaActiva.esperaMaximaDias)}`}
        </p>
      </div>
```

El rango tiene que aparecer ahí: bajo un filtro de espera el indicador «En espera» deja de contar a los que esperan y pasa a contar a los que esperan más de ese tiempo, sin que el rótulo cambie.

- [ ] **Step 5: Agregar los chips de rango**

Después de la fila de chips de especialidad, agregar:

```tsx
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(ETIQUETA_RANGO) as RangoEspera[]).map((valor) => {
          const parametros = new URLSearchParams();
          if (activa) parametros.set("especialidad", activa);
          if (valor !== "todos") parametros.set("rango", valor);
          const consulta = parametros.toString();

          return (
            <Link
              key={valor}
              href={consulta ? `/?${consulta}` : "/"}
              aria-current={rango === valor ? "page" : undefined}
              className={`rounded-full border px-2.5 py-0.5 text-xs ${
                rango === valor
                  ? "border-tinta bg-tinta text-papel"
                  : "border-tinta/40 opacity-70"
              }`}
            >
              {ETIQUETA_RANGO[valor]}
            </Link>
          );
        })}
      </div>
```

Los chips de especialidad tienen que conservar el rango activo de la misma forma. Reemplazar su `href` por:

```tsx
            href={(() => {
              const p = new URLSearchParams();
              p.set("especialidad", e.nombre);
              if (rango !== "todos") p.set("rango", rango);
              return `/?${p.toString()}`;
            })()}
```

y el del chip «Todas» por:

```tsx
          href={rango === "todos" ? "/" : `/?rango=${rango}`}
```

Si uno de los dos grupos de chips olvida el otro parámetro, seleccionar un filtro borra el otro en silencio.

- [ ] **Step 6: Insertar el gráfico y el estado vacío**

Después de la grilla de indicadores y antes del flujo mensual:

```tsx
      <Tarjeta titulo="Distribución por especialidad">
        <DistribucionEspecialidad filas={porEspecialidad} activa={activa} />
      </Tarjeta>
```

El gráfico recibe `porEspecialidad` —la red completa— y no los episodios filtrados: su trabajo es comparar unas especialidades con otras, y filtrarlo lo dejaría con una sola barra.

En la tarjeta «Casos priorizados», envolver la tabla:

```tsx
        {episodios.length === 0 ? (
          <p className="text-sm opacity-60">
            Ningún episodio cumple con los filtros aplicados.{" "}
            <Link href="/" className="underline">
              Quitar los filtros
            </Link>
          </p>
        ) : (
          <Tabla encabezados={["Nivel", "Paciente", "Especialidad", "Espera", "Plazo"]}>
            {/* las filas, tal como están hoy */}
          </Tabla>
        )}
```

- [ ] **Step 7: Anotar lo que la maqueta pide y no está**

Al final de la página, antes del cierre del contenedor:

```tsx
      <p className="text-xs opacity-50">
        La tendencia histórica de espera máxima y las acciones de contacto por
        paciente no están: la primera necesita una serie que el sistema todavía no
        guarda, y las segundas escriben sobre datos de pacientes por un canal que
        aún no existe.
      </p>
```

- [ ] **Step 8: Correr los tests**

Run: `npx vitest run src/app/dashboard.test.tsx`
Expected: PASS.

- [ ] **Step 9: Verificación completa**

Run: `npm test && npx tsc --noEmit && npm run lint && npm run build`
Expected: PASS los cuatro.

- [ ] **Step 10: Mirarlo en el navegador**

Run: `DATOS_MOCK=1 npx next start -p 3000` y abrir `http://localhost:3000/`.

Expected: el gráfico muestra una barra por especialidad ordenadas por espera más larga, con Urología (6 años) arriba. Al hacer clic en «Urología» su barra queda destacada y las demás atenuadas, y el subtítulo dice «Urología · N episodios en espera». Con «Más de 5 años» y una especialidad corta, la tabla muestra el mensaje de estado vacío y el enlace de vuelta.

- [ ] **Step 11: Commit**

```bash
git add src/app/page.tsx src/app/dashboard.test.tsx
git commit -m "feat: filtrar el tablero por rango de espera y mostrar la distribución"
```

---

## Notas de riesgo

- **`fila-episodio.test.tsx` y otras pruebas fijan esperas en días.** La Tarea 3 las actualiza; si aparece alguna más en la suite completa, hay que ajustarla a la unidad nueva y no silenciarla.
- **Con doce episodios el gráfico se ve escaso** y varias especialidades tienen una sola barra. Es limitación del seed, no del diseño; no se agranda aquí porque movería conteos que muchas pruebas fijan.
- **Los dos filtros se combinan por URL**, así que cada chip debe preservar el otro parámetro. Si uno de los dos lo olvida, seleccionar un filtro borra el otro en silencio.
- **Todo se construye sobre el store en memoria**, que las fases 3 y 4 de la migración a Next reescriben sobre Drizzle. `espera.ts` sobrevive sin cambios: lo que se reescribe es de dónde salen los episodios.
