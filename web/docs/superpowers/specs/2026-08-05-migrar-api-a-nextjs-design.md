# Migrar el backend FastAPI a Next.js

Fecha: 2026-08-05
Estado: aprobado, sin plan de implementación escrito
Supersede: el plan `2026-08-05-web-consume-api.md` (tareas 6 y 8 a 12) y la
implementación FastAPI de `api/docs/superpowers/specs/2026-08-05-agentes-backend-design.md`

Diseño para portar `api/` —el backend Python de agentes— dentro de `web/`, de
modo que la plataforma quede en un solo proceso, un solo lenguaje y un solo
repositorio. Al terminar, `api/` se elimina.

## Motivación y alcance

Hoy la plataforma son dos procesos: un backend FastAPI que habla con Postgres y
corre los agentes con el Claude Agent SDK, y un frontend Next.js que lo consume
a través de una capa cliente que valida con zod. El costo de esa separación
—dos runtimes, dos suites de pruebas, un contrato HTTP que mantener sincronizado
y un salto de red entre dos procesos que corren en la misma máquina— ya no se
paga con ningún beneficio: no hay otro consumidor de la API.

**Entra en el alcance**: la capa HTTP de lectura y de decisiones, la
persistencia, la ingesta de la tabla maestra, los agentes Recolector y
Contralor, el seguimiento de corridas en vivo, y **conectar a la API las
pantallas que todavía leen el seed en memoria**.

Ese último punto viene de un hallazgo al revisar el diseño: la migración
anterior (`web-consume-api`) quedó a medio camino. Solo cuatro pantallas
consumen `lib/api/cliente`; otras siete siguen sobre `lib/data/seed.ts`, y el
Priorizador sumó dos de ellas después de escrito este diseño:

| Consumen la API hoy | Siguen sobre el seed |
|---|---|
| `/` (dashboard), `/listas`, `/pacientes`, `/reportes` | `/cola`, `/aprobaciones`, `/pacientes/[id]`, `/agentes/recolector`, `/agentes/contralor`, `/agentes/priorizador`, `/agentes/priorizador/[id]` |

Al terminar, `lib/store/` y `lib/data/seed.ts` se eliminan — con una salvedad
que introdujo el Priorizador: ver «Lo que cambió al integrar el Priorizador».

**Queda fuera**: `FuenteArchivos` (el adaptador openpyxl/pypdf de
`app/fuentes/archivos.py`). Solo lo usan sus propias pruebas; el Recolector lee
los PDF con la herramienta `Read` del SDK, que los soporta de forma nativa. Su
`Protocol` sí se porta, porque es el contrato para los conectores de HIS y
SIGTE/RNLE que vienen después.

## Decisiones tomadas

