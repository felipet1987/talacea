# Migración de `web` a la API — Plan de implementación

> **Estado: ejecutado a medias y cerrado. No retomar las tareas pendientes desde
> aquí.** Lo que falta lo absorbe
> `docs/superpowers/specs/2026-08-05-migrar-api-a-nextjs-design.md`, que porta el
> backend FastAPI dentro de `web` y elimina `api/`. Retomar las tareas 6 y 8 a 12
> tal como están escritas sería conectar pantallas por HTTP a un proceso que ese
> diseño hace desaparecer.
>
> **Ejecutado** en la rama `consume-api`, con `tsc --noEmit` y `npm run lint`
> limpios y 149 pruebas en verde:
>
> | Tarea | Estado | Commit |
> |---|---|---|
> | 1 — `GET /propuestas?estado=` y `POST /fuentes` en `api` | hecha | `ca49ee6` (en `api`) |
> | 2 — Esquemas zod del contrato | hecha | `28b47a5` |
> | 3 — Cliente de la API | hecha | `c714743` |
> | 4 — Route handlers como proxy | hecha | `65c6738` |
> | 5 — Dashboard | hecha | `91a56a8` |
> | 6 — `/cola` | **no hecha** | — |
> | 7 — `/listas` | hecha | `91a56a8` |
> | 8 — `/pacientes` y la ficha | **solo el índice**; la ficha sigue sobre el store | `91a56a8` |
> | 9 a 12 | **no hechas** | — |
>
> Las tareas 5 a 7 salieron en un solo commit porque TypeScript no compila con
> ellas separadas: el tablero necesitaba `FilaEpisodio` adaptada, que necesitaba
> la firma nueva de `formatearRut`, que rompía la ficha.
>
> Dos desvíos respecto de lo planificado, ambos por orden mal puesto en el plan:
> `FilaEpisodio` y `/pacientes` se adelantaron a la tarea 5 —el tablero ya las
> usaba—, y se cambió la firma de `formatearRut`, que el spec pedía y ninguna
> tarea recogía.
>
> **Una pérdida que conviene no perder de vista:** el panel lateral de `/listas`
> ya no muestra la señal de cobertura de fuentes. El contrato no envía los hitos
> en las respuestas de lista, a propósito, para no multiplicar el payload, así
> que esa señal no se puede derivar ahí. El panel remite a la ficha. Si esa
> señal importa en esa pantalla, hay que decidir si el contrato la incorpora.
>
> Queda sin escribir el plan de e2e contra la API real con Docker, que este plan
> declaró fuera de alcance. El diseño de la migración lo replantea como una suite
> de Playwright a demanda contra un build.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que `web` deje de servir sus datos desde un store en memoria y los consuma de `api`, validando cada respuesta en el borde, sin que ninguna pantalla pierda lo que hoy muestra salvo donde el dato real no existe.

**Architecture:** Un módulo `src/lib/api/` con los esquemas zod del contrato y un cliente tipado. Los Server Components llaman al cliente directo — pasar por los route handlers de Next sería un salto de red inútil. Los route handlers quedan como proxy delgado para los componentes cliente, que sí hacen fetch desde el navegador. `src/lib/dominio/tipos.ts` deja de declarar tipos a mano y los deriva de los esquemas con `z.infer`, de modo que el contrato tenga un solo lugar.

**Tech Stack:** Next.js 16 (App Router, Server Components), React 19, TypeScript, Tailwind v4, Zod 4, Vitest + Testing Library.

**Specs:** `web/docs/superpowers/specs/2026-08-05-modelos-tabla-maestra-design.md` (sección «Cambios en `web`») y el contrato normativo `api/docs/contrato-web-api.md`.

**Alcance:** aquí va el corte completo de `web`. Los e2e contra `api` real con Docker van en un plan aparte: son infraestructura de pruebas, no migración, y exigen levantar Postgres, migrar, cargar la maestra y arrancar dos procesos.

## Global Constraints

- **Idioma:** código, comentarios, copy de UI y mensajes de commit en español neutro, registro impersonal.
- **Directorio de trabajo:** `web/`, salvo la Tarea 1, que es en `api/`.
- **Los campos del JSON son camelCase.** `api` los publica así; `web` los consume así. No se renombra en el borde.
- **`null` significa ausencia** y nunca se sustituye por un centinela. `ges.diaActual` es `null` cuando el episodio no es GES: `0` sería un día válido.
- **Toda respuesta de `api` se valida con zod antes de usarse.** Un contrato que cruza dos lenguajes sin validación en el borde se rompe en silencio.
- **Si `api` no responde, o responde algo que no valida, el route handler devuelve 502** con la forma `{error, detalle}` que los handlers ya usan. Un contrato roto no se propaga a la pantalla.
- **El cálculo de dominio no vuelve a `web`.** `riesgo`, `diasEspera`, `cerrado` y la cobertura llegan calculados; `web` los presenta.
- **Color no es el único canal:** lo que hoy distingue por color lleva además texto o forma. Se conserva tal cual.
- **Comandos:** `npm test` (Vitest), `npx vitest run <ruta>`, `npm run lint`, `npm run build`. En `api`: `uv run pytest`, `uv run ruff check .`.
- **Commits:** uno por tarea, en español, con prefijo convencional.

## Qué publica `api` hoy

Verificado contra `api/docs/openapi.json`. Es la forma exacta que los esquemas de la Tarea 2 deben aceptar:

| Recurso | Campos |
|---|---|
| `Paciente` | `id`, `nombre`, `rut`, `edadRango`, `prevision` (nulable) |
| `EstadoGes` | `aplica`, `diaActual` (nulable), `plazo` (nulable), `vencido` |
| `Episodio` | `id`, `paciente`, `especialidad`, `establecimiento`, `fechaIngreso`, `fechaUltimoMovimiento`, `esGes`, `plazoGesDias` (nulable), `diasEspera`, `diasSinMovimiento`, `riesgo`, `ges`, `estadoRuta`, `cerrado` |
| `Cobertura` | `tipo`, `fecha` (nulable), `fuentes[]`, `inconsistente`, `observacion` (nulable) |
| `EpisodioFicha` | lo de `Episodio` más `cobertura[]` y `propuestas[]` |
| `Ficha` | `paciente`, `episodios[]` |
| `ItemCola` | `episodio`, `propuestas[]` |
| `ResumenEspecialidad` | `nombre`, `enEspera`, `cerrados`, `rojos` |
| `Listas` | `especialidades[]`, `items[]` |
| `Metricas` | `enEspera`, `fueraDePlazo`, `sinMovimiento`, `trazabilidadOk`, `propuestasPendientes` |
| `Fuente` | `id`, `nombre`, `slug`, `etiqueta`, `detalle`, `salud`, `ultimaLectura` (nulable, instante ISO), `registrosLeidos` |
| `Incidencia` | `id`, `fuenteId`, `fuenteSlug`, `episodioId` (nulable), `motivo`, `estado` |
| `Propuesta` | `id`, `episodioId`, `agente`, `motivo`, `accionPropuesta`, `accionAprobada` (nulable), `nota` (nulable), `estado`, `resolutor` (nulable), `resueltaEn` (nulable) |

Rutas vigentes: `GET /metricas`, `/cola?riesgo=`, `/listas?especialidad=`, `/pacientes`, `/pacientes/{id}`, `/fuentes`, `/incidencias?estado=&fuenteId=`, `PATCH /propuestas/{id}`, `PATCH /incidencias/{id}`, y las de corridas.

**`Metricas` no trae `flujoMensual`:** quedó definido y fuera de vigencia porque la maestra no reporta agendamiento ni egreso. La Tarea 5 se hace cargo.

---

### Task 1: Los dos endpoints que faltan en `api`

Sin estos, dos pantallas de `web` no se pueden migrar: `/aprobaciones` necesita listar propuestas resueltas y la consola del Recolector necesita crear fuentes.

**Files:** (en `api/`)
- Modify: `app/api/lectura.py`, `app/api/decisiones.py`, `app/api/esquemas.py`, `app/db/repos.py`, `docs/contrato-web-api.md`, `docs/openapi.json`
- Test: `tests/test_lectura.py`, `tests/test_decisiones.py`

**Interfaces:**
- Produces: `GET /propuestas?estado=` que devuelve `PropuestaSalida[]`, y `POST /fuentes` que recibe `{nombre, etiqueta, detalle?}` y devuelve `FuenteSalida` con 201.

- [ ] **Step 1: Escribir los tests que fallan**

En `tests/test_lectura.py`:

```python
async def test_listar_propuestas_filtra_por_estado(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    await crear_propuesta(sesion, episodio)
    await crear_propuesta(sesion, episodio, estado="aprobada")

    todas = (await cliente.get("/propuestas")).json()
    resueltas = (await cliente.get("/propuestas?estado=aprobada")).json()

    assert len(todas) == 2
    assert len(resueltas) == 1
    assert resueltas[0]["estado"] == "aprobada"


async def test_las_propuestas_vienen_de_la_mas_reciente_a_la_mas_antigua(cliente, sesion):
    """Es el orden del registro de auditoria."""
    from datetime import UTC, datetime

    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    await crear_propuesta(
        sesion, episodio, estado="aprobada", resuelta_en=datetime(2026, 1, 1, tzinfo=UTC)
    )
    await crear_propuesta(
        sesion, episodio, estado="aprobada", resuelta_en=datetime(2026, 6, 1, tzinfo=UTC)
    )

    cuerpo = (await cliente.get("/propuestas?estado=aprobada")).json()

    assert cuerpo[0]["resueltaEn"] > cuerpo[1]["resueltaEn"]
```

En `tests/test_decisiones.py`:

