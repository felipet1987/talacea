# Reemplazar GES por umbrales de espera — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sacar el GES del sistema y poner el tiempo de espera en su lugar como criterio de urgencia, sin dejar a la plataforma sin ninguna condición que produzca un caso crítico.

**Architecture:** El orden es de adentro hacia afuera. Primero el dominio cambia de criterio (tarea 1) y el seed se recalibra contra el criterio nuevo (tarea 2); recién entonces se borran los campos GES del dominio y del contrato (tarea 3), y después las pantallas que los mostraban (tareas 4 y 5). Invertir ese orden deja el sistema roto entre tareas.

**Tech Stack:** Next.js 16 (App Router, Server Components), React 19, TypeScript, Tailwind 4, Vitest + Testing Library.

## Global Constraints

- **Idioma:** todo el código, comentarios, copy de UI y mensajes de commit en español neutro, registro impersonal. Nada de voseo.
- **Directorio de trabajo:** `web/`. Todos los comandos se corren desde ahí.
- **Umbral:** `DIAS_ESPERA_CRITICA = 365`, exportado desde `src/lib/dominio/tipos.ts`. La comparación es **estricta**: `diasEspera > DIAS_ESPERA_CRITICA`.
- **Un solo umbral global**, no uno por especialidad: no existe fuente que diga cuál corresponde a cada una, e inventarlos repetiría el error del plazo GES sin origen.
- **Unidad de espera:** siempre vía `esperaLegible` de `@/lib/dominio/espera`. Prohibido `${dias} días` a mano en pantallas.
- **Reloj:** ningún módulo llama a `new Date()` salvo `hoyServidor()` en `src/lib/fecha.ts`.
- **Nada de compatibilidad hacia atrás.** No se dejan campos GES «por si acaso», ni alias, ni banderas. Un campo muerto que nadie lee es peor que su ausencia.
- **Comandos:** `npm test`, `npx vitest run <ruta>`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.
- **Commits:** uno por tarea, en español, con prefijo convencional.

---

### Task 1: El criterio de urgencia pasa a ser la espera

**Files:**
- Modify: `src/lib/dominio/tipos.ts`
- Modify: `src/lib/dominio/riesgo.ts`
- Modify: `src/lib/dominio/riesgo.test.ts`

**Interfaces:**
- Consumes: `DIAS_SIN_MOVIMIENTO`, que ya existe.
- Produces: `DIAS_ESPERA_CRITICA = 365`. `clasificarRiesgo(episodio, hoy)` conserva su firma y cambia de criterio.

Esta tarea **no borra** `esGes` ni `plazoGesDias`: solo deja de usarlos para clasificar. El borrado va en la tarea 3, cuando ya nadie los lea.

- [ ] **Step 1: Escribir los tests que fallan**

Reemplazar en `src/lib/dominio/riesgo.test.ts` el bloque `describe` de `clasificarRiesgo` por:

```ts
describe("clasificarRiesgo", () => {
  it("una espera sobre el umbral es roja aunque haya movimiento reciente", () => {
    const episodio = episodioCon({ diasIngreso: 400, diasUltimoMovimiento: 2 });
    expect(clasificarRiesgo(episodio, HOY)).toBe("rojo");
  });

  it("el umbral es estricto: un año exacto todavía no es crítico", () => {
    expect(
      clasificarRiesgo(episodioCon({ diasIngreso: 365, diasUltimoMovimiento: 2 }), HOY),
    ).toBe("verde");
    expect(
      clasificarRiesgo(episodioCon({ diasIngreso: 366, diasUltimoMovimiento: 2 }), HOY),
    ).toBe("rojo");
  });

  it("sin movimiento por más del umbral es ámbar", () => {
    const episodio = episodioCon({ diasIngreso: 100, diasUltimoMovimiento: 40 });
    expect(clasificarRiesgo(episodio, HOY)).toBe("ambar");
  });

  it("la espera crítica manda sobre la falta de movimiento", () => {
    // Dos años esperando es rojo aunque se le haya registrado algo ayer.
    const episodio = episodioCon({ diasIngreso: 730, diasUltimoMovimiento: 1 });
    expect(clasificarRiesgo(episodio, HOY)).toBe("rojo");
  });

  it("lo demás es verde", () => {
    const episodio = episodioCon({ diasIngreso: 30, diasUltimoMovimiento: 3 });
    expect(clasificarRiesgo(episodio, HOY)).toBe("verde");
  });
});
```