| Decisión | Elección | Razón |
|---|---|---|
| Alcance | Migración total; Python desaparece | Un solo runtime |
| Persistencia | Drizzle ORM + drizzle-kit | El SQL queda a la vista, que es el estilo del backend actual; tipos inferidos del esquema; sin paso de codegen |
| Corridas en segundo plano | `after()` de `next/server`, solo donde el runtime lo sostiene (ver Despliegue) | Equivalente directo de `BackgroundTasks`, pero serverless no garantiza que sobreviva a la respuesta |
| Seguimiento en vivo | SSE por polling de `evento_corrida` | Elimina el bus en memoria; replay e histórico pasan a ser el mismo código |
| Despliegue | Vercel, con las corridas de agente tras una bandera (`CORRIDAS_AGENTES`) | Decisión del humano, tomada el 2026-08-06 sobre la propuesta original de este diseño (Node self-hosted). Vercel es serverless y no cumple ninguna de las cuatro condiciones que el SDK impone —un solo proceso, disco persistente, poder lanzar un subproceso, `after()` que sobreviva a la respuesta—, así que las corridas quedan apagadas ahí por defecto. Siguen encendidas en un despliegue Node self-hosted (`next start` en un solo proceso), que es donde esas cuatro condiciones se cumplen; ver «Riesgos conocidos» y `src/lib/agentes/entorno.ts` |
| Contrato HTTP | Idéntico al de FastAPI **donde FastAPI tiene contraparte** | Para las rutas que `web` ya consume, `contrato.test.ts` y `docs/openapi.json` son la red de seguridad del port. Para las corridas y para el Priorizador no hay tal red: ver Verificación |
| Dominio del Priorizador | No entra en el esquema todavía; se migra en una fase propia | Mezclar un port verificable —hay referencia contra la que comparar— con un diseño de tablas nuevo —donde no la hay— en la misma fase mata la red de seguridad de ambos |
| `DATOS_MOCK` | Sobrevive a la migración y cambia de significado | Hoy sirve lecturas del seed cuando no hay API alcanzable; después de la fase 3 servirá cuando no haya **base** alcanzable. Es la única forma de desplegar sin Postgres |
| Pruebas | Portar la cobertura suite por suite a vitest | Es lo que permite afirmar que el backend nuevo hace lo mismo que el viejo |
| Pantallas sobre el seed | Se conectan en esta misma migración | La plataforma queda entera sobre datos reales; `lib/store/` desaparece |
| Verificación de corridas | Prueba de extremo a extremo con Playwright | `web` nunca consumió esos endpoints, así que no hay contrato que se ponga rojo |
| Base de datos | Se recrea desde cero | Los datos son reproducibles corriendo la ingesta sobre `TABLA_MAESTRA_TIPO.sql` |

## Arquitectura

```
web/
├── docker-compose.yml            ← movido de api/ (Postgres en el puerto 5433)
├── drizzle/                      ← migraciones generadas por drizzle-kit
├── drizzle.config.ts
├── datos_muestra/                ← movido de api/: es el cwd de los agentes
├── TABLA_MAESTRA_TIPO.sql        ← movido de la raíz del workspace
├── scripts/cargar-maestra.ts     ← reemplaza el comando argparse
└── src/
    ├── app/api/…                 route handlers (mismas rutas que hoy)
    └── lib/
        ├── api/
        │   ├── contrato.ts       esquemas zod (sin cambios)
        │   ├── cliente.ts        deja de hacer fetch; llama a db/repos
        │   └── proxy.ts          traduce errores de dominio a HTTP
        ├── db/
        │   ├── esquema.ts        tablas Drizzle
        │   ├── cliente.ts        pool de pg + instancia de drizzle
        │   └── repos/            lectura, decisiones, corridas, ingesta
        ├── dominio/              riesgo, rut, cobertura, episodio, cola (ya
        │                         existen) + slug y trazabilidad
        ├── agentes/
        │   ├── contexto.ts       AsyncLocalStorage de la corrida en curso
        │   ├── permisos.ts       guardia canUseTool
        │   ├── recolector.ts     5 herramientas + prompt
        │   └── contralor.ts      3 herramientas + prompt
        ├── corridas/
        │   ├── ejecutar.ts       corre el agente y persiste sus eventos
        │   ├── traduccion.ts     mensajes del SDK → eventos del contrato
        │   └── sse.ts            stream por polling de evento_corrida
        └── ingesta/
            ├── cargar.ts         staging desde el .sql
            ├── normalizar.ts     fila de staging → entidades del dominio
            └── ejecutar.ts       upsert idempotente
```

### La pieza que sostiene el diseño

`lib/api/cliente.ts` **conserva sus firmas exactas y deja de hacer `fetch`**.
Pasa a llamar a `lib/db/repos/`.

Esto importa porque las tres pantallas ya migradas son Server Components que
importan `cliente.ts` directamente (`obtenerMetricas`, `obtenerListas`,
`obtenerPacientes`), y los ocho route handlers de `app/api/` existen para el
navegador y llaman a esas mismas funciones. Al cambiar solo el cuerpo de
`cliente.ts`:

- Esas tres pantallas no cambian un import.
- Ningún route handler cambia su forma.
- Desaparece un salto HTTP entre dos procesos de la misma máquina.

Las siete pantallas que siguen sobre el seed son otra historia: ver la sección
siguiente.

### Conectar las pantallas del seed

No es un cambio de import. Las consultas de `lib/store/consultas.ts` tienen
formas distintas a las del contrato, y dos no tienen equivalente en la API:

| Consulta del store | Situación en la API |
|---|---|
| `obtenerCola(filtros)` → `ItemColaPendiente[]` | `obtenerCola(riesgo)` → `ItemCola[]`: **distinta cardinalidad** (ver abajo) |
| `obtenerDetallePaciente(id)` → `DetallePaciente` | `obtenerFicha(id)` → `Ficha` |
| `obtenerFuentes()` → `{ fuentes: FuenteConIncidencias[] }` | `/fuentes` e `/incidencias` se publican por separado |
| `obtenerAprobaciones()` | `obtenerPropuestas(estado)` |
| `obtenerResumenNavegacion()` (badges del sidebar) | **no existe** |
| `contarPendientes()` | **no existe** |

**La cola es el caso más caro.** El store modela una propuesta por ítem
(`propuesta: Propuesta | null`, y `ItemColaPendiente` la estrecha a no-nula);
el contrato modela un arreglo (`propuestas: Propuesta[]`). El cambio de
cardinalidad se propaga a `TarjetaPropuesta` y a la página de `/cola`, que hoy
asumen una sola propuesta. No es un ajuste de import: es rediseñar cómo esas
piezas presentan varias propuestas sobre un mismo episodio.

Las dos consultas que faltan se **componen en el Server Component** a partir de los
endpoints que ya existen, en vez de agregar rutas nuevas. Esto sostiene la
decisión de mantener el contrato idéntico durante la migración: agregar
endpoints ahora rompería la premisa del diff contra FastAPI. Si la composición
resulta demasiado charlatana en la práctica, extender `/metricas` con los
contadores del sidebar queda anotado como seguimiento posterior, no como parte
de esta migración.

El mismo criterio aplica a `FuenteConIncidencias`: el Server Component de
`/agentes/recolector` pide fuentes e incidencias y las une, que es exactamente
lo que hace hoy el store contra el seed.

`lib/store/` y `lib/data/seed.ts` se eliminan al cerrar la fase que consume su
última referencia. Sus pruebas (`consultas.test.ts`, `mutaciones.test.ts`,
`seed.test.ts`) se eliminan con ellos; la cobertura equivalente vive en las
pruebas de los repositorios.

### Errores

`proxy.ts` se simplifica. Sin una API remota, `api_no_disponible` y
`contrato_roto` dejan de tener sentido: nada puede estar caído y nada puede
romper un contrato entre procesos que ya no existen. Queda traduciendo errores
de dominio (404, 409, 400) y un 500 genérico. `ErrorApi` deja de ser un error de
transporte y pasa a ser un error de dominio con código.

### Validación

Los esquemas zod de `contrato.ts` siguen siendo la definición de los DTO que
consumen las pantallas y contra los que corre `contrato.test.ts`. Los
repositorios construyen esos DTO de forma explícita.

La validación zod se aplica en la **entrada** de los route handlers (query
params y cuerpos), donde el dato viene del navegador y no es confiable. No se
aplica a la salida de los repositorios: ese borde ya está tipado por el esquema
de Drizzle, y validar en runtime lo que el compilador garantiza es ceremonia.

## Correspondencias Python → TypeScript

