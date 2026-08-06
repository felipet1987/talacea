# Backend de agentes (Recolector y Contralor) — diseño

Fecha: 2026-08-05
Estado: implementado; la implementación se porta a TypeScript
Origen: `web/docs/superpowers/specs/2026-08-05-plataforma-listas-espera-design.md`
Sucesor: `web/docs/superpowers/specs/2026-08-05-migrar-api-a-nextjs-design.md`

> El backend descrito aquí existe y funciona. Lo que cambia es el lenguaje: el
> diseño sucesor lo porta dentro de `web` y elimina `api/`. **Las decisiones de
> este documento siguen siendo normativas** —aprobación humana obligatoria,
> dominio puro con fecha inyectada, herramientas in-process como única vía de
> mutación, y los vocabularios exactos de riesgo, estados e hitos—; se portan sin
> discusión. Las dos piezas que sí cambian de forma, con su razón, están en
> `api/docs/superpowers/plans/2026-08-05-agentes-backend.md`.

## Contexto

El prototipo de `web/` define dos agentes que hoy solo existen como datos mock:

- **Recolector** — ingesta desde HIS, SIGTE/RNLE, planillas Excel de SOME y PDFs
  escaneados. Levanta incidencias cuando un registro no se puede resolver solo.
- **Contralor** — prioriza casos, detecta vacíos de trazabilidad y **propone**
  acciones que un gestor aprueba, edita o rechaza.

Este backend los implementa de verdad con el **Claude Agent SDK** (`claude-agent-sdk`,
Python) y expone por HTTP el mismo contrato de lectura que hoy sirven los route
handlers en memoria de Next.

**Ningún agente actúa sin aprobación humana.** Esa garantía no vive en el prompt:
vive en el conjunto de herramientas que cada agente tiene disponible.

## Decisiones

| Decisión | Elección |
|---|---|
| Framework | FastAPI, un solo worker de Uvicorn |
| Agentes | `claude-agent-sdk` (`query` / `ClaudeSDKClient`, `ClaudeAgentOptions`) |
| Persistencia | Postgres + SQLAlchemy (async) + Alembic |
| Fuentes | Capa con protocolo único; solo el adaptador de archivos en este incremento |
| Disparo de corridas | Endpoint explícito, a demanda. Sin scheduler |
| Streaming | SSE con eventos propios de la API, no tipos internos del SDK |
| Contrato con `web/` | `docs/openapi.json` versionado. No se modifica `web/` |
| Pruebas | pytest + httpx; una prueba con modelo real, marcada y excluida por defecto |

## Arquitectura

La regla que ordena las capas: **el agente decide, el código determinista ejecuta
y persiste.**

```
FastAPI (routers)  ──►  servicio de corridas  ──►  claude-agent-sdk
      │                        │                        │
      │                        │                   herramientas
      ▼                        ▼                        ▼
  OpenAPI          Postgres (SQLAlchemy async)   dominio puro + repos
```

- `app/dominio/` — funciones puras, sin I/O, con `hoy` inyectado como parámetro.
  Mismo contrato lógico que `web/src/lib/dominio/`, para que ambos lados no diverjan.
- `app/fuentes/` — protocolo `Fuente` con `leer() -> Iterable[RegistroCrudo]` y
  reporte de salud. Un solo adaptador ahora: `FuenteArchivos`.
- `app/agentes/` — un módulo por agente: su `ClaudeAgentOptions` y su servidor MCP
  in-process con las herramientas propias.
- `app/api/` — routers finos. Validan, delegan al servicio, devuelven Pydantic.
  Sin lógica de dominio.
- `app/db/` — modelos SQLAlchemy, repositorios y migraciones Alembic.

## Dominio

En `app/dominio/`, funciones puras. La fecha actual se **inyecta**; ninguna función
llama a `date.today()` internamente, para que las pruebas sean deterministas.

- `dias_espera(episodio, hoy)` — días desde el ingreso a la lista.
- `estado_ges(episodio, hoy)` — `{aplica, dia_actual, plazo, vencido}`.
- `clasificar_riesgo(episodio, hoy)` — **rojo** si es GES vencido o a menos de cinco
  días de vencer, o ya está fuera de plazo; **ámbar** si lleva más de treinta días
  sin movimiento; **verde** en el resto.
- `cobertura_fuentes(hitos)` — matriz hito × fuente y detección de inconsistencia.
- `validar_rut(rut)` — dígito verificador.

## Fuentes

```python
class Fuente(Protocol):
    nombre: str
    def leer(self) -> Iterable[RegistroCrudo]: ...
    def salud(self) -> SaludFuente: ...
```

`FuenteArchivos` recorre una carpeta configurada con Excel de SOME, CSV y PDFs
escaneados ficticios pero realistas. Los conectores de HIS y SIGTE/RNLE entran
después implementando el mismo protocolo, sin tocar los agentes.

## Agentes

### Recolector

Lee la carpeta de fuentes y normaliza a pacientes, episodios e hitos.

- Herramientas built-in: `Read`, `Glob`, `Grep`, `Bash` (para `pdftotext`, `unzip`),
  confinadas a la carpeta de fuentes por `cwd` y por `can_use_tool`, que rechaza
  toda ruta fuera de ella y toda escritura en disco.
- Herramientas propias (`@tool` + `create_sdk_mcp_server`): `registrar_paciente`,
  `registrar_episodio`, `registrar_hito`, `levantar_incidencia`,
  `reportar_salud_fuente`.
- Regla del system prompt: cuando un registro no se resuelve solo (RUT que no calza,
  posible duplicado, fecha ilegible), **no se adivina** — se llama
  `levantar_incidencia` con el motivo y se continúa.