El archivo ya tiene una constante `HOY` y alguna forma de construir episodios de prueba. **Léelo primero** y reutiliza lo que haya: si el constructor no se llama `episodioCon`, usa el nombre real y ajusta las llamadas. Si no existe ninguno, créalo en ese archivo con esta forma:

```ts
function episodioCon({
  diasIngreso,
  diasUltimoMovimiento,
}: {
  diasIngreso: number;
  diasUltimoMovimiento: number;
}): Episodio {
  return {
    id: "epi-x",
    pacienteId: "pac-1",
    especialidad: "Urología",
    establecimiento: "Hospital Regional",
    fechaIngreso: fechaRelativa(HOY, -diasIngreso),
    fechaUltimoMovimiento: fechaRelativa(HOY, -diasUltimoMovimiento),
    esGes: false,
    plazoGesDias: null,
    hitos: [],
  };
}
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `npx vitest run src/lib/dominio/riesgo.test.ts`
Expected: FAIL — hoy un episodio con 400 días de espera y sin plazo GES da verde.

- [ ] **Step 3: Agregar el umbral**

En `src/lib/dominio/tipos.ts`, junto a `DIAS_SIN_MOVIMIENTO`:

```ts
/**
 * Días de espera sobre los cuales un caso se considera crítico.
 *
 * Es un umbral global y no uno por especialidad: esperar un año en Dermatología
 * y en Oncología no es lo mismo, pero hoy ninguna fuente dice qué plazo le toca
 * a cada una, y suponerlo sería inventar un dato normativo sin origen.
 */
export const DIAS_ESPERA_CRITICA = 365;
```

- [ ] **Step 4: Cambiar el criterio**

Reemplazar `clasificarRiesgo` en `src/lib/dominio/riesgo.ts` por:

```ts
/**
 * Rojo: la espera superó el umbral crítico. Ámbar: nadie registró nada por más
 * del umbral de movimiento. Verde: el resto.
 *
 * El rojo manda sobre el ámbar. Un caso que lleva dos años esperando es crítico
 * aunque alguien le haya anotado algo ayer: el movimiento reciente no compensa
 * la espera acumulada, solo prueba que el caso no está olvidado.
 */