| `api/` (Python) | `web/` (TypeScript) | Nota |
|---|---|---|
| `contextvars.ContextVar` | `AsyncLocalStorage` de `node:async_hooks` | Misma semántica: contexto por tarea asíncrona |
| `async_sessionmaker`, sesión por request | Pool de `pg` + `drizzle()` | Sin unit-of-work implícito |
| `sesion.flush()` + id disponible | `crypto.randomUUID()` en la aplicación | Los ids ya se generan en la aplicación hoy (`uuid.uuid4()` como `default` de la columna), justamente para que las herramientas devuelvan el id sin round-trip |
| `commit` por evento en `ejecutar_corrida` | Cada `insert` es autocommit | Ver más abajo |
| `BackgroundTasks.add_task` | `after()` de `next/server` | |
| `EventSourceResponse` de sse-starlette | `ReadableStream` + `text/event-stream` | |
| `BusEventos` | **Se elimina** | |
| `@tool` + `create_sdk_mcp_server` | `tool()` + `createSdkMcpServer()` con zod | |
| `can_use_tool` + `PermissionResultDeny` | `canUseTool` | Confirmar la forma exacta de `PermissionResult` contra los `.d.ts` del paquete |
| `HTTPException(status_code, detail)` | Error de dominio + `proxy.responder` | |
| El handler de `RequestValidationError` | `safeParse` en el route handler | Ya es el patrón de `app/api/cola/route.ts` |
| `argparse` + `asyncio.run` | script `tsx` | |
| pytest + `conftest.py` + fábricas | vitest + helpers contra `talacea_test` | |

### Sobre el commit por evento

`ejecutar_corrida` hace `commit` después de cada evento, con dos razones
documentadas: que el stream SSE —que vive en otra conexión— pueda leer el
histórico bajo READ COMMITTED, y que lo que las herramientas del agente ya
escribieron quede durable antes del siguiente mensaje.

En Drizzle sin transacción explícita cada sentencia hace autocommit, así que
**ambas propiedades se obtienen sin código y la segunda razón se vuelve la
norma en vez de una decisión deliberada**. La intención se conserva: ante un
fallo a mitad de corrida se prefiere quedarse con lo ya recolectado, más una
incidencia y la corrida marcada como `fallida`, antes que perderlo todo.

Las transacciones explícitas quedan solo donde hoy también las hay: el comando
`cargar-maestra`, que carga staging y normaliza en una sola unidad.

## Corridas de agente

### Lanzar

```ts
// POST /api/agentes/[agente]/corridas
const corrida = await crearCorrida(agente);
after(() => ejecutarCorrida(corrida.id, agente));
return Response.json(corrida, { status: 201 });
```

`ejecutarCorrida` abre el `AsyncLocalStorage` con `{ db, corridaId }`, itera
`query()` del SDK, traduce cada mensaje a un evento estable del contrato
(`texto`, `herramienta` y `fin`; `resultado` está declarado en el tipo pero hoy
no se emite) e inserta en `evento_corrida` con su `orden`. No propaga
excepciones: registra el error en la fila de la corrida y emite un evento `fin`
con `{ estado: "fallida", error }`.

`POST /corridas/{id}/continuar` conserva su semántica: solo reanuda corridas ya
terminadas que dejaron un `session_id`, porque ese identificador solo existe al
final de la corrida original.

### Seguir en vivo

```ts
// GET /api/corridas/[id]/eventos
let orden = -1;
while (!fin) {
  for (const ev of await eventosDesde(corridaId, orden)) {
    orden = ev.orden;
    enviar(ev);
    if (ev.tipo === "fin") fin = true;
  }
  if (!fin && await corridaTerminada(corridaId)) { enviarFinSintetico(); break; }
  await esperar(400);
}
```

Replay histórico y seguimiento en vivo son el mismo bucle. Con esto desaparecen:

- `BusEventos` y sus colas por suscriptor.
- El manejo de colas huérfanas y la limpieza del diccionario.
- El comentario de doce líneas sobre la carrera entre suscribirse y leer el
  histórico. Sin memoria compartida esa carrera no existe.

El costo es hasta ~400 ms de latencia por evento, aceptable para una consola
que muestra el avance de un agente.