```python
async def test_crear_una_fuente_deriva_su_slug(cliente):
    respuesta = await cliente.post(
        "/fuentes",
        json={"nombre": "Ficha clínica", "etiqueta": "HIS", "detalle": "Lectura diaria."},
    )

    assert respuesta.status_code == 201
    cuerpo = respuesta.json()
    assert cuerpo["slug"] == "FICHA_CLINICA"
    # Nace en ambar y sin lectura: nadie ha leido de ella todavia.
    assert cuerpo["salud"] == "ambar"
    assert cuerpo["ultimaLectura"] is None


async def test_no_se_crean_dos_fuentes_con_el_mismo_slug(cliente):
    await cliente.post("/fuentes", json={"nombre": "SIGTE", "etiqueta": "SIGTE / RNLE"})
    respuesta = await cliente.post(
        "/fuentes", json={"nombre": "sigte", "etiqueta": "Otra escritura"}
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["error"] == "fuente_duplicada"
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `uv run pytest tests/test_lectura.py tests/test_decisiones.py -v`
Expected: FAIL con 404 en ambas rutas.

- [ ] **Step 3: Implementar `GET /propuestas`**

En `app/db/repos.py`, `listar_propuestas` ya acepta `estado`. Agregarle el orden:

```python
    resultado = await sesion.scalars(consulta.order_by(Propuesta.resuelta_en.desc().nullslast()))
```

En `app/api/lectura.py`:

```python
@router.get("/propuestas", response_model=list[PropuestaSalida])
async def propuestas(
    estado: str | None = None, sesion: AsyncSession = Depends(obtener_sesion)
):
    """Propuestas, de la mas reciente a la mas antigua.

    Es el orden del registro de auditoria: lo ultimo resuelto es lo que
    interesa mirar primero.
    """
    return await repos.listar_propuestas(sesion, estado=estado)
```

- [ ] **Step 4: Implementar `POST /fuentes`**

En `app/api/esquemas.py`:

```python
class FuenteNueva(Salida):
    nombre: str
    etiqueta: str
    detalle: str = ""
```

En `app/api/decisiones.py`:

```python
@router.post("/fuentes", response_model=FuenteSalida, status_code=201)
async def crear_fuente(
    cuerpo: FuenteNueva, sesion: AsyncSession = Depends(obtener_sesion)
):
    """Agrega una fuente al catalogo.

    Nace en ambar y sin lectura, que es la verdad: nadie ha leido de ella
    todavia. Inventarle salud verde diria que se leyo sin errores algo que no
    se ha leido.
    """
    slug = slug_desde_nombre(cuerpo.nombre)
    if not slug:
        raise HTTPException(
            status_code=400,
            detail={"error": "nombre_invalido", "detalle": "El nombre no produce un slug."},
        )

    existente = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == slug))
    if existente is not None:
        raise HTTPException(
            status_code=409,
            detail={"error": "fuente_duplicada", "detalle": f"ya existe {slug}"},
        )

    fuente = Fuente(
        nombre=cuerpo.nombre,
        slug=slug,
        etiqueta=cuerpo.etiqueta,
        detalle=cuerpo.detalle,
        salud="ambar",
        ultima_lectura=None,
        registros_leidos=0,
    )
    sesion.add(fuente)
    await sesion.flush()
    return FuenteSalida.model_validate(fuente)
```

Agregar los imports que falten: `sqlalchemy as sa`, `Fuente` de `app.db.modelos`, `slug_desde_nombre` de `app.dominio.slug`, y `FuenteNueva`/`FuenteSalida` de `app.api.esquemas`.

- [ ] **Step 5: Actualizar el contrato y regenerar el esquema**

En `docs/contrato-web-api.md`, agregar a la tabla de rutas de la sección 4:

```
| `GET /propuestas?estado=` | `Propuesta[]` | vigente |
| `POST /fuentes` | `Fuente` | vigente |
```

Y a la tabla de errores: `| fuente_duplicada | 409 | ya existe una fuente con ese slug |`.

Run: `uv run python scripts/exportar_openapi.py`

- [ ] **Step 6: Correr la suite**

Run: `uv run pytest && uv run ruff check .`
Expected: PASS. La prueba de conformidad exige que las dos rutas nuevas existan en el esquema, así que verifica sola que el contrato y la API no se separaron.

- [ ] **Step 7: Commit**

```bash
git add app/ tests/ docs/
git commit -m "feat: listar propuestas por estado y crear fuentes por API"
```

---

### Task 2: Esquemas zod del contrato

**Files:** (desde aquí, en `web/`)
- Create: `src/lib/api/contrato.ts`
- Test: `src/lib/api/contrato.test.ts`

**Interfaces:**
- Consumes: la forma que publica `api` (tabla de arriba).
- Produces: los esquemas `esquemaPaciente`, `esquemaEpisodio`, `esquemaItemCola`, `esquemaListas`, `esquemaFicha`, `esquemaMetricas`, `esquemaFuente`, `esquemaIncidencia`, `esquemaPropuesta`, y los tipos derivados `Paciente`, `Episodio`, `ItemCola`, `Listas`, `Ficha`, `Metricas`, `Fuente`, `Incidencia`, `Propuesta`, `Riesgo`, `Cobertura`, `EstadoGes`, `ResumenEspecialidad`.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/lib/api/contrato.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { esquemaEpisodio, esquemaFuente, esquemaMetricas } from "./contrato";

const EPISODIO = {
  id: "e1",
  paciente: {
    id: "p1",
    nombre: "Rosa Millaray Coñuepan",
    rut: "12345678-5",
    edadRango: "60-69",
    prevision: null,
  },
  especialidad: "Traumatología",
  establecimiento: "Hospital Regional",
  fechaIngreso: "2025-09-15",
  fechaUltimoMovimiento: "2026-08-01",
  esGes: true,
  plazoGesDias: 60,
  diasEspera: 324,
  diasSinMovimiento: 4,
  riesgo: "rojo",
  ges: { aplica: true, diaActual: 324, plazo: 60, vencido: true },
  estadoRuta: "en_espera",
  cerrado: false,
};

describe("esquemaEpisodio", () => {
  it("acepta la forma que publica la API", () => {
    expect(esquemaEpisodio.parse(EPISODIO).paciente.edadRango).toBe("60-69");
  });

  it("acepta previsión y plazo nulos", () => {
    const sinDatos = {
      ...EPISODIO,
      plazoGesDias: null,
      ges: { aplica: false, diaActual: null, plazo: null, vencido: false },
    };
    expect(esquemaEpisodio.parse(sinDatos).ges.diaActual).toBeNull();
  });

  it("rechaza un riesgo que no está en la unión", () => {
    expect(() => esquemaEpisodio.parse({ ...EPISODIO, riesgo: "morado" })).toThrow();
  });

  it("rechaza el episodio si le falta un campo del contrato", () => {
    const { diasSinMovimiento, ...incompleto } = EPISODIO;
    expect(() => esquemaEpisodio.parse(incompleto)).toThrow();
    expect(diasSinMovimiento).toBe(4);
  });

  it("rechaza la edad como número: el contrato la publica como tramo", () => {
    const conEdadVieja = {
      ...EPISODIO,
      paciente: { ...EPISODIO.paciente, edadRango: 68 },
    };
    expect(() => esquemaEpisodio.parse(conEdadVieja)).toThrow();
  });
});

describe("esquemaMetricas", () => {
  it("acepta las cinco métricas vigentes", () => {
    const metricas = esquemaMetricas.parse({
      enEspera: 500,
      fueraDePlazo: 0,
      sinMovimiento: 17,
      trazabilidadOk: 26,
      propuestasPendientes: 3,
    });
    expect(metricas.trazabilidadOk).toBe(26);
  });

  it("no exige flujoMensual, que quedó fuera de vigencia", () => {
    const metricas = esquemaMetricas.parse({
      enEspera: 1,
      fueraDePlazo: 0,
      sinMovimiento: 0,
      trazabilidadOk: 0,
      propuestasPendientes: 0,
    });
    expect("flujoMensual" in metricas).toBe(false);
  });
});

describe("esquemaFuente", () => {
  it("acepta la última lectura como instante y como nulo", () => {
    const base = {
      id: "f1",
      nombre: "Tabla maestra",
      slug: "TABLA_MAESTRA",
      etiqueta: "Tabla maestra de listas",
      detalle: "Archivo cargado a staging.",
      salud: "verde",
      registrosLeidos: 500,
    };
    expect(esquemaFuente.parse({ ...base, ultimaLectura: "2026-08-05T12:00:00Z" }).slug).toBe(
      "TABLA_MAESTRA",
    );
    expect(esquemaFuente.parse({ ...base, ultimaLectura: null }).ultimaLectura).toBeNull();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/lib/api/contrato.test.ts`
Expected: FAIL — no se resuelve `./contrato`.

- [ ] **Step 3: Implementar**

Crear `src/lib/api/contrato.ts`:

```ts
import { z } from "zod";

/**
 * Los esquemas del contrato entre `web` y `api`, y la única declaración de sus
 * tipos: el resto los deriva con `z.infer`. Declararlos dos veces —una como
 * interfaz y otra como esquema— hace que se separen en el primer cambio, que
 * es justo lo que este borde existe para impedir.
 *
 * La forma normativa vive en `api/docs/contrato-web-api.md` y su verificación
 * mecánica en `api/docs/openapi.json`.
 */

export const esquemaRiesgo = z.enum(["rojo", "ambar", "verde"]);

export const esquemaPaciente = z.object({
  id: z.string(),
  nombre: z.string(),
  /** Canónico si es un RUT chileno; tal cual si es un token anonimizado. */
  rut: z.string(),
  /** Tramo etario. Es texto y no admite aritmética. */
  edadRango: z.string(),
  prevision: z.string().nullable(),
});

export const esquemaEstadoGes = z.object({
  aplica: z.boolean(),
  /** `null` cuando el episodio no es GES. Nunca `0`: el día 0 es válido. */
  diaActual: z.number().nullable(),
  plazo: z.number().nullable(),
  vencido: z.boolean(),
});

export const esquemaEpisodio = z.object({
  id: z.string(),
  paciente: esquemaPaciente,
  especialidad: z.string(),
  establecimiento: z.string(),
  fechaIngreso: z.string(),
  fechaUltimoMovimiento: z.string(),
  esGes: z.boolean(),
  plazoGesDias: z.number().nullable(),
  diasEspera: z.number(),
  diasSinMovimiento: z.number(),
  riesgo: esquemaRiesgo,
  ges: esquemaEstadoGes,
  estadoRuta: z.string(),
  /** Derivado de `estadoRuta`: un episodio egresado ya no espera. */
  cerrado: z.boolean(),
});

export const esquemaCobertura = z.object({
  tipo: z.string(),
  /** `null` = el hito todavía no ocurre. */
  fecha: z.string().nullable(),
  /** Slugs de las fuentes que respaldan el hito. */
  fuentes: z.array(z.string()),
  inconsistente: z.boolean(),
  observacion: z.string().nullable(),
});

export const esquemaPropuesta = z.object({
  id: z.string(),
  episodioId: z.string(),
  agente: z.enum(["contralor", "recolector"]),
  motivo: z.string(),
  accionPropuesta: z.string(),
  accionAprobada: z.string().nullable(),
  nota: z.string().nullable(),
  estado: z.enum(["pendiente", "aprobada", "rechazada"]),
  resolutor: z.string().nullable(),
  resueltaEn: z.string().nullable(),
});

export const esquemaEpisodioFicha = esquemaEpisodio.extend({
  cobertura: z.array(esquemaCobertura),
  propuestas: z.array(esquemaPropuesta),
});

export const esquemaFicha = z.object({
  paciente: esquemaPaciente,
  episodios: z.array(esquemaEpisodioFicha),
});

export const esquemaItemCola = z.object({
  episodio: esquemaEpisodio,
  propuestas: z.array(esquemaPropuesta),
});

export const esquemaResumenEspecialidad = z.object({
  nombre: z.string(),
  /** Excluye los egresados. */
  enEspera: z.number(),
  cerrados: z.number(),
  rojos: z.number(),
});

export const esquemaListas = z.object({
  especialidades: z.array(esquemaResumenEspecialidad),
  items: z.array(esquemaEpisodio),
});

export const esquemaMetricas = z.object({
  enEspera: z.number(),
  fueraDePlazo: z.number(),
  sinMovimiento: z.number(),
  /** Porcentaje promedio de cobertura, no un conteo. */
  trazabilidadOk: z.number(),
  propuestasPendientes: z.number(),
});

export const esquemaFuente = z.object({
  id: z.string(),
  nombre: z.string(),
  /** Identidad estable: es lo que referencian hitos e incidencias. */
  slug: z.string(),
  etiqueta: z.string(),
  detalle: z.string(),
  salud: esquemaRiesgo,
  /** Instante absoluto: el «hace N minutos» lo deriva la presentación. */
  ultimaLectura: z.string().nullable(),
  registrosLeidos: z.number(),
});

export const esquemaIncidencia = z.object({
  id: z.string(),
  fuenteId: z.string(),
  fuenteSlug: z.string(),
  /** `null` cuando el registro nunca llegó a ser episodio. */
  episodioId: z.string().nullable(),
  motivo: z.string(),
  estado: z.enum(["abierta", "resuelta"]),
});

export type Riesgo = z.infer<typeof esquemaRiesgo>;
export type Paciente = z.infer<typeof esquemaPaciente>;
export type EstadoGes = z.infer<typeof esquemaEstadoGes>;
export type Episodio = z.infer<typeof esquemaEpisodio>;
export type Cobertura = z.infer<typeof esquemaCobertura>;
export type Propuesta = z.infer<typeof esquemaPropuesta>;
export type EpisodioFicha = z.infer<typeof esquemaEpisodioFicha>;
export type Ficha = z.infer<typeof esquemaFicha>;
export type ItemCola = z.infer<typeof esquemaItemCola>;
export type ResumenEspecialidad = z.infer<typeof esquemaResumenEspecialidad>;
export type Listas = z.infer<typeof esquemaListas>;
export type Metricas = z.infer<typeof esquemaMetricas>;
export type Fuente = z.infer<typeof esquemaFuente>;
export type Incidencia = z.infer<typeof esquemaIncidencia>;
```

- [ ] **Step 4: Correr el test**

Run: `npx vitest run src/lib/api/contrato.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/api/contrato.ts src/lib/api/contrato.test.ts
git commit -m "feat: declarar el contrato de la API con esquemas zod"
```

---

### Task 3: Cliente de la API

**Files:**
- Create: `src/lib/api/cliente.ts`
- Test: `src/lib/api/cliente.test.ts`

**Interfaces:**
- Consumes: los esquemas de la Tarea 2.
- Produces: `ErrorApi` (clase), y las funciones `obtenerMetricas()`, `obtenerCola(riesgo?)`, `obtenerListas(especialidad?)`, `obtenerPacientes()`, `obtenerFicha(id)`, `obtenerFuentes()`, `obtenerIncidencias(filtros?)`, `obtenerPropuestas(estado?)`, `resolverPropuesta(id, cuerpo)`, `resolverIncidencia(id)`, `crearFuente(cuerpo)`. Todas devuelven el tipo ya validado y lanzan `ErrorApi` si algo falla.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/lib/api/cliente.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorApi, obtenerFicha, obtenerMetricas, resolverPropuesta } from "./cliente";

const METRICAS = {
  enEspera: 500,
  fueraDePlazo: 0,
  sinMovimiento: 17,
  trazabilidadOk: 26,
  propuestasPendientes: 3,
};

function responder(cuerpo: unknown, status = 200) {
  return vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(JSON.stringify(cuerpo), { status }));
}

afterEach(() => vi.restoreAllMocks());

describe("obtenerMetricas", () => {
  it("devuelve el cuerpo validado", async () => {
    responder(METRICAS);
    expect((await obtenerMetricas()).enEspera).toBe(500);
  });

  it("pega la ruta a la base de la API", async () => {
    const fetchMock = responder(METRICAS);
    await obtenerMetricas();
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/metricas$/);
  });

  it("no cachea: el store de api muta entre peticiones", async () => {
    const fetchMock = responder(METRICAS);
    await obtenerMetricas();
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ cache: "no-store" });
  });

  it("lanza ErrorApi si la respuesta no valida contra el esquema", async () => {
    responder({ enEspera: "quinientos" });
    await expect(obtenerMetricas()).rejects.toBeInstanceOf(ErrorApi);
  });

  it("lanza ErrorApi con el estado cuando la API responde con error", async () => {
    responder({ error: "no_encontrado", detalle: "x" }, 404);
    await expect(obtenerMetricas()).rejects.toMatchObject({ estado: 404 });
  });

  it("lanza ErrorApi si la API no responde", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("ECONNREFUSED"));
    await expect(obtenerMetricas()).rejects.toBeInstanceOf(ErrorApi);
  });
});

describe("obtenerFicha", () => {
  it("propaga el 404 como ErrorApi con su estado", async () => {
    responder({ error: "paciente_no_encontrado", detalle: "p9" }, 404);
    await expect(obtenerFicha("p9")).rejects.toMatchObject({ estado: 404 });
  });
});

describe("resolverPropuesta", () => {
  it("envía el cuerpo como PATCH", async () => {
    const fetchMock = responder({
      id: "pr1",
      episodioId: "e1",
      agente: "contralor",
      motivo: "m",
      accionPropuesta: "a",
      accionAprobada: "a",
      nota: null,
      estado: "aprobada",
      resolutor: "gestor",
      resueltaEn: "2026-08-05T12:00:00Z",
    });

    await resolverPropuesta("pr1", { estado: "aprobada" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/propuestas\/pr1$/);
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(String(init?.body))).toEqual({ estado: "aprobada" });
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/lib/api/cliente.test.ts`
Expected: FAIL — no se resuelve `./cliente`.

- [ ] **Step 3: Implementar**

Crear `src/lib/api/cliente.ts`:

```ts
import type { z } from "zod";
import {
  esquemaFicha,
  esquemaFuente,
  esquemaIncidencia,
  esquemaItemCola,
  esquemaListas,
  esquemaMetricas,
  esquemaPropuesta,
  esquemaEpisodio,
  type Ficha,
  type Fuente,
  type Incidencia,
  type ItemCola,
  type Listas,
  type Metricas,
  type Propuesta,
  type Riesgo,
  type Episodio,
} from "./contrato";

/** Base de la API. En desarrollo, el puerto que levanta `uvicorn`. */
const BASE = process.env.API_URL ?? "http://localhost:8000";

/**
 * Falla de la API o del contrato. `estado` es el código HTTP cuando lo hubo, y
 * `null` cuando ni siquiera se pudo hablar con el servidor.
 */
export class ErrorApi extends Error {
  constructor(
    mensaje: string,
    readonly estado: number | null,
  ) {
    super(mensaje);
    this.name = "ErrorApi";
  }
}

async function pedir<T>(
  ruta: string,
  esquema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  let respuesta: Response;
  try {
    // `no-store`: los datos de la API cambian entre peticiones y una pantalla
    // que muestra una lista de espera vieja es peor que una lenta.
    respuesta = await fetch(`${BASE}${ruta}`, { cache: "no-store", ...init });
  } catch {
    throw new ErrorApi(`No se pudo conectar con la API en ${BASE}`, null);
  }

  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => ({}));
    throw new ErrorApi(cuerpo.detalle ?? cuerpo.error ?? respuesta.statusText, respuesta.status);
  }

  const validado = esquema.safeParse(await respuesta.json().catch(() => null));
  if (!validado.success) {
    // Un contrato roto no se propaga a la pantalla: se corta aquí, donde
    // todavía se puede decir qué campo no calzó.
    throw new ErrorApi(`La respuesta de ${ruta} no calza con el contrato`, respuesta.status);
  }
  return validado.data;
}

function conParametros(ruta: string, parametros: Record<string, string | undefined>): string {
  const buscados = new URLSearchParams();
  for (const [clave, valor] of Object.entries(parametros)) {
    if (valor !== undefined) buscados.set(clave, valor);
  }
  const cadena = buscados.toString();
  return cadena ? `${ruta}?${cadena}` : ruta;
}

export function obtenerMetricas(): Promise<Metricas> {
  return pedir("/metricas", esquemaMetricas);
}

export function obtenerCola(riesgo?: Riesgo): Promise<ItemCola[]> {
  return pedir(conParametros("/cola", { riesgo }), esquemaItemCola.array());
}

export function obtenerListas(especialidad?: string): Promise<Listas> {
  return pedir(conParametros("/listas", { especialidad }), esquemaListas);
}

export function obtenerPacientes(): Promise<Episodio[]> {
  return pedir("/pacientes", esquemaEpisodio.array());
}

export function obtenerFicha(pacienteId: string): Promise<Ficha> {
  return pedir(`/pacientes/${pacienteId}`, esquemaFicha);
}

export function obtenerFuentes(): Promise<Fuente[]> {
  return pedir("/fuentes", esquemaFuente.array());
}

export function obtenerIncidencias(
  filtros: { estado?: string; fuenteId?: string } = {},
): Promise<Incidencia[]> {
  return pedir(conParametros("/incidencias", filtros), esquemaIncidencia.array());
}

export function obtenerPropuestas(estado?: string): Promise<Propuesta[]> {
  return pedir(conParametros("/propuestas", { estado }), esquemaPropuesta.array());
}

interface CuerpoResolucion {
  estado: "aprobada" | "rechazada";
  accion?: string;
  nota?: string;
}

export function resolverPropuesta(id: string, cuerpo: CuerpoResolucion): Promise<Propuesta> {
  return pedir(`/propuestas/${id}`, esquemaPropuesta, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
}

export function resolverIncidencia(id: string): Promise<Incidencia> {
  return pedir(`/incidencias/${id}`, esquemaIncidencia, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ estado: "resuelta" }),
  });
}