export function clasificarRiesgo(episodio: Episodio, hoy: Date): Riesgo {
  if (diasEspera(episodio, hoy) > DIAS_ESPERA_CRITICA) return "rojo";
  if (diasSinMovimiento(episodio, hoy) > DIAS_SIN_MOVIMIENTO) return "ambar";
  return "verde";
}
```

Ajustar el import de `tipos`: entra `DIAS_ESPERA_CRITICA`, sale `DIAS_GES_POR_VENCER`. **No borres todavía** `estadoGes` ni `EstadoGes`: otros módulos los siguen usando hasta la tarea 3.

- [ ] **Step 5: Correr los tests**

Run: `npx vitest run src/lib/dominio/riesgo.test.ts`
Expected: PASS.

- [ ] **Step 6: Correr la suite completa**

Run: `npm test`
Expected: FALLAN varias pruebas de seed, tablero y consultas, porque los niveles de los episodios cambiaron. **No las arregles aquí**: es lo que hace la tarea 2. Anota cuáles fallan en el informe.

- [ ] **Step 7: Commit**

```bash
git add src/lib/dominio/tipos.ts src/lib/dominio/riesgo.ts src/lib/dominio/riesgo.test.ts
git commit -m "feat: clasificar por espera acumulada en vez de por plazo GES"
```

---

### Task 2: Recalibrar el seed contra el criterio nuevo

**Files:**
- Modify: `src/lib/data/seed.ts`
- Modify: `src/lib/data/seed.test.ts`
- Modify: las pruebas que la tarea 1 dejó rojas

**Interfaces:**
- Consumes: `clasificarRiesgo` con el criterio nuevo (Tarea 1).
- Produces: un seed con al menos dos episodios en cada nivel.

Con el umbral en 365 días, los tres rojos actuales del seed —58, 96 y 27 días de espera, rojos por GES— pasan a verde o ámbar. Solo quedarían críticos Urología (2.190 días) y Cirugía General (1.460). El tablero mostraría casi ningún caso crítico y el gráfico de distribución perdería su color más importante.

- [ ] **Step 1: Escribir el test que falla**

Añadir a `src/lib/data/seed.test.ts`:

```ts
describe("calibración del seed contra el umbral de espera", () => {
  it("hay al menos dos episodios en cada nivel", () => {
    const { episodios } = crearSeed(HOY);
    const niveles = episodios.map((e) => clasificarRiesgo(e, HOY));

    for (const nivel of ["rojo", "ambar", "verde"] as const) {
      expect(niveles.filter((n) => n === nivel).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("ningún episodio queda justo en el borde del umbral", () => {
    // Un caso a 365 o 366 días haría que la calibración dependiera de en qué
    // día se corran las pruebas.
    const { episodios } = crearSeed(HOY);
    for (const episodio of episodios) {
      expect(Math.abs(diasEspera(episodio, HOY) - 365)).toBeGreaterThan(5);
    }
  });
});
```

Agregar al import del archivo `clasificarRiesgo` y `diasEspera` desde `@/lib/dominio/riesgo`.

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/lib/data/seed.test.ts`
Expected: FAIL — solo hay dos episodios sobre 365 días, y ninguno de los otros lo supera.

- [ ] **Step 3: Recalibrar las plantillas**

En el arreglo `PLANTILLAS` de `src/lib/data/seed.ts`, subir `diasIngreso` de dos episodios que hoy son rojos por GES, de modo que lo sigan siendo por espera. Elegir los dos primeros —Traumatología (58 días) y Neurocirugía (96)— y llevarlos a **820** y **1.100** días respectivamente. Ajustar en cada uno los `diasAtras` de sus hitos para que ninguno quede después de su fecha de ingreso: un hito no puede ocurrir antes de que el episodio exista.

Ajustar también las interconsultas revisadas que apuntan a esos dos episodios por índice (`indice: 0` e `indice: 1` en `INTERCONSULTAS_REVISADAS`): su `diasIngreso` y `diasRevision` deben ser mayores que los del episodio que originaron.

Anotar el porqué junto a los valores:

```ts
    // Espera de más de dos años: con el umbral en 365 días, el seed necesita
    // casos críticos por espera y no por un plazo GES que ya no existe.
```

- [ ] **Step 4: Correr los tests y arreglar lo que quede rojo**

Run: `npm test`
Expected: PASS. Las pruebas que la tarea 1 dejó rojas se arreglan aquí, ajustando sus expectativas al nivel nuevo de cada episodio. **No cambies el criterio para que las pruebas pasen**: cambia las pruebas para que describan el criterio.

- [ ] **Step 5: Commit**

```bash
git add src/lib/data/seed.ts src/lib/data/seed.test.ts src/
git commit -m "feat: recalibrar el seed para que la criticidad venga de la espera"
```

---

### Task 3: Borrar GES del dominio y del contrato

**Files:**
- Modify: `src/lib/dominio/tipos.ts`
- Modify: `src/lib/dominio/riesgo.ts`
- Modify: `src/lib/api/contrato.ts`
- Modify: `src/lib/api/mock.ts`
- Modify: `src/lib/store/consultas.ts`
- Modify: `src/lib/data/seed.ts`
- Delete: `src/lib/dominio/cumplimiento.ts`, `src/lib/dominio/cumplimiento.test.ts`
- Modify: las pruebas y fixtures que nombren los campos borrados

**Interfaces:**
- Consumes: nada nuevo.
- Produces: un dominio y un contrato sin GES.

- [ ] **Step 1: Borrar del dominio**

En `src/lib/dominio/tipos.ts`, eliminar: `DIAS_GES_POR_VENCER`, la interfaz `EstadoGes`, y los campos `esGes` y `plazoGesDias` de `Episodio`.

En `src/lib/dominio/riesgo.ts`, eliminar la función `estadoGes` completa y su import de `EstadoGes`.

- [ ] **Step 2: Borrar del contrato**

En `src/lib/api/contrato.ts`, eliminar `esquemaEstadoGes` y su tipo `EstadoGes`, y los campos `esGes`, `plazoGesDias` y `ges` de `esquemaEpisodio`.

Quitar campos del esquema zod **no** rompe la validación contra la API: los campos extra que FastAPI siga enviando se ignoran. Lo que cambia es que dejan de llegar a las pantallas.

- [ ] **Step 3: Borrar de las consultas y del mock**

En `src/lib/api/mock.ts`, eliminar del objeto que devuelve `aEpisodio` los campos `esGes`, `plazoGesDias` y `ges`, y el import de `estadoGes`.

En `src/lib/store/consultas.ts`, eliminar el campo `ges` de `ItemCola` y de `DetallePaciente`, su cálculo en `construirItem` y en `obtenerDetallePaciente`, el import de `estadoGes`, y el campo `fueraDePlazo` de `Metricas` con su cálculo. En `obtenerResumenNavegacion`, eliminar `esGes`, `diaActual` y `plazo` del objeto `masApremiante`.

En `src/lib/data/seed.ts`, eliminar `esGes` y `plazoGesDias` de la interfaz `PlantillaEpisodio`, de cada entrada de `PLANTILLAS`, y del objeto que construye cada episodio.

- [ ] **Step 4: Borrar la reportería**

```bash
git rm src/lib/dominio/cumplimiento.ts src/lib/dominio/cumplimiento.test.ts
```

- [ ] **Step 5: Verificar que no quede nada**

Run: `grep -rniE "\bges\b|esGes|plazoGes|fueraDePlazo|cumplimiento" src/lib`
Expected: sin resultados.

- [ ] **Step 6: Correr los tipos**

Run: `npx tsc --noEmit`
Expected: FALLA, con errores en las pantallas que todavía leen los campos borrados. Es lo esperado: las pantallas se arreglan en las tareas 4 y 5. Anota los archivos que aparecen.

- [ ] **Step 7: Commit**

```bash
git add -A src/lib
git commit -m "refactor: borrar GES del dominio y del contrato"
```

El árbol queda sin compilar entre esta tarea y la 5. Es deliberado: separar el borrado del dominio del de las pantallas hace ambos diffs legibles, y las tareas 4 y 5 lo cierran.

---

### Task 4: Quitar GES de las pantallas de lista y ficha

**Files:**
- Delete: `src/app/reportes/page.tsx`, `src/components/medidor-plazo.tsx` y su prueba si existe
- Modify: `src/components/fila-episodio.tsx` y su prueba
- Modify: `src/app/pacientes/[id]/page.tsx` y su prueba
- Modify: `src/components/sidebar-nav.tsx` y su prueba
- Modify: cualquier otro componente que `tsc` haya señalado en la tarea 3

**Interfaces:**
- Consumes: el dominio sin GES (Tarea 3).
- Produces: pantallas que no mencionan plazos.

- [ ] **Step 1: Borrar la reportería y el medidor**

```bash
git rm src/app/reportes/page.tsx
git rm src/components/medidor-plazo.tsx
```

Borrar también la prueba del medidor si existe, y la entrada de `/reportes` del arreglo de enlaces en `src/components/sidebar-nav.tsx`, junto con la aserción que la cubra en `sidebar-nav.test.tsx`.

- [ ] **Step 2: Quitar la columna «Plazo» de la tabla**

En `src/components/fila-episodio.tsx`, eliminar la celda que muestra el plazo —la que hoy dice «GES · día N de M» o «No GES»— y su import del medidor si lo usa. En cada lugar que renderice esa tabla, quitar `"Plazo"` del arreglo de encabezados: buscar con `grep -rn '"Plazo"' src`.

La columna «Espera» ya dice lo necesario, ahora en la unidad legible.

- [ ] **Step 3: Quitar el bloque GES de la ficha**

En `src/app/pacientes/[id]/page.tsx`, eliminar `ges` de la desestructuración de `detalle` y todo el bloque que lo renderiza. **Lee el archivo antes**: el bloque puede estar dentro de una `Tarjeta` que siga teniendo otro contenido, en cuyo caso se quita solo el bloque, no la tarjeta.

- [ ] **Step 4: Arreglar el resto de fixtures**

Run: `npx tsc --noEmit`

Recorrer cada error y quitar de los fixtures de prueba los campos `esGes`, `plazoGesDias` y `ges`. Son objetos literales en archivos `.test.tsx`; no cambian de comportamiento, solo de forma.

- [ ] **Step 5: Verificar**

Run: `npx tsc --noEmit && npm test`
Expected: `tsc` limpio. `npm test` puede seguir fallando por el tablero, que se arregla en la tarea 5.

- [ ] **Step 6: Commit**

```bash
git add -A src
git commit -m "refactor: quitar los plazos GES de la lista y de la ficha"
```

---

### Task 5: El tablero cuenta espera crítica

**Files:**
- Modify: `src/app/page.tsx`
- Modify: `src/app/dashboard.test.tsx`
- Modify: `src/components/kpi-card.tsx` solo si su firma lo exige

**Interfaces:**
- Consumes: `DIAS_ESPERA_CRITICA` (Tarea 1), el dominio sin GES (Tarea 3).
- Produces: el tablero sin ningún KPI de plazo.

- [ ] **Step 1: Escribir el test que falla**

Reemplazar en `src/app/dashboard.test.tsx` la aserción del KPI «Fuera de plazo» por:

```tsx
it("cuenta los episodios cuya espera superó el umbral crítico", async () => {
  vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
  vi.mocked(obtenerPacientes).mockResolvedValue([
    ep("Urología", 2190, "rojo"),
    ep("Neurocirugía", 400, "rojo"),
    ep("Cardiología", 30, "verde"),
  ]);

  render(await DashboardPage(sinFiltro));

  expect(screen.getByText("Espera crítica")).toBeInTheDocument();
  expect(screen.getByText(/más de 1 año esperando/i)).toBeInTheDocument();
});
```

Quitar del objeto `METRICAS` el campo `fueraDePlazo`.

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/app/dashboard.test.tsx`
Expected: FAIL — el KPI todavía se llama «Fuera de plazo».

- [ ] **Step 3: Cambiar el KPI**

En `src/app/page.tsx`, reemplazar el `KpiCard` de «Fuera de plazo» por:

```tsx
        <KpiCard
          etiqueta="Espera crítica"
          valor={episodios
            .filter((e) => e.diasEspera > DIAS_ESPERA_CRITICA)
            .length.toLocaleString("es-CL")}
          detalle={`más de ${esperaLegible(DIAS_ESPERA_CRITICA)} esperando`}
          alerta={episodios.some((e) => e.diasEspera > DIAS_ESPERA_CRITICA)}
        />
```

Agregar `DIAS_ESPERA_CRITICA` al import de `@/lib/dominio/tipos`. El conteo sale de `episodios` —los filtrados— y no de `metricas`, por la misma razón que el desglose por prioridad: tiene que responder a los filtros activos.

- [ ] **Step 4: Verificación completa**

Run: `npm test && npx tsc --noEmit && npm run lint && npm run build`
Expected: PASS los cuatro.

- [ ] **Step 5: Verificar que no queda GES en ninguna parte**

Run: `grep -rniE "\bges\b|esGes|plazoGes|fueraDePlazo" src docs/superpowers/specs/2026-08-05-reemplazar-ges-por-umbrales-design.md`
Expected: solo resultados dentro de la spec, que documenta el cambio. Ninguno en `src`.

- [ ] **Step 6: Mirarlo en el navegador**

Run: `DATOS_MOCK=1 npx next start -p 3000` y abrir `http://localhost:3000/`.

Expected: el KPI dice «Espera crítica · más de 1 año esperando» con un conteo mayor que cero; el encabezado ya no muestra «día N de M»; la tabla no tiene columna «Plazo»; el gráfico de distribución conserva casos en los tres niveles; `/reportes` responde 404.

- [ ] **Step 7: Commit**

```bash
git add -A src
git commit -m "feat: contar espera crítica en vez de plazos GES vencidos"
```

---

### Task 6: Limpiar la navegación y la documentación

**Files:**
- Modify: `src/components/sidebar-nav.tsx` y su prueba, si la tarea 4 no lo cerró
- Modify: `src/app/reglas/page.tsx`
- Modify: `e2e/humo.spec.ts`
- Modify: `README.md` y los documentos que describan el modelo

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: nada; es cierre.

- [ ] **Step 1: Actualizar las reglas**

En `src/app/reglas/page.tsx`, reemplazar la primera regla de `REGLAS_RIESGO` —la del plazo GES— por:

```ts
  {
    nivel: "rojo",
    titulo: "Espera crítica",
    condicion: `El episodio lleva más de ${DIAS_ESPERA_CRITICA} días esperando.`,
    porque:
      "Una espera de más de un año deja de ser una demora y pasa a ser una falla del sistema, aunque el caso siga registrándose.",
  },
```

Cambiar el import: entra `DIAS_ESPERA_CRITICA`, sale `DIAS_GES_POR_VENCER`.

- [ ] **Step 2: Actualizar los e2e**

En `e2e/humo.spec.ts`, quitar la prueba que visita `/reportes` y cualquier aserción sobre plazos. **Ojo:** la suite e2e ya tiene tres fallas preexistentes por compartir un store en memoria entre workers paralelos; no las confundas con las tuyas. Corre `DATOS_MOCK=1 npm run test:e2e` antes y después para comparar.

- [ ] **Step 3: Actualizar la documentación**

Buscar con `grep -rniE "\bges\b" README.md docs --include="*.md" | grep -v specs/2026-08-05-reemplazar-ges` y actualizar lo que describa el modelo vigente. **No** reescribas las specs y planes anteriores: son registro histórico de lo que se decidió entonces.

- [ ] **Step 4: Verificación final**

Run: `npm test && npx tsc --noEmit && npm run lint && npm run build`
Expected: PASS los cuatro.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "docs: actualizar reglas, e2e y documentación sin GES"
```

---

## Notas de riesgo

- **El árbol no compila entre las tareas 3 y 5.** Es deliberado —separa el borrado del dominio del de las pantallas—, pero significa que no se puede desplegar a mitad de camino ni interrumpir el plan ahí.
- **La recalibración del seed es lo más frágil.** Subir `diasIngreso` de un episodio obliga a mover los `diasAtras` de sus hitos y los de la interconsulta que lo originó. Un hito anterior al ingreso de su episodio produce fechas incoherentes que ninguna prueba actual detecta.
- **Colisiona con las fases 3 y 4 de la migración a Next**, que reescriben `store.ts`, `consultas.ts` y `mutaciones.ts` — tres de los archivos que la tarea 3 modifica. Decidir cuál va primero antes de empezar; hacer ambos en paralelo garantiza conflictos.
- **`api/` sigue produciendo los campos GES.** El contrato los ignorará. No es problema mientras `DATOS_MOCK=1`, pero sí una divergencia que la migración tendrá que resolver.
- **Se pierde la exigibilidad legal.** Está argumentado en la spec: un umbral interno sirve para gestionar, no para reclamar ante la autoridad sanitaria. Si el motivo del cambio era que el dato GES no llega de las fuentes, el problema es de ingesta y este plan no lo resuelve.