## Ingesta

`cargar-maestra` pasa a ser `scripts/cargar-maestra.ts`, ejecutado con `tsx`:

```bash
npm run cargar-maestra              # usa TABLA_MAESTRA_TIPO.sql por defecto
npm run cargar-maestra -- otro.sql
```

Carga el archivo a `tabla_maestra_tipo` (la zona de aterrizaje, que refleja el
archivo sin corregir nada), normaliza a pacientes, episodios e hitos con
funciones puras sobre objetos planos, y hace upsert por `clave_maestra` y por la
llave única `(episodio_id, tipo, fuente_id)` de los hitos. Todo en una
transacción. Imprime el mismo resumen que hoy.

## Verificación

Cuatro redes. Cuál aplica depende de si `web` ya consumía la ruta o no.

> **Límite conocido del comparador de esquemas, decidido al ejecutar la fase 1.**
> `scripts/comparar-esquema.sh` ordena las líneas del volcado, y las líneas de
> columna de `pg_dump` no llevan el nombre de su tabla. Verifica el conjunto
> global de definiciones de columna, no a qué tabla pertenece cada una: mover
> una columna de una tabla a otra produce diff vacío. Eso sí lo cubren las
> pruebas por tabla de `esquema.test.ts`, que consultan `information_schema`
> nombrando la tabla. Además, el script sale con código 1 de forma permanente,
> porque conserva visible la diferencia de nombres de las nueve claves foráneas
> en vez de normalizarla: es un comparador de inspección, no una compuerta
> automática. Para cerrar el hueco, la vía es comparar consultas a
> `information_schema` en vez de texto de `pg_dump`.

1. **Diff contra el backend viejo.** El esquema de Drizzle produce las mismas
   tablas que las migraciones de Alembic, así que ambos backends pueden apuntar
   a la misma base. Se comparan respuestas endpoint por endpoint —`/salud`,
   `/metricas`, `/cola` (con y sin filtro de riesgo), `/listas` (con y sin
   especialidad), `/pacientes`, `/pacientes/{id}`, `/fuentes`, `/incidencias`
   (con y sin filtros), `/propuestas` (con y sin estado)— sobre los mismos 500
   registros. **Esta es la razón principal para conservar `api/` hasta el final
   de la migración.**
2. **`contrato.test.ts` y `docs/openapi.json`**, que siguen valiendo sin
   tocarse.
3. **Las 20 suites de pytest portadas a vitest**, caso por caso, contra
   `talacea_test`.
4. **Playwright, para las corridas de agente.** Ver abajo.

### El caso aparte: las corridas

`web` nunca consumió los cinco endpoints de corridas
(`POST /agentes/{agente}/corridas`, `POST /corridas/{id}/continuar`,
`GET /corridas`, `GET /corridas/{id}`, `GET /corridas/{id}/eventos`). No hay una
sola referencia a `corrida`, `eventos` o `EventSource` en `src/`.

Consecuencias, que conviene no subestimar:

- **Las redes 1 y 2 no cubren esta parte.** No hay proxy que portar ni
  `contrato.test.ts` que se ponga rojo: hay que construir el endpoint *y* su
  consumidor desde cero.
- **La verificación es una prueba de extremo a extremo con Playwright**: lanzar
  una corrida desde `/agentes/recolector`, ver llegar los eventos por el stream
  y confirmar que la corrida termina y persiste sus eventos.
- **Esa prueba llama al modelo real**: es lenta, cuesta y no es determinista.
  Queda **fuera de la suite por defecto** y se corre a demanda, con el mismo
  criterio que hoy usa `api/` para excluir sus pruebas marcadas `llm`.
- **Necesita su propia configuración de Playwright.** La actual levanta el
  servidor con `npm run dev`, y el hot reload puede cortar un `after()` en
  vuelo. La suite de corridas corre contra un build (`npm run build && npm run
  start`).