export function crearFuente(cuerpo: {
  nombre: string;
  etiqueta: string;
  detalle?: string;
}): Promise<Fuente> {
  return pedir("/fuentes", esquemaFuente, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
}
```

- [ ] **Step 4: Correr el test**

Run: `npx vitest run src/lib/api/cliente.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 5: Commit**

```bash
git add src/lib/api/cliente.ts src/lib/api/cliente.test.ts
git commit -m "feat: consumir la API con un cliente que valida en el borde"
```

---

### Task 4: Route handlers como proxy

**Files:**
- Modify: `src/app/api/cola/route.ts`, `listas/route.ts`, `metricas/route.ts`, `pacientes/route.ts`, `pacientes/[id]/route.ts`, `fuentes/route.ts`, `propuestas/[id]/route.ts`, `incidencias/[id]/route.ts`
- Create: `src/lib/api/proxy.ts`
- Test: `src/app/api/proxy.test.ts`
- Delete: `src/app/api/fuentes/fuentes.test.ts`, `src/app/api/propuestas/propuestas.test.ts` (prueban el store, que desaparece)

**Interfaces:**
- Consumes: el cliente de la Tarea 3.
- Produces: `responder<T>(fn: () => Promise<T>): Promise<Response>`, que traduce `ErrorApi` a la respuesta HTTP correcta.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/app/api/proxy.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorApi } from "@/lib/api/cliente";
import { responder } from "@/lib/api/proxy";

afterEach(() => vi.restoreAllMocks());

describe("responder", () => {
  it("devuelve el cuerpo tal cual cuando todo sale bien", async () => {
    const respuesta = await responder(async () => ({ enEspera: 3 }));

    expect(respuesta.status).toBe(200);
    expect(await respuesta.json()).toEqual({ enEspera: 3 });
  });

  it("propaga el estado de la API cuando es un error del cliente", async () => {
    const respuesta = await responder(async () => {
      throw new ErrorApi("no existe", 404);
    });

    expect(respuesta.status).toBe(404);
    expect((await respuesta.json()).error).toBe("no_encontrado");
  });

  it("traduce a 502 cuando la API no responde", async () => {
    const respuesta = await responder(async () => {
      throw new ErrorApi("sin conexión", null);
    });

    expect(respuesta.status).toBe(502);
    expect((await respuesta.json()).error).toBe("api_no_disponible");
  });

  it("traduce a 502 cuando la API responde algo que no valida", async () => {
    // Un 200 de la API cuyo cuerpo no calza llega aquí con estado 200: para
    // quien consume `web`, la falla es del enlace, no del navegador.
    const respuesta = await responder(async () => {
      throw new ErrorApi("no calza con el contrato", 200);
    });

    expect(respuesta.status).toBe(502);
    expect((await respuesta.json()).error).toBe("contrato_roto");
  });

  it("no deja escapar un error inesperado como 200", async () => {
    const respuesta = await responder(async () => {
      throw new Error("algo raro");
    });

    expect(respuesta.status).toBe(500);
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/app/api/proxy.test.ts`
Expected: FAIL — no se resuelve `@/lib/api/proxy`.

- [ ] **Step 3: Implementar el proxy**

Crear `src/lib/api/proxy.ts`:

```ts
import { ErrorApi } from "./cliente";

/** Códigos que la API usa para decir «el cliente pidió mal». Se propagan. */
const DEL_CLIENTE = new Set([400, 404, 409, 422]);

const SLUG: Record<number, string> = {
  400: "parametro_invalido",
  404: "no_encontrado",
  409: "conflicto",
  422: "no_procesable",
};

/**
 * Envuelve una llamada al cliente y la traduce a la respuesta HTTP que el
 * navegador espera.
 *
 * Un error del cliente se propaga con su código, porque la pantalla sabe qué
 * hacer con un 404 o un 409. Todo lo demás —API caída, contrato roto— es 502:
 * desde el navegador, el enlace entre `web` y `api` es lo que falló, y decir
 * 200 o 500 escondería exactamente eso.
 */
export async function responder<T>(fn: () => Promise<T>): Promise<Response> {
  try {
    return Response.json(await fn());
  } catch (fallo) {
    if (!(fallo instanceof ErrorApi)) {
      return Response.json(
        { error: "error_inesperado", detalle: String(fallo) },
        { status: 500 },
      );
    }

    if (fallo.estado !== null && DEL_CLIENTE.has(fallo.estado)) {
      return Response.json(
        { error: SLUG[fallo.estado], detalle: fallo.message },
        { status: fallo.estado },
      );
    }

    return Response.json(
      {
        error: fallo.estado === null ? "api_no_disponible" : "contrato_roto",
        detalle: fallo.message,
      },
      { status: 502 },
    );
  }
}
```

- [ ] **Step 4: Reescribir los ocho handlers**

`src/app/api/metricas/route.ts`:

```ts
import { obtenerMetricas } from "@/lib/api/cliente";
import { responder } from "@/lib/api/proxy";

export async function GET() {
  return responder(obtenerMetricas);
}
```

`src/app/api/cola/route.ts`:

```ts
import { obtenerCola } from "@/lib/api/cliente";
import { responder } from "@/lib/api/proxy";
import { esquemaRiesgo } from "@/lib/api/contrato";

export async function GET(request: Request) {
  const parametro = new URL(request.url).searchParams.get("riesgo");
  if (parametro === null) return responder(() => obtenerCola());

  const riesgo = esquemaRiesgo.safeParse(parametro);
  if (!riesgo.success) {
    return Response.json(
      { error: "parametro_invalido", detalle: "Riesgo inválido" },
      { status: 400 },
    );
  }
  return responder(() => obtenerCola(riesgo.data));
}
```

`src/app/api/listas/route.ts`:

```ts
import { obtenerListas } from "@/lib/api/cliente";
import { responder } from "@/lib/api/proxy";

export async function GET(request: Request) {
  const especialidad = new URL(request.url).searchParams.get("especialidad") ?? undefined;
  return responder(() => obtenerListas(especialidad));
}
```

`src/app/api/pacientes/route.ts`:

```ts
import { obtenerPacientes } from "@/lib/api/cliente";
import { responder } from "@/lib/api/proxy";

export async function GET() {
  return responder(obtenerPacientes);
}
```

`src/app/api/pacientes/[id]/route.ts`:

```ts
import { obtenerFicha } from "@/lib/api/cliente";
import { responder } from "@/lib/api/proxy";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return responder(() => obtenerFicha(id));
}
```

`src/app/api/fuentes/route.ts`:

```ts
import { crearFuente, obtenerFuentes } from "@/lib/api/cliente";
import { esquemaFuenteNueva } from "@/lib/api/esquemas";
import { responder } from "@/lib/api/proxy";

export async function GET() {
  return responder(obtenerFuentes);
}

export async function POST(request: Request) {
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json(
      { error: "parametro_invalido", detalle: "El cuerpo no es JSON válido" },
      { status: 400 },
    );
  }

  const validado = esquemaFuenteNueva.safeParse(cuerpo);
  if (!validado.success) {
    return Response.json(
      { error: "parametro_invalido", detalle: "Datos de la fuente inválidos" },
      { status: 400 },
    );
  }
  return responder(() => crearFuente(validado.data));
}
```

`src/app/api/propuestas/[id]/route.ts`:

```ts
import { resolverPropuesta } from "@/lib/api/cliente";
import { esquemaResolucion } from "@/lib/api/esquemas";
import { responder } from "@/lib/api/proxy";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json(
      { error: "parametro_invalido", detalle: "El cuerpo no es JSON válido" },
      { status: 400 },
    );
  }

  const validado = esquemaResolucion.safeParse(cuerpo);
  if (!validado.success) {
    return Response.json(
      { error: "parametro_invalido", detalle: "Datos de resolución inválidos" },
      { status: 400 },
    );
  }
  return responder(() => resolverPropuesta(id, validado.data));
}
```

`src/app/api/incidencias/[id]/route.ts`:

```ts
import { resolverIncidencia } from "@/lib/api/cliente";
import { esquemaIncidencia as esquemaCuerpo } from "@/lib/api/esquemas";
import { responder } from "@/lib/api/proxy";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json(
      { error: "parametro_invalido", detalle: "El cuerpo no es JSON válido" },
      { status: 400 },
    );
  }

  if (!esquemaCuerpo.safeParse(cuerpo).success) {
    return Response.json(
      { error: "parametro_invalido", detalle: "Solo se admite estado: resuelta" },
      { status: 400 },
    );
  }
  return responder(() => resolverIncidencia(id));
}
```

- [ ] **Step 5: Borrar los tests del store**

```bash
git rm src/app/api/fuentes/fuentes.test.ts src/app/api/propuestas/propuestas.test.ts
```

Prueban `agregarFuente` y `resolverPropuesta` del store en memoria, que desaparece en la Tarea 11. Su cobertura equivalente vive ahora en `api`, donde está la lógica.

- [ ] **Step 6: Correr los tests**

Run: `npx vitest run src/app/api src/lib/api`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/api src/lib/api
git commit -m "feat: dejar los route handlers como proxy delgado hacia la API"
```