- El dígito verificador del RUT y el cálculo de plazos GES los valida el código
  dentro de la herramienta, no el modelo. Un RUT inválido devuelve error a la
  herramienta y el agente levanta incidencia.

### Contralor

Prioriza y propone. **No tiene ninguna herramienta que mute el estado clínico.**

- Sin acceso a filesystem.
- Herramientas propias: `listar_episodios` (con filtros), `ver_trazabilidad`,
  `proponer_accion`.
- `proponer_accion` guarda `{episodio, motivo, accion_propuesta, estado: pendiente}`
  y nada más. No existe herramienta para agendar, escalar ni fusionar duplicados.
- El semáforo lo calcula `clasificar_riesgo` y viaja como dato hacia el agente. El
  agente aporta el motivo y la acción sugerida, no la clasificación.

## Corridas, sesiones y streaming

Cada corrida es una fila en `corridas` (`id`, `agente`, `estado`, `session_id`,
`iniciada_en`, `terminada_en`, `costo_usd`, `error`) y una sesión del SDK.

- `POST /agentes/{agente}/corridas` crea la fila, lanza la corrida en background y
  devuelve `201` con el id. No bloquea.
- `GET /corridas/{id}/eventos` es **SSE** (`text/event-stream`). Traduce los mensajes
  del SDK a eventos estables de la API — `texto`, `herramienta`, `resultado`, `fin` —
  en vez de obligar al cliente a filtrar tipos internos del SDK. El `session_id`
  llega en el `ResultMessage` y se guarda al terminar la corrida.
- `POST /corridas/{id}/continuar` reanuda con `ClaudeAgentOptions(resume=session_id)`.
  Solo es válido sobre una corrida ya terminada, porque el `session_id` se conoce
  recién al final; sobre una corrida en curso responde `409`.

**Restricción aceptada explícitamente:** el SDK persiste los transcripts en
`~/.claude/projects/<cwd-codificado>/*.jsonl`, en el disco de la máquina que corrió
la sesión. Por lo tanto: `cwd` fijo y explícito en `ClaudeAgentOptions`, volumen
persistente montado en ese directorio y **un solo worker de Uvicorn**. Escalar a
varios procesos exige un `SessionStore` compartido y queda fuera de alcance. Los
datos clínicos viven en Postgres; el transcript es traza, no fuente de verdad.

## API

```
GET   /metricas
GET   /cola?riesgo=rojo|ambar|verde
GET   /listas?especialidad=
GET   /pacientes
GET   /pacientes/{id}
GET   /fuentes
GET   /incidencias
PATCH /propuestas/{id}          { estado: aprobada|rechazada, accion?, nota? }
PATCH /incidencias/{id}         { estado: resuelta }
POST  /agentes/{agente}/corridas
GET   /corridas
GET   /corridas/{id}
GET   /corridas/{id}/eventos    (SSE)
POST  /corridas/{id}/continuar
```

Las rutas de lectura replican el contrato del spec de `web/` sin el prefijo `/api`.

`PATCH /propuestas/{id}` con `estado: aprobada` guarda por separado **la acción
original del agente y la aprobada por la persona**, de modo que la auditoría muestre
qué cambió un humano respecto de lo que propuso el Contralor. Editar no es una
operación aparte: es el mismo `PATCH` con el texto modificado en `accion`.

El `openapi.json` se exporta a `docs/openapi.json` con un comando del proyecto y se
versiona. Ese archivo es el contrato para tipar el cliente de `web/` más adelante.

## Modelo de datos

- `paciente` — id, nombre, rut, edad, previsión.
- `episodio` — paciente, especialidad, establecimiento, fecha de ingreso a la lista,
  si es GES y su plazo en días, fecha del último movimiento, estado de la ruta.
- `hito` — episodio, tipo (derivación, priorización, agendamiento, atención, egreso),
  fecha, fuentes que lo respaldan, si hay inconsistencia entre fuentes.
- `propuesta` — episodio, agente emisor, motivo, acción propuesta, acción aprobada,
  nota del resolutor, estado, resolutor, fecha de resolución, corrida que la originó.
- `fuente` — nombre, salud, última lectura, registros leídos.
- `incidencia` — fuente, episodio afectado, motivo, estado, corrida que la originó.
- `corrida` — agente, estado, `session_id`, tiempos, costo, error.

## Manejo de errores

Respuestas de error como `{ "error": ..., "detalle": ... }` con el status
correspondiente. Una corrida que falla queda en `estado: fallida` con el mensaje
guardado, y el stream SSE emite un evento `fin` con el error en vez de cortarse en
seco. Una propuesta nunca queda en estado ambiguo tras un fallo: o se ve resuelta,
o se ve pendiente con el error visible.

## Pruebas

- **Endpoints**: pytest + httpx contra una base de datos de prueba, con transacción
  por test.
- **Dominio puro**, en los bordes: GES a cinco días de vencer, GES vencido, treinta
  días exactos sin movimiento, RUT con dígito verificador inválido,
  `cobertura_fuentes` con y sin inconsistencia.
- **Herramientas de los agentes** probadas directamente: son funciones async con
  validación Pydantic, no requieren modelo.
- **Superficie de los agentes**: que el Contralor no exponga ninguna herramienta
  mutadora del estado clínico, y que `can_use_tool` rechace rutas fuera de la
  carpeta de fuentes.
- **Una prueba con modelo real**, marcada `@pytest.mark.llm` y excluida por defecto:
  una corrida del Recolector sobre archivos de muestra que debe producir al menos un
  episodio y al menos una incidencia.

## Fuera de alcance

- Autenticación, roles y permisos.
- Conectores reales de HIS y SIGTE/RNLE (queda el punto de extensión).
- Scheduler y corridas automáticas.
- Múltiples workers de Uvicorn y `SessionStore` compartido.
- Modificar `web/` para que consuma este backend.