## Lo que cambió al integrar el Priorizador

Mientras corrían las fases 1 y 2, `consume-api` construyó en paralelo el
**Priorizador de interconsultas**: modelo de interconsulta con nivel de
prioridad, revisión con decisión médica, bitácora de auditoría, métricas del
modelo con factores SHAP, dos pantallas, tres route handlers y tres módulos de
dominio. Todo sobre el seed en memoria. El backend Python **no** se movió: sus
seis migraciones siguen intactas, así que `docs/esquema-referencia.sql` sigue
siendo válido y las fases 1 y 2 no se invalidaron.

Eso cambia tres cosas de este diseño, y las tres están decididas:

**El contrato ya no es idéntico al de FastAPI, porque la aplicación creció más
que el backend.** `/api/interconsultas` no tiene contraparte. La decisión se
parte en dos: las rutas que FastAPI sirve se portan idénticas y se verifican con
el diff, que es donde esa red vale; las del Priorizador no tienen nada que
diffear y su red son las pruebas que ya vinieron con ellas
(`src/app/api/interconsultas/interconsultas.test.ts`). No se inventa una
contraparte en Python solo para poder compararla: sería escribir código muerto
en un backend que se va a borrar.

**El dominio nuevo no entra en el esquema todavía.** Ni las nueve tablas ni
Alembic modelan interconsulta, prioridad ni bitácora. Se migra en la fase 4b,
después de que lectura y decisiones estén sobre Postgres. La razón es de
verificación: portar algo que existe en Python y diseñar tablas nuevas son
trabajos con redes de seguridad opuestas, y mezclarlos en una fase deja a los
dos sin red.

**`DATOS_MOCK` sobrevive y cambia de significado.** Hoy sirve lecturas del seed
cuando no hay API alcanzable; después de la fase 3 servirá cuando no haya base
alcanzable. Su razonamiento original se conserva entero: es una bandera
explícita y no un fallback automático, porque convertir una caída real en datos
inventados es peor que una pantalla de error en un sistema de listas de espera
clínicas; y cubre solo lecturas, porque escribir contra un store que se pierde
daría por resuelto un caso que no lo está. La fase 3 cambia la rama real de
`cliente.ts` —de `fetch` a consulta— y deja la rama mock intacta.

Consecuencia sobre el borrado del seed: `lib/store/` y `lib/data/seed.ts` no
pueden eliminarse en la fase 6 mientras `lib/api/mock.ts` los use. O el seed
sobrevive como respaldo de `DATOS_MOCK`, o esa bandera muere con él. Queda por
decidir, y la fase 3 es el momento, no antes.

### Una divergencia más fina: `metricas.flujoMensual`

`/api/interconsultas` es una ruta entera sin contraparte, y por eso es fácil de
ver. Hay otra que no lo es: `esquemaMetricas` declara `flujoMensual` como campo
**opcional**, y FastAPI no lo sirve —cero menciones en su `openapi.json`—. Es
una divergencia **dentro de un endpoint que sí existe en los dos lados**.

Hoy eso no rompe nada: contra la API real el campo llega ausente y el dashboard
muestra su mensaje de respaldo; con `DATOS_MOCK=1` el mock lo provee y el
gráfico se dibuja. Pero tiene dos consecuencias para la fase 3:

- El diff de `/metricas` contra FastAPI va a mostrar esa diferencia. Hay que
  registrarla como aceptada de antemano, o va a parecer una regresión del port.
- Cuando `obtenerMetricas` consulte Postgres, hay que **decidir si calcula el
  flujo mensual**. Si lo calcula, necesita ingresos y egresos a lo largo del
  tiempo, y `seguimiento-2026-08-05.md` ya advierte que los hitos no siempre
  reflejan el movimiento. Si no lo calcula, el dashboard conserva su respaldo y
  el gráfico solo aparece en modo mock.