---

### Task 5: Dashboard

**Files:**
- Modify: `src/app/page.tsx`
- Test: `src/app/dashboard.test.tsx` (crear)
- Delete: `src/components/grafico-flujo.tsx`, `src/components/grafico-flujo.test.tsx`

**Interfaces:**
- Consumes: `obtenerMetricas`, `obtenerPacientes` del cliente.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/app/dashboard.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DashboardPage from "./page";

vi.mock("@/lib/api/cliente", () => ({
  obtenerMetricas: vi.fn(),
  obtenerPacientes: vi.fn(),
}));

const { obtenerMetricas, obtenerPacientes } = await import("@/lib/api/cliente");

afterEach(() => vi.clearAllMocks());

const METRICAS = {
  enEspera: 500,
  fueraDePlazo: 0,
  sinMovimiento: 17,
  trazabilidadOk: 26,
  propuestasPendientes: 3,
};

describe("DashboardPage", () => {
  it("muestra las cuatro métricas del contrato", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([]);

    render(await DashboardPage());

    expect(screen.getByText("500")).toBeInTheDocument();
    expect(screen.getByText("26%")).toBeInTheDocument();
  });

  it("el flujo mensual queda pendiente de diseño, no como gráfico vacío", async () => {
    vi.mocked(obtenerMetricas).mockResolvedValue(METRICAS);
    vi.mocked(obtenerPacientes).mockResolvedValue([]);

    render(await DashboardPage());

    expect(screen.getByText(/pendiente de diseño/i)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /ingresos y egresos/i })).not.toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/app/dashboard.test.tsx`
Expected: FAIL — la página todavía llama al store y renderiza el gráfico.

- [ ] **Step 3: Reescribir la página**

En `src/app/page.tsx`, reemplazar los imports del store y el bloque del gráfico:

```tsx
import { FilaEpisodio } from "@/components/fila-episodio";
import { KpiCard } from "@/components/kpi-card";
import { PendienteDeDiseno } from "@/components/pendiente-de-diseno";
import { Tabla } from "@/components/ui/tabla";
import { Tarjeta } from "@/components/ui/tarjeta";
import { obtenerMetricas, obtenerPacientes } from "@/lib/api/cliente";

export default async function DashboardPage() {
  const [metricas, episodios] = await Promise.all([obtenerMetricas(), obtenerPacientes()]);
```

El KPI de sin movimiento pierde la constante local, que vivía en el dominio que se elimina:

```tsx
        <KpiCard
          etiqueta="Sin movimiento"
          valor={metricas.sinMovimiento.toLocaleString("es-CL")}
          detalle="más de 30 días sin registro, en cualquier nivel"
        />
```

Donde estaba `<GraficoFlujo ... />`, poner:

```tsx
      <PendienteDeDiseno
        titulo="Flujo mensual"
        descripcion="Ingresos, agendamientos y egresos mes a mes. La fuente actual no reporta agendamiento ni egreso, así que dos de las tres series estarían en cero: un gráfico así se lee como error y no como el hallazgo que es. Se dibuja cuando exista una fuente que los reporte."
      />
```

El resto de la página usa `episodios` en vez de `items`; cada elemento ya es un `Episodio` con su `paciente` anidado.

- [ ] **Step 4: Borrar el gráfico**

```bash
git rm src/components/grafico-flujo.tsx src/components/grafico-flujo.test.tsx
```

**Atención:** ambos archivos tienen cambios sin commitear de otro trabajo. Confirmar con quien los escribió antes de borrarlos; si esos cambios importan, commitearlos primero en su propia rama.

- [ ] **Step 5: Correr los tests**

Run: `npx vitest run src/app`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/page.tsx src/app/dashboard.test.tsx src/components
git commit -m "feat: alimentar el dashboard desde la API"
```

---

### Task 6: `/cola`

**Files:**
- Modify: `src/app/cola/page.tsx`, `src/components/tarjeta-propuesta.tsx`, `src/components/tarjeta-propuesta.test.tsx`
- Test: `src/app/cola/cola.test.tsx` (crear)

**Interfaces:**
- Consumes: `obtenerCola` del cliente; el tipo `ItemCola` de la Tarea 2.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/app/cola/cola.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ColaPage from "./page";

vi.mock("@/lib/api/cliente", () => ({ obtenerCola: vi.fn() }));
const { obtenerCola } = await import("@/lib/api/cliente");

afterEach(() => vi.clearAllMocks());

describe("ColaPage", () => {
  it("cuando no hay trabajo pendiente lo dice y enlaza al catálogo", async () => {
    // Con la maestra recién cargada no hay ninguna propuesta: la cola vacía
    // significa «nada que decidir», no «nadie esperando».
    vi.mocked(obtenerCola).mockResolvedValue([]);

    render(await ColaPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByText(/no hay propuestas pendientes/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /listas de espera/i })).toHaveAttribute(
      "href",
      "/listas",
    );
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/app/cola`
Expected: FAIL — la página llama al store.

- [ ] **Step 3: Reescribir la página**

```tsx
import Link from "next/link";
import { FiltrosRiesgo } from "@/components/filtros-riesgo";
import { TarjetaPropuesta } from "@/components/tarjeta-propuesta";
import { obtenerCola } from "@/lib/api/cliente";
import type { Riesgo } from "@/lib/api/contrato";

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

  const todo = await obtenerCola();
  const items = filtro ? todo.filter((i) => i.episodio.riesgo === filtro) : todo;

  const conteos = {
    rojo: todo.filter((i) => i.episodio.riesgo === "rojo").length,
    ambar: todo.filter((i) => i.episodio.riesgo === "ambar").length,
    verde: todo.filter((i) => i.episodio.riesgo === "verde").length,
  };

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Mi cola</h1>
        <p className="text-xs opacity-60">
          Priorizada por el Contralor · {todo.length}{" "}
          {todo.length === 1 ? "propuesta pendiente" : "propuestas pendientes"}
        </p>
      </div>

      {todo.length > 0 && <FiltrosRiesgo activo={filtro} conteos={conteos} />}

      {todo.length === 0 ? (
        <p className="rounded-lg border border-dashed border-borde p-6 text-center text-sm opacity-70">
          No hay propuestas pendientes: ningún agente ha levantado un caso todavía.
          Los pacientes en espera están en{" "}
          <Link href="/listas" className="underline">
            Listas de espera
          </Link>
          .
        </p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {items.map((item) => (
            <TarjetaPropuesta key={item.episodio.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
```

La distinción es la que el contrato fija: `/cola` es la cola de trabajo y `/listas` el catálogo. Una cola vacía no puede leerse como «no hay pacientes esperando».

- [ ] **Step 4: Adaptar `TarjetaPropuesta`**

Su prop pasa de `ItemColaPendiente` a `ItemCola`. Los accesos cambian así: `item.paciente` → `item.episodio.paciente`, `item.riesgo` → `item.episodio.riesgo`, `item.diasEspera` → `item.episodio.diasEspera`, `item.ges` → `item.episodio.ges`, `item.propuesta` → `item.propuestas[0]`. El componente muestra la primera propuesta pendiente; si hay más de una, se listan todas con el mismo bloque.

En su test, reemplazar el objeto `ITEM` por la forma nueva:

```tsx
const ITEM: ItemCola = {
  episodio: {
    id: "epi-1",
    paciente: {
      id: "pac-1",
      nombre: "María Soledad González Rojas",
      rut: "12345678-5",
      edadRango: "60-69",
      prevision: "FONASA B",
    },
    especialidad: "Traumatología",
    establecimiento: "Hospital A",
    fechaIngreso: "2026-06-08",
    fechaUltimoMovimiento: "2026-06-24",
    esGes: true,
    plazoGesDias: 60,
    diasEspera: 58,
    diasSinMovimiento: 42,
    riesgo: "rojo",
    ges: { aplica: true, diaActual: 58, plazo: 60, vencido: false },
    estadoRuta: "en_espera",
    cerrado: false,
  },
  propuestas: [
    {
      id: "prop-1",
      episodioId: "epi-1",
      agente: "contralor",
      motivo: "GES en día 58 de 60 y sin hora agendada",
      accionPropuesta: "Agendar en Hospital B",
      accionAprobada: null,
      nota: null,
      estado: "pendiente",
      resolutor: null,
      resueltaEn: null,
    },
  ],
};
```

Los casos del test siguen siendo los mismos: muestra el motivo y la acción, aprueba enviando el estado, envía la acción editada, muestra el error del 409 y el de red.

- [ ] **Step 5: Correr los tests**

Run: `npx vitest run src/app/cola src/components/tarjeta-propuesta.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/cola src/components/tarjeta-propuesta.tsx src/components/tarjeta-propuesta.test.tsx
git commit -m "feat: alimentar la cola desde la API y decir cuando no hay trabajo"
```

---

### Task 7: `/listas`

**Files:**
- Modify: `src/app/listas/page.tsx`, `src/components/fila-episodio.tsx`, `src/components/fila-episodio.test.tsx`
- Test: `src/app/listas/listas.test.tsx` (crear)

**Interfaces:**
- Consumes: `obtenerListas`; los tipos `Listas`, `Episodio`, `ResumenEspecialidad`.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/app/listas/listas.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ListasPage from "./page";

vi.mock("@/lib/api/cliente", () => ({ obtenerListas: vi.fn(), obtenerFuentes: vi.fn() }));
const { obtenerListas, obtenerFuentes } = await import("@/lib/api/cliente");

afterEach(() => vi.clearAllMocks());

describe("ListasPage", () => {
  it("separa lo que espera de lo cerrado en el índice de especialidades", async () => {
    vi.mocked(obtenerFuentes).mockResolvedValue([]);
    vi.mocked(obtenerListas).mockResolvedValue({
      especialidades: [
        { nombre: "Traumatología", enEspera: 12, cerrados: 3, rojos: 5 },
        { nombre: "Oftalmología", enEspera: 7, cerrados: 0, rojos: 1 },
      ],
      items: [],
    });

    render(await ListasPage({ searchParams: Promise.resolve({}) }));

    // La cifra que se lee junto a la especialidad es la de en espera: el
    // total incluía egresados y contradecía al KPI del tablero.
    expect(screen.getByText(/traumatología/i)).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/app/listas`
Expected: FAIL — la página llama a `obtenerListas` del store, con otra forma.

- [ ] **Step 3: Reescribir la página**

Cambiar el import a `import { obtenerFuentes, obtenerListas } from "@/lib/api/cliente";` y la carga a:

```tsx
  const [{ especialidades, items }, fuentes] = await Promise.all([
    obtenerListas(especialidad),
    obtenerFuentes(),
  ]);
```

Donde el índice mostraba `e.total`, mostrar `e.enEspera`, y donde había una selección de caso, usar `items.find((i) => i.id === caso) ?? items[0] ?? null`. Cada `item` es ahora un `Episodio` plano con su `paciente` anidado: `item.episodio.especialidad` pasa a `item.especialidad`, y `item.paciente.nombre` sigue igual.

- [ ] **Step 4: Adaptar `FilaEpisodio`**

Su prop pasa de `ItemCola` (del store) a `Episodio`. Los accesos: `item.episodio.X` → `item.X`, `item.paciente` → `item.paciente`, `item.riesgo` → `item.riesgo`, `item.ges` → `item.ges`, `item.cerrado` → `item.cerrado`. Donde mostraba `paciente.edad` como número, pasa a `paciente.edadRango`, que es texto:

```tsx
        <span className="text-xs opacity-60">{item.paciente.edadRango} años</span>
```

En su test, reemplazar el objeto por un `Episodio` con la forma de la tabla del contrato, y agregar un caso:

```tsx
it("muestra el tramo etario y no una edad inventada", () => {
  render(<FilaEpisodio item={{ ...EPISODIO, paciente: { ...EPISODIO.paciente, edadRango: "70-79" } }} />);
  expect(screen.getByText(/70-79/)).toBeInTheDocument();
});
```

- [ ] **Step 5: Correr los tests**

Run: `npx vitest run src/app/listas src/components/fila-episodio.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/listas src/components/fila-episodio.tsx src/components/fila-episodio.test.tsx
git commit -m "feat: alimentar las listas desde la API con su indice por especialidad"
```

---

### Task 8: `/pacientes` y la ficha

**Files:**
- Modify: `src/app/pacientes/page.tsx`, `src/app/pacientes/[id]/page.tsx`, `src/app/pacientes/[id]/page.test.tsx`, `src/components/matriz-fuentes.tsx`, `src/components/timeline-trazabilidad.tsx`
- Test: `src/app/pacientes/[id]/page.test.tsx`

**Interfaces:**
- Consumes: `obtenerPacientes`, `obtenerFicha`, `obtenerFuentes`; los tipos `Ficha`, `EpisodioFicha`, `Cobertura`.

- [ ] **Step 1: Escribir el test que falla**

Reemplazar el contenido de `src/app/pacientes/[id]/page.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PacientePage from "./page";

vi.mock("@/lib/api/cliente", () => ({ obtenerFicha: vi.fn(), obtenerFuentes: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: vi.fn(() => { throw new Error("notFound"); }) }));

const { obtenerFicha, obtenerFuentes } = await import("@/lib/api/cliente");
const { ErrorApi } = await import("@/lib/api/cliente");

afterEach(() => vi.clearAllMocks());

const FICHA = {
  paciente: {
    id: "pac-1",
    nombre: "Rosa Millaray Coñuepan",
    rut: "12345678-5",
    edadRango: "60-69",
    prevision: null,
  },
  episodios: [
    {
      id: "epi-1",
      paciente: {
        id: "pac-1",
        nombre: "Rosa Millaray Coñuepan",
        rut: "12345678-5",
        edadRango: "60-69",
        prevision: null,
      },
      especialidad: "Traumatología",
      establecimiento: "Hospital Regional",
      fechaIngreso: "2025-09-15",
      fechaUltimoMovimiento: "2026-08-01",
      esGes: false,
      plazoGesDias: null,
      diasEspera: 324,
      diasSinMovimiento: 4,
      riesgo: "ambar",
      ges: { aplica: false, diaActual: null, plazo: null, vencido: false },
      estadoRuta: "derivacion",
      cerrado: false,
      cobertura: [
        {
          tipo: "derivacion",
          fecha: "2025-09-15",
          fuentes: ["SIGTE"],
          inconsistente: false,
          observacion: null,
        },
        {
          tipo: "agendamiento",
          fecha: null,
          fuentes: [],
          inconsistente: false,
          observacion: null,
        },
      ],
      propuestas: [],
    },
  ],
};

describe("PacientePage", () => {
  it("muestra el tramo etario y la previsión ausente sin inventar nada", async () => {
    vi.mocked(obtenerFicha).mockResolvedValue(FICHA);
    vi.mocked(obtenerFuentes).mockResolvedValue([]);

    render(await PacientePage({ params: Promise.resolve({ id: "pac-1" }) }));

    expect(screen.getByText(/60-69/)).toBeInTheDocument();
    expect(screen.getByText(/sin previsión registrada/i)).toBeInTheDocument();
  });

  it("marca el hito sin respaldo como vacío de trazabilidad", async () => {
    vi.mocked(obtenerFicha).mockResolvedValue(FICHA);
    vi.mocked(obtenerFuentes).mockResolvedValue([]);

    render(await PacientePage({ params: Promise.resolve({ id: "pac-1" }) }));

    expect(screen.getByText(/ninguna fuente registró este hito/i)).toBeInTheDocument();
  });

  it("un paciente inexistente va a not-found y no revienta", async () => {
    vi.mocked(obtenerFicha).mockRejectedValue(new ErrorApi("no existe", 404));
    vi.mocked(obtenerFuentes).mockResolvedValue([]);

    await expect(
      PacientePage({ params: Promise.resolve({ id: "pac-9" }) }),
    ).rejects.toThrow("notFound");
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run "src/app/pacientes/[id]"`
Expected: FAIL — la página llama al store.

- [ ] **Step 3: Reescribir `/pacientes`**

```tsx
import { FilaEpisodio } from "@/components/fila-episodio";
import { Tabla } from "@/components/ui/tabla";
import { obtenerPacientes } from "@/lib/api/cliente";

export default async function PacientesPage() {
  const episodios = await obtenerPacientes();
  // el resto del render, con `episodios` en lugar de los items del store
}
```

- [ ] **Step 4: Reescribir la ficha**

```tsx
import { notFound } from "next/navigation";
import { ErrorApi, obtenerFicha, obtenerFuentes } from "@/lib/api/cliente";

export default async function PacientePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let ficha;
  try {
    ficha = await obtenerFicha(id);
  } catch (fallo) {
    // Solo el 404 es «no existe». Un 502 es la API caída, y esconderlo tras
    // un not-found diría que el paciente no existe cuando sí existe.
    if (fallo instanceof ErrorApi && fallo.estado === 404) notFound();
    throw fallo;
  }

  const fuentes = await obtenerFuentes();
  const { paciente, episodios } = ficha;
  const episodio = episodios[0];
```

La previsión ausente se dice, no se rellena:

```tsx
  <span>{paciente.prevision ?? "Sin previsión registrada"}</span>
```

Y la edad pasa a `paciente.edadRango`.

- [ ] **Step 5: Adaptar los componentes de trazabilidad**

`TimelineTrazabilidad` y `MatrizFuentes` reciben hoy `Hito[]` y calculan la cobertura. Ahora reciben `Cobertura[]`, que llega calculada. Sus props pasan a:

```tsx
export function TimelineTrazabilidad({
  cobertura,
  fuentes,
  diasSinMovimiento,
  propuesta,
}: {
  cobertura: Cobertura[];
  fuentes: Fuente[];
  diasSinMovimiento: number;
  propuesta?: string;
})
```

Dentro, `hito.fuentes.length === 0` pasa a `c.fuentes.length === 0` —el vacío de trazabilidad se mantiene tal cual— y la etiqueta de la fuente se busca por slug: `fuentes.find((f) => f.slug === slug)?.etiqueta ?? slug`.

`MatrizFuentes` recibe `cobertura` y `fuentes`, y arma sus columnas con los slugs del catálogo.

- [ ] **Step 6: Correr los tests**

Run: `npx vitest run src/app/pacientes src/components`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/app/pacientes src/components
git commit -m "feat: alimentar pacientes y su ficha desde la API"
```

---

### Task 9: `/aprobaciones` y las pantallas de agentes

**Files:**
- Modify: `src/app/aprobaciones/page.tsx`, `src/app/agentes/contralor/page.tsx`, `src/app/agentes/recolector/page.tsx`, `src/components/consola-fuentes.tsx`, `src/components/panel-agentes.tsx`, `src/components/panel-agentes.test.tsx`
- Test: `src/app/aprobaciones/aprobaciones.test.tsx` (crear)

**Interfaces:**
- Consumes: `obtenerPropuestas`, `obtenerCola`, `obtenerFuentes`, `obtenerIncidencias`.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/app/aprobaciones/aprobaciones.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AprobacionesPage from "./page";

vi.mock("@/lib/api/cliente", () => ({ obtenerPropuestas: vi.fn() }));
const { obtenerPropuestas } = await import("@/lib/api/cliente");

afterEach(() => vi.clearAllMocks());

const RESUELTA = {
  id: "prop-1",
  episodioId: "epi-1",
  agente: "contralor" as const,
  motivo: "Episodio con ruta completa",
  accionPropuesta: "Cerrar episodio",
  accionAprobada: "Cerrar episodio y notificar al CESFAM",
  nota: "Se agrega la notificación.",
  estado: "aprobada" as const,
  resolutor: "gestor",
  resueltaEn: "2026-08-04T12:00:00Z",
};

describe("AprobacionesPage", () => {
  it("distingue lo que propuso el agente de lo que aprobó la persona", async () => {
    vi.mocked(obtenerPropuestas).mockResolvedValue([RESUELTA]);

    render(await AprobacionesPage());

    expect(screen.getByText("Cerrar episodio")).toBeInTheDocument();
    expect(screen.getByText(/notificar al CESFAM/)).toBeInTheDocument();
    expect(screen.getByText(/modificada por una persona/i)).toBeInTheDocument();
  });

  it("sin decisiones registradas lo dice en vez de mostrar una tabla vacía", async () => {
    vi.mocked(obtenerPropuestas).mockResolvedValue([]);

    render(await AprobacionesPage());

    expect(screen.getByText(/todavía no se ha resuelto/i)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/app/aprobaciones`
Expected: FAIL — la página llama al store.

- [ ] **Step 3: Reescribir las páginas**

`/aprobaciones` carga con `const propuestas = await obtenerPropuestas();` y separa en pendientes y resueltas con `p.estado === "pendiente"`. La tabla conserva sus columnas y el chip *modificada por una persona*, que sale de comparar `accionAprobada` con `accionPropuesta`. La fecha viene en `resueltaEn`, que es un instante ISO: se presenta con `fechaCorta(p.resueltaEn.slice(0, 10))`.

`/agentes/contralor` pasa a `const items = await obtenerCola();` y filtra los rojos con `i.episodio.riesgo === "rojo"`.

`/agentes/recolector` pasa a:

```tsx
const [fuentes, incidencias] = await Promise.all([
  obtenerFuentes(),
  obtenerIncidencias({ estado: "abierta" }),
]);
```

`ConsolaFuentes` recibe ahora `fuentes` e `incidencias` por separado, en vez de fuentes con incidencias anidadas — el contrato no las anida, para no duplicar el mismo recurso en dos rutas con dos formas. Agrupa por `incidencia.fuenteId`. La antigüedad de lectura se deriva al presentar, porque `ultimaLectura` es un instante:

```tsx
/** Minutos desde la última lectura. `null` si nunca se leyó de la fuente. */
function minutosDesde(instante: string | null, ahora: Date): number | null {
  if (instante === null) return null;
  return Math.floor((ahora.getTime() - Date.parse(instante)) / 60000);
}
```

Un número de minutos calculado en el servidor deja de ser cierto apenas la página queda abierta; por eso viaja el instante y el cliente deriva.

- [ ] **Step 4: Quitar el generador de slug duplicado**

`src/components/formulario-fuente.tsx` tiene `previsualizarId`, que replica la regla del slug para anticiparlo mientras se escribe. Es exactamente el segundo generador que el traslado a `api` existe para evitar: divergen en el primer nombre con acento, y a partir de ahí la previsualización miente.

Se borra la función y el campo de previsualización. El slug lo devuelve `POST /fuentes` en la respuesta, así que la confirmación muestra el real:

```tsx
      const fuente = await respuesta.json();
      setMensaje(`Fuente creada con el identificador ${fuente.slug}.`);
```

Su test pasa a verificar eso: que el identificador mostrado sale de la respuesta y no de un cálculo local.

```tsx
it("muestra el identificador que devolvió el servidor, no uno calculado", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ slug: "FICHA_CLINICA" }), { status: 200 }),
  );

  render(<FormularioFuente />);
  await userEvent.type(screen.getByRole("textbox", { name: /nombre/i }), "Ficha clínica");
  await userEvent.type(screen.getByRole("textbox", { name: /etiqueta/i }), "HIS");
  await userEvent.click(screen.getByRole("button", { name: /conectar/i }));

  expect(await screen.findByText(/FICHA_CLINICA/)).toBeInTheDocument();
});
```

- [ ] **Step 5: Correr los tests**

Run: `npx vitest run src/app/aprobaciones src/app/agentes src/components`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/aprobaciones src/app/agentes src/components
git commit -m "feat: alimentar aprobaciones y las consolas de agentes desde la API"
```

---

### Task 10: Navegación y medidor

**Files:**
- Modify: `src/app/layout.tsx`, `src/components/sidebar-nav.tsx`, `src/components/sidebar-nav.test.tsx`, `src/components/medidor-plazo.tsx`
- Create: `src/lib/api/navegacion.ts`
- Test: `src/lib/api/navegacion.test.ts`

**Interfaces:**
- Consumes: `obtenerCola`, `obtenerIncidencias`.
- Produces: `ResumenNavegacion` y `obtenerResumenNavegacion(): Promise<ResumenNavegacion>`, con los campos `pendientes`, `porRiesgo`, `incidencias` y `masApremiante`.

- [ ] **Step 1: Escribir el test que falla**

Crear `src/lib/api/navegacion.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { obtenerResumenNavegacion } from "./navegacion";

vi.mock("./cliente", () => ({ obtenerCola: vi.fn(), obtenerIncidencias: vi.fn() }));
const { obtenerCola, obtenerIncidencias } = await import("./cliente");

afterEach(() => vi.clearAllMocks());

function item(riesgo: "rojo" | "ambar" | "verde", diasEspera: number) {
  return {
    episodio: {
      id: `e-${riesgo}-${diasEspera}`,
      paciente: { id: "p", nombre: "N", rut: "1-9", edadRango: "60-69", prevision: null },
      especialidad: "Traumatología",
      establecimiento: "H",
      fechaIngreso: "2025-01-01",
      fechaUltimoMovimiento: "2026-08-01",
      esGes: false,
      plazoGesDias: null,
      diasEspera,
      diasSinMovimiento: 4,
      riesgo,
      ges: { aplica: false, diaActual: null, plazo: null, vencido: false },
      estadoRuta: "en_espera",
      cerrado: false,
    },
    propuestas: [],
  };
}

describe("obtenerResumenNavegacion", () => {
  it("cuenta la cola por nivel y las incidencias abiertas", async () => {
    vi.mocked(obtenerCola).mockResolvedValue([item("rojo", 300), item("verde", 10)]);
    vi.mocked(obtenerIncidencias).mockResolvedValue([
      { id: "i1", fuenteId: "f1", fuenteSlug: "PDF", episodioId: null, motivo: "m", estado: "abierta" },
    ]);

    const resumen = await obtenerResumenNavegacion();

    expect(resumen.pendientes).toBe(2);
    expect(resumen.porRiesgo).toEqual({ rojo: 1, ambar: 0, verde: 1 });
    expect(resumen.incidencias).toBe(1);
  });

  it("el caso más apremiante es el de mayor riesgo y, a igual riesgo, el que más espera", async () => {
    vi.mocked(obtenerCola).mockResolvedValue([
      item("verde", 500),
      item("rojo", 100),
      item("rojo", 300),
    ]);
    vi.mocked(obtenerIncidencias).mockResolvedValue([]);

    const resumen = await obtenerResumenNavegacion();

    expect(resumen.masApremiante?.diasEspera).toBe(300);
  });

  it("sin cola no hay caso apremiante", async () => {
    vi.mocked(obtenerCola).mockResolvedValue([]);
    vi.mocked(obtenerIncidencias).mockResolvedValue([]);

    expect((await obtenerResumenNavegacion()).masApremiante).toBeNull();
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npx vitest run src/lib/api/navegacion.test.ts`
Expected: FAIL — no se resuelve `./navegacion`.

- [ ] **Step 3: Implementar**

Crear `src/lib/api/navegacion.ts`:

```ts
import { obtenerCola, obtenerIncidencias } from "./cliente";
import type { Riesgo } from "./contrato";

export interface ResumenNavegacion {
  /** Propuestas del Contralor sin resolver. */
  pendientes: number;
  porRiesgo: Record<Riesgo, number>;
  /** Incidencias de ingesta que esperan mano humana. */
  incidencias: number;
  /** El caso con menos margen, o `null` si no queda nada pendiente. */
  masApremiante: {
    especialidad: string;
    diaActual: number | null;
    plazo: number | null;
    diasSinMovimiento: number;
    diasEspera: number;
    esGes: boolean;
  } | null;
}

const ORDEN: Record<Riesgo, number> = { rojo: 0, ambar: 1, verde: 2 };

/**
 * Lo que la navegación necesita saber del estado del sistema. Va aparte de las
 * consultas de cada pantalla porque el layout la pide en cada render.
 */
export async function obtenerResumenNavegacion(): Promise<ResumenNavegacion> {
  const [cola, incidencias] = await Promise.all([
    obtenerCola(),
    obtenerIncidencias({ estado: "abierta" }),
  ]);

  const porRiesgo: Record<Riesgo, number> = {
    rojo: cola.filter((i) => i.episodio.riesgo === "rojo").length,
    ambar: cola.filter((i) => i.episodio.riesgo === "ambar").length,
    verde: cola.filter((i) => i.episodio.riesgo === "verde").length,
  };

  // La API no garantiza orden en `/cola`: se ordena aquí, por riesgo y, a
  // igual riesgo, por lo que más lleva esperando.
  const ordenada = [...cola].sort((a, b) => {
    const porNivel = ORDEN[a.episodio.riesgo] - ORDEN[b.episodio.riesgo];
    if (porNivel !== 0) return porNivel;
    return b.episodio.diasEspera - a.episodio.diasEspera;
  });

  const primero = ordenada[0]?.episodio ?? null;

  return {
    pendientes: cola.length,
    porRiesgo,
    incidencias: incidencias.length,
    masApremiante: primero
      ? {
          especialidad: primero.especialidad,
          diaActual: primero.ges.diaActual,
          plazo: primero.ges.plazo,
          diasSinMovimiento: primero.diasSinMovimiento,
          diasEspera: primero.diasEspera,
          esGes: primero.ges.aplica,
        }
      : null,
  };
}
```

- [ ] **Step 4: Conectar el layout**

En `src/app/layout.tsx`, cambiar el import a `@/lib/api/navegacion` y hacer el componente asíncrono:

```tsx
export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const resumen = await obtenerResumenNavegacion();
```

En `MedidorPlazo`, `diaActual` y `plazo` pasan a ser nulables. Donde mostraba «día 47 de 60», ahora:

```tsx
  const conPlazo = masApremiante?.esGes && masApremiante.diaActual !== null && masApremiante.plazo !== null;
```

y si no hay plazo, se muestran los días de espera, que siempre existen. El tipo de `ResumenNavegacion` en `sidebar-nav.tsx` se importa desde `@/lib/api/navegacion`.

- [ ] **Step 5: Correr los tests**

Run: `npx vitest run src/lib/api src/components/sidebar-nav.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/app/layout.tsx src/components/sidebar-nav.tsx src/components/sidebar-nav.test.tsx src/components/medidor-plazo.tsx src/lib/api
git commit -m "feat: derivar la navegacion del estado que publica la API"
```

---

### Task 11: Borrar el store y el dominio duplicado

**Files:**
- Delete: `src/lib/store/` completo, `src/lib/dominio/riesgo.ts`, `cobertura.ts`, `cola.ts`, `episodio.ts` y sus tests
- Modify: `src/lib/dominio/tipos.ts`, `src/lib/data/seed.ts`

**Interfaces:**
- Produces: `src/lib/data/seed.ts` como fábrica de fixtures para tests de componentes, sin alimentar la aplicación.

- [ ] **Step 1: Verificar que nadie los importa**

Run: `grep -rn "lib/store\|dominio/riesgo\|dominio/cobertura\|dominio/cola\|dominio/episodio" src/`
Expected: sin resultados. Si aparece alguno, esa pantalla quedó sin migrar: volver a su tarea.

- [ ] **Step 2: Borrar**

```bash
git rm -r src/lib/store
git rm src/lib/dominio/riesgo.ts src/lib/dominio/riesgo.test.ts
git rm src/lib/dominio/cobertura.ts src/lib/dominio/cobertura.test.ts
git rm src/lib/dominio/cola.ts src/lib/dominio/cola.test.ts
git rm src/lib/dominio/episodio.ts src/lib/dominio/episodio.test.ts
```

Su cobertura se trasladó a `api`, donde vive el cálculo. `rut.ts` y `fecha.ts` se conservan: son presentación.

- [ ] **Step 3: Vaciar `tipos.ts` de lo que ahora declara el contrato**

`src/lib/dominio/tipos.ts` queda solo con lo que es de presentación y no viaja en el payload:

```ts
/**
 * Lo que `web` necesita nombrar por su cuenta. Todo lo que viaja en el payload
 * se declara en `@/lib/api/contrato`, derivado de los esquemas zod: declararlo
 * dos veces hace que las dos copias se separen.
 */

export type TipoHito =
  | "derivacion"
  | "priorizacion"
  | "agendamiento"
  | "atencion"
  | "egreso";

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
```

Quien importaba `Riesgo` de aquí pasa a importarlo de `@/lib/api/contrato`.

- [ ] **Step 4: Convertir el seed en fábrica de fixtures**

`src/lib/data/seed.ts` deja de construir el store y pasa a exportar constructores con la forma del contrato, para los tests de componentes:

```ts
import type { Episodio, ItemCola, Paciente } from "@/lib/api/contrato";

export function pacienteDePrueba(cambios: Partial<Paciente> = {}): Paciente {
  return {
    id: "pac-1",
    nombre: "Rosa Millaray Coñuepan",
    rut: "12345678-5",
    edadRango: "60-69",
    prevision: "FONASA B",
    ...cambios,
  };
}

export function episodioDePrueba(cambios: Partial<Episodio> = {}): Episodio {
  return {
    id: "epi-1",
    paciente: pacienteDePrueba(),
    especialidad: "Traumatología",
    establecimiento: "Hospital Regional",
    fechaIngreso: "2025-09-15",
    fechaUltimoMovimiento: "2026-08-01",
    esGes: false,
    plazoGesDias: null,
    diasEspera: 324,
    diasSinMovimiento: 4,
    riesgo: "ambar",
    ges: { aplica: false, diaActual: null, plazo: null, vencido: false },
    estadoRuta: "en_espera",
    cerrado: false,
    ...cambios,
  };
}

export function itemColaDePrueba(cambios: Partial<ItemCola> = {}): ItemCola {
  return { episodio: episodioDePrueba(), propuestas: [], ...cambios };
}
```

Borrar `src/lib/data/seed.test.ts`: probaba la coherencia del store que ya no existe.

- [ ] **Step 5: Correr todo**

Run: `npm test && npm run lint && npm run build`
Expected: PASS los tres. El build es el que detecta un import que quedó colgando y los tests no alcanzan.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "refactor: eliminar el store en memoria y el dominio duplicado"
```

---

### Task 12: Configuración y verificación con la API real

**Files:**
- Create: `.env.example`
- Modify: `README.md`
- Test: verificación manual

**Interfaces:**
- Consumes: todo lo anterior.

- [ ] **Step 1: Declarar la variable de entorno**

Crear `.env.example`:

```
# Base de la API. `web` la consume desde el servidor, no desde el navegador:
# no lleva el prefijo NEXT_PUBLIC_ a propósito.
API_URL=http://localhost:8000
```

- [ ] **Step 2: Documentar cómo se levanta el par**

Agregar al `README.md` de `web`:

```markdown
## Levantar el par completo

`web` no tiene datos propios: los consume de `api`.

1. En `api/`: `docker compose up -d && uv run alembic upgrade head`
2. Cargar la maestra: `uv run python -m app.ingesta.comando`
3. Arrancar la API: `uv run uvicorn app.main:app --port 8000`
4. En `web/`: `npm run dev`

Sin `api` arriba, las pantallas responden 502 con `api_no_disponible`, que es
lo correcto: un contrato roto no se disimula con una pantalla vacía.
```

- [ ] **Step 3: Verificar contra la API real**

Levantar `api` con la maestra cargada y `web` en desarrollo, y comprobar en el navegador:

- `/` muestra 500 en espera, 0 fuera de plazo, 17 sin movimiento y el flujo mensual como pendiente de diseño.
- `/listas` muestra las especialidades con su conteo, y ninguna cifra contradice al tablero.
- `/cola` dice que no hay propuestas pendientes y enlaza a `/listas`.
- `/pacientes` lista los 500 episodios; entrar a uno muestra su tramo etario y los hitos de agendamiento, atención y egreso como vacíos de trazabilidad.
- Bajar `api` y recargar: la pantalla falla con 502, no con una lista vacía.

- [ ] **Step 4: Commit**

```bash
git add .env.example README.md
git commit -m "docs: documentar como se levanta web contra la API"
```

---

## Riesgos anotados

- **`grafico-flujo.tsx` y `consultas.ts` tienen cambios sin commitear** de otro trabajo, y la Tarea 5 borra el primero mientras la 11 borra el segundo. Confirmar con quien los escribió antes de ejecutar esas tareas.
- **El layout pasa a ser asíncrono** y consulta la API en cada render. Si eso pesa, la salida es cachear el resumen con `unstable_cache`, pero no se hace por adelantado: primero hay que ver si duele.
- **`/cola` responde vacío** hasta que un agente corra. La Tarea 6 lo dice en pantalla; si el equipo prefiere que la cola muestre el catálogo, es una decisión de producto que contradice al contrato y hay que discutirla antes.
- **Las tareas 7, 8 y 9 adaptan componentes existentes** describiendo el cambio en vez de transcribirlos enteros: son archivos que hay que leer antes de tocar. Si un componente resulta más enredado de lo que el plan supone, conviene detenerse y anotarlo en vez de forzar la adaptación.
- **Los tests de componentes usan fixtures**, no la API. El primer punto donde `web` y `api` se prueban juntos de verdad es el plan de e2e, que va aparte.