El resto de `/reportes` está limpio: consume `obtenerPacientes` y funciones
puras de `dominio/cumplimiento`, sin tocar el seed. No arrastra rewiring.

## Fases

Cada fase deja la aplicación funcionando y es verificable por su cuenta, y
arrastra el rewiring de las pantallas que dependen de esa parte del contrato,
para que ninguna quede a medio conectar entre fases.

El orden importa: una pantalla se conecta en la fase que trae **todos** los
datos que consume, no en la primera que trae alguno. `/cola` y
`/agentes/contralor` listan propuestas, así que van en la fase 4 aunque
también lean episodios.

| # | Fase | Pantallas que arrastra | Se verifica con |
|---|---|---|---|
| 1 | Drizzle: esquema, migraciones, docker-compose, base de prueba, prueba de concepto de `after()` + SDK | — | Diff del DDL generado contra el de Alembic |
| 2 | Ingesta: cargador, normalizador, `cargar-maestra` | — | Las 500 filas y el resumen coinciden con el comando Python |
| 3 | Lectura: repos, `cliente.ts` sin HTTP, route handlers, `/salud` | `/pacientes/[id]` | Diff contra FastAPI + `contrato.test.ts` |
| 4 | Decisiones: propuestas, incidencias, fuentes | `/cola` (incluye el rediseño por cardinalidad), `/aprobaciones`, `/agentes/recolector`, `/agentes/contralor`, badges del sidebar | Diff + pruebas de mutación |
| 4b | Priorizador: diseñar y crear las tablas de interconsulta, prioridad y bitácora; portar sus tres route handlers | `/agentes/priorizador`, `/agentes/priorizador/[id]` | Sus propias pruebas: no hay contraparte que diffear |
| 5 | Agentes, corridas y SSE, más la consola y el lanzador de corridas | Se agrega el lanzador a las dos pantallas de agentes | Playwright a demanda, contra un build |
| 6 | Eliminar `api/`, `lib/store/`, `lib/data/seed.ts` y `docs/openapi.json`; simplificar `proxy.ts`; actualizar READMEs | — | Suite completa en verde |

Tras la fase 4, FastAPI solo hace falta para las corridas de agente. La fase 4
es la que más pantallas mueve; la fase 5 es la de mayor riesgo, porque es la
única donde hay que construir backend, un endpoint SSE y una interfaz que hoy
no existe.

**La fase 4b es de naturaleza distinta a todas las demás.** Las otras portan
algo que ya existe en Python y se verifican comparando contra él. Esta diseña
tablas nuevas para un dominio que solo vive en el seed, así que no hay nada
contra qué comparar. Va después de la 4 a propósito: cuando arranque, la
lectura y las decisiones ya estarán sobre Postgres, así que el diseño de las
tablas nuevas se hará con el modelo real a la vista y no en paralelo a él.

### Qué pasa con `docs/openapi.json`

Hoy lo genera `api/scripts/exportar_openapi.py`, que desaparece con `api/`.

Se conserva **congelado** hasta la fase 5, porque es la referencia contra la que
se hace el diff. En la fase 6 se elimina junto con `api/`, y `contrato.ts`
—los esquemas zod— pasa a ser la única fuente de verdad del contrato. No hay
consumidor externo que necesite un documento OpenAPI; si aparece uno, generarlo
desde zod es trabajo posterior, no de esta migración.

## Riesgos conocidos

- **Serverless no sostiene las corridas, y el despliegue elegido es
  serverless.** El SDK impone cuatro condiciones sobre el proceso que lo
  hospeda —un solo proceso, disco persistente, poder lanzar un subproceso y
  que `after()` sobreviva a la respuesta— y Vercel no cumple ninguna: cada
  invocación es un proceso efímero, sin disco persistente entre invocaciones,
  sin garantía de subprocesos y con `after()` acotado a la invocación. El
  2026-08-06 el humano decidió desplegar a Vercel de todos modos, para todo lo
  que no son corridas de agente. La conciliación es una bandera explícita,
  `CORRIDAS_AGENTES` (`src/lib/agentes/entorno.ts`), apagada por omisión: en
  Vercel queda sin definir y las corridas no se ofrecen; en un despliegue Node
  self-hosted, que sí cumple las cuatro condiciones, se enciende a mano. No es
  detección automática del entorno —no se mira `VERCEL` ni variables
  similares— porque adivinar mal aquí significa corridas que fallan de forma
  intermitente en vez de no ofrecerse.
- **Un solo proceso, dentro del runtime self-hosted.** El SDK guarda los
  transcripts de sesión en disco, en un directorio derivado del `cwd`. Con
  varios procesos, reanudar una corrida por `session_id` falla de forma
  intermitente. `next start` debe correr sin cluster. Es la misma restricción
  que el backend tiene hoy (un solo worker de uvicorn), no una nueva.
- **`next dev` y las corridas largas.** El hot reload puede cortar un `after()`
  en vuelo. El stream SSE sobrevive porque lee de la tabla, pero la corrida no.
  Las corridas de verificación van sobre `next start`, lo que obliga a una
  configuración de Playwright aparte: la actual (`playwright.config.ts`)
  levanta el servidor con `npm run dev`.
- **La fase 5 concentra el riesgo, y sigue sin descargarse.** Es la única que
  construye backend, stream e interfaz a la vez, sobre la parte que ninguna red
  de contrato cubre. La fase 1 incluía una prueba de concepto mínima —un
  `after()` que escribiera en una tabla y un `query()` del SDK que devolviera un
  mensaje— para confirmar temprano que ambos conviven dentro de Next. **Se
  omitió por decisión al ejecutar la fase 1**, así que ese supuesto sigue sin
  verificar. Conviene hacerla antes de planificar la fase 5, no dentro de ella:
  si `after()` no sobrevive a la respuesta en esta versión de Next, o si el
  proceso no puede ejecutar el binario de Claude Code, el diseño de las corridas
  cambia por completo.
- **El pool de conexiones se crea a nivel de módulo** en `src/lib/db/cliente.ts`,
  sin caché en `globalThis`. Hoy no lo consume nada. Cuando la fase 3 introduzca
  los route handlers, cada recarga de módulo en desarrollo crearía un pool nuevo
  sin cerrar el anterior, hasta agotar las conexiones de Postgres. Decidido en la
  fase 1: lo resuelve la fase 3, con el problema a la vista.
- **El SDK lanza un subproceso.** El proceso de Next debe poder ejecutar el
  binario de Claude Code. Es relevante al empaquetar en Docker.
- **`ANTHROPIC_API_KEY`** pasa al `.env` de `web/`, junto con `DATABASE_URL`,
  `TEST_DATABASE_URL`, `CARPETA_FUENTES`, `CWD_AGENTES` y `CORRIDAS_AGENTES`.
- **Esta versión de Next tiene cambios de API respecto de lo conocido**, según
  advierte `AGENTS.md`. Antes de escribir `after()`, route handlers o streaming
  hay que leer las guías correspondientes en `node_modules/next/dist/docs/`.
  Queda como paso explícito de la fase 3.
- **Las formas exactas del SDK de agentes en TypeScript** (`PermissionResult`,
  los tipos de mensaje, el campo de `session_id` y de costo en el mensaje de
  resultado) deben confirmarse contra los `.d.ts` del paquete instalado. La
  documentación pública consultada las devolvió parcialmente truncadas.

## Referencias

- Backend actual: `api/app/`, 3.146 líneas
- Contrato: `api/docs/openapi.json`, `api/docs/contrato-web-api.md`
- Diseños previos: `docs/superpowers/specs/2026-08-05-plataforma-listas-espera-design.md`,
  `2026-08-05-modelos-tabla-maestra-design.md`
- Pendientes anotados: `docs/superpowers/seguimiento-2026-08-05.md`
