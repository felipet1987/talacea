# Contrato entre `web/` y `api/` — diseño

Fecha: 2026-08-05
Estado: implementado y vigente
Origen: divergencia detectada entre `web/src/lib/` y `app/api/esquemas.py`
Enmendado por: `2026-08-05-reconciliacion-contrato-maestra.md`

> **Este documento sobrevive a la migración a Next intacto y a propósito.** El
> contrato que fija aquí —camelCase, formas de recurso, KPI y códigos de error—
> se mantiene **idéntico** mientras el backend se porta a TypeScript, porque
> `docs/openapi.json` y la prueba de conformidad son la única red que permite
> afirmar que el backend nuevo responde lo mismo que el viejo. Cambiarlo durante
> la migración rompe esa red. Lo que se le agregue, se agrega después.

## Contexto

`web/` es un prototipo terminado que sirve sus datos desde un store en memoria a
través de route handlers de Next. `api/` es el backend real que debe sustituir ese
store. El spec de `api/` prometió que sus rutas de lectura *"replican el contrato del
spec de `web/`"*, pero esa promesa vivía solo en prosa: al comparar el código, las
seis rutas de lectura ya divergen en forma, el payload completo difiere en convención
de nombres, y tres reglas de dominio dan resultados distintos en cada lado.

Divergencias medidas entre `web/src/lib/store/consultas.ts` y `app/api/esquemas.py`:

| Endpoint | `web/` devuelve | `api/` devuelve |
|---|---|---|
| `/cola` | `paciente` anidado, `ges` objeto, `propuesta` singular nullable, `cerrado` | `paciente_nombre` aplanado, `ges_vencido` booleano, `propuestas` lista |
| `/metricas` | `trazabilidadOk`, `flujoMensual[]` | `propuestas_pendientes`, sin los dos anteriores |
| `/listas` | `{especialidades[], items[]}` | array plano de episodios |
| `/pacientes` | items de cola | pacientes planos |
| `/pacientes/{id}` | un episodio, cobertura de ese episodio | varios episodios, cobertura agregada |
| `/fuentes` | `etiqueta`, `detalle`, `ultimaLecturaMin`, `incidencias[]` | sin esos campos, `ultima_lectura` absoluta |

A eso se suma `rut` como número contra string, y camelCase contra snake_case en todo
el payload.

Este documento diseña el **documento de contrato** que fija una sola forma para ambos
lados, y el mecanismo que impide que la divergencia se repita.

## Decisiones

| Decisión | Elección |
|---|---|
| Naturaleza | Normativo: define lo que debe existir, no lo que existe |
| Ubicación | `api/docs/contrato-web-api.md`. `web/docs/` lo referencia por ruta relativa |
| Autoridad | documento → `openapi.json` generado → tipos de `web/` (más adelante) |
| Reconciliación | Forma negociada: se toma lo mejor de cada lado; ambos repos cambian |
| Nomenclatura | camelCase en el JSON |
| Conformidad | `openapi.json` versionado + prueba estructural de pytest |
| Tipos generados en `web/` | Fuera de alcance. Se hace en el momento del corte |

No se elige la forma de `web/` ni la de `api/` en bloque: se decide campo por campo,
con la razón escrita. El costo es que ambos repos quedan temporalmente fuera de norma
al publicar el documento. Es intencional y queda declarado en el propio documento.

## Estructura del documento

Nueve secciones:

1. Propósito y autoridad
2. Reglas transversales
3. Recursos
4. Endpoints de lectura y decisión
5. Agentes, corridas y streaming
6. Errores
7. Invariantes de dominio
8. Conformidad
9. Estado de cumplimiento y fuera de alcance

## Reglas transversales

Aplican a todo el payload, para no repetirlas endpoint por endpoint.

**Nomenclatura.** Los campos del JSON son camelCase. `api/` conserva snake_case en
Python y publica camelCase con `alias_generator=to_camel` y `populate_by_name` en la
config base de Pydantic: un cambio en una sola clase, no en cada esquema.

**Fechas.** Las fechas de calendario son `YYYY-MM-DD`. Los instantes son ISO 8601 con
zona, en UTC. Ninguna magnitud temporal relativa viaja en el payload: el
`ultimaLecturaMin` de `web/` desaparece y se publica `ultimaLectura` como instante
absoluto. Un número de minutos calculado en el servidor deja de ser cierto apenas la
página queda abierta; el cliente lo deriva al presentar.

**Nulabilidad.** `null` significa ausencia y nunca se sustituye por un valor
centinela. Esto corrige `EstadoGes.diaActual`, que en `web/` vale `0` cuando el
episodio no es GES: `0` es un día válido dentro de un plazo, así que el centinela es
ambiguo. Cada campo nulable lleva escrito qué significa su `null`.

**Errores.** Todo error responde `{"error": <slug>, "detalle": <texto>}`, la forma que
`app/main.py` ya uniforma. El `error` es un slug estable apto para que el cliente
ramifique; el `detalle` es texto para humanos y puede cambiar sin romper el contrato.

## Recursos

`W` marca lo que obliga a cambiar a `web/`; `A`, lo que obliga a cambiar a `api/`.

### Paciente

| Campo | Resolución | Razón |
|---|---|---|
| `rut` | `string` canónico `"12345678-9"`, sin puntos, DV en mayúscula | `W`. Un RUT sin DV obliga a recalcularlo en cada presentación y hace indetectable un RUT mal capturado en la fuente |
| `nombre`, `edad`, `prevision` | sin cambio | coinciden |

### Episodio

| Campo | Resolución | Razón |
|---|---|---|
| `paciente` | objeto `Paciente` anidado | `A`. La cola muestra nombre y RUT; aplanar dos campos y necesitar un tercero después obliga a cambiar el contrato otra vez |
| `fechaUltimoMovimiento` | se publica | `A`. Es lo que hace calculable `diasSinMovimiento`; está en el modelo pero no se expone |
| `hitos` | no viajan en las listas, solo en la ficha | `W`. Ninguna pantalla de lista los usa; anidarlos multiplica el payload |
| `cerrado` | booleano derivado, junto a `estadoRuta` | `A`. La regla «egresado = fuera de espera» vive en un solo lado |
| `ges` | objeto `{aplica, diaActual, plazo, vencido}`, `diaActual` y `plazo` nulables | `A`. La UI muestra «día 47 de 60»; un booleano suelto pierde esa información |
| `diasEspera`, `diasSinMovimiento`, `riesgo` | derivados, calculados por el servidor | ambos ya los tienen |

### Hito y cobertura

`api/` guarda una fila por par (hito, fuente) y agrega al leer. Ese modelo se
conserva: es el correcto. El contrato publica la forma agregada
`{tipo, fecha, fuentes[], inconsistente, observacion}`.

Dos migraciones para `A`: `hito.fecha` pasa a nulable (`null` = el hito aún no
ocurrió, que es lo que hace visible un vacío de trazabilidad) y se agrega la columna
`observacion`. Sin la primera, un hito pendiente no se puede representar.

La cobertura se calcula por episodio, no agregada por paciente como hace hoy
`ficha_paciente` (`A`): agregar los hitos de varios episodios en una sola matriz
mezcla trayectorias clínicas distintas y produce inconsistencias que no existen.

### Propuesta

| Campo | Resolución | Razón |
|---|---|---|
| cardinalidad | `propuestas: Propuesta[]` | `W`. El modelo permite varias por episodio; el singular hace desaparecer la segunda en silencio |
| `agente`, `estado` | uniones cerradas | `A`. Hoy son `str` libres |
| `fechaResolucion` → `resueltaEn` | se renombra | `W`. Consistente con `iniciadaEn`/`terminadaEn` |
| `accionPropuesta` / `accionAprobada` | separadas | coinciden; es lo que hace auditable qué cambió una persona |

### Fuente e incidencia

`salud` pasa a la unión cerrada `"rojo"|"ambar"|"verde"` (`A`). Se agregan `etiqueta`
y `detalle` como columnas (`A`): son texto de presentación, pero describen la fuente,
no la pantalla.

Las incidencias no se anidan dentro de `/fuentes` (`W`): `/incidencias` gana un filtro
`?fuenteId=` y la consola del Recolector cruza las dos llamadas. Anidar duplicaría el
mismo recurso en dos rutas con dos formas.

`incidencia.fuenteId` referencia por id, no por nombre (`A`, hoy es `String(100)` con
el nombre), y `episodioId` queda nulable (`W`): el Recolector puede levantar una
incidencia sobre un registro que nunca llegó a ser episodio, que es el caso más común.

## Endpoints de lectura y decisión

Los derivados viven en el episodio, no repetidos en el envoltorio. Con `Episodio`
publicando `riesgo`, `diasEspera`, `ges` y `cerrado`, `ItemCola` se reduce a
`{episodio, propuestas[]}`.

| Ruta | Respuesta |
|---|---|
| `GET /metricas` | `{enEspera, fueraDePlazo, sinMovimiento, trazabilidadOk, propuestasPendientes, flujoMensual: PuntoFlujo[]}` |
| `GET /cola?riesgo=` | `ItemCola[]`, solo episodios con al menos una propuesta pendiente |
| `GET /listas?especialidad=` | `{especialidades: [{nombre, enEspera, cerrados, rojos}], items: Episodio[]}` |
| `GET /pacientes` | `Episodio[]` |
| `GET /pacientes/{id}` | `{paciente, episodios: [{...Episodio, cobertura[], propuestas[]}]}` |
| `GET /fuentes` | `Fuente[]`, array plano sin envoltorio |
| `GET /incidencias?estado=&fuenteId=` | `Incidencia[]` |
| `PATCH /propuestas/{id}` | cuerpo `{estado, accion?, nota?, resolutor?}` → `Propuesta` |
| `PATCH /incidencias/{id}` | cuerpo `{estado: "resuelta"}` → `Incidencia` |

Los tres KPI de conteo se definen aquí porque hoy cada lado cuenta algo distinto:

- **`enEspera`** excluye los episodios cerrados (`A`; hoy `api/` cuenta todos los
  episodios). Un episodio egresado salió de la lista: no sigue esperando.
- **`fueraDePlazo`** cuenta los episodios GES vencidos según la regla de vencimiento
  fijada en las invariantes. Ambos lados ya lo calculan igual, salvo por esa regla.
- **`sinMovimiento`** cuenta **todo** episodio con más de 30 días sin movimiento, sea
  rojo o ámbar (`A`; hoy `api/` cuenta solo los clasificados ámbar). El KPI mide
  estancamiento, que es un hecho independiente del semáforo: un caso estancado hace 90
  días que además tiene GES por vencer se clasifica rojo, y con la regla de `api/`
  desaparecía del recuento de estancamiento justo cuando más importa. La consecuencia
  aceptada es que los tres KPI se solapan y no suman al total.

Las dos métricas que `api/` todavía no calcula quedan definidas para que sean
implementables sin ambigüedad:

- **`trazabilidadOk`** es el promedio, redondeado a entero, del porcentaje de
  cobertura de fuentes de cada episodio. Es un porcentaje, no un conteo. El porcentaje
  por episodio es la proporción de hitos respaldados por al menos una fuente sobre el
  total de hitos del tipo esperado; se deriva de la `cobertura` que ya publica la
  ficha, así que el contrato no agrega un campo `porcentaje`.
- **`flujoMensual`** es una ventana de **doce meses** que termina en el mes actual.
  Cada punto es
  `{mes, ingresos, agendamientos, egresos, ingresosAcumulados, agendadosAcumulados, egresosAcumulados}`.
  Los tres acumulados se cuentan **desde el origen del dataset**, no desde el inicio
  de la ventana: la carga anterior a los doce meses también forma parte de la cola, y
  sin ella las tres fronteras del diagrama acumulado quedan mal ubicadas.
  El campo `mes` viaja como `YYYY-MM`; hoy `web/` publica el nombre del mes ya
  traducido (`"Ene"`), que es presentación y no dato (`W`).

Tres decisiones resuelven deuda ya anotada:

- **`/cola` es la cola de trabajo**, no el catálogo: devuelve lo que espera resolución
  humana (`A`; hoy devuelve todos los episodios, incluso con lista vacía). Para ver
  todo está `/listas`.
- **`especialidades[].total` se parte en `enEspera` y `cerrados`** (`W`). El
  `seguimiento-2026-08-05.md` de `web/` registra que el total por especialidad incluye
  egresados mientras el KPI del dashboard los excluye. El contrato elimina la
  discrepancia nombrando las dos cifras.
- **La ficha admite varios episodios por paciente** (`W`). Hoy
  `obtenerDetallePaciente` toma el primero con `find` y descarta el resto en silencio.

Mientras no exista autenticación, `resolutor` viaja en el cuerpo del `PATCH` y es
opcional, con `"gestor"` por defecto. Queda anotado como el primer campo que deja de
ser del cliente cuando se agregue autenticación: la auditoría vale lo que vale su
resolutor, y hoy es autodeclarado.

## Agentes, corridas y streaming

| Ruta | Contrato |
|---|---|
| `POST /agentes/{agente}/corridas` | `201` con `{id, agente, estado, iniciadaEn}`. No bloquea |
| `GET /corridas?agente=&estado=` | `Corrida[]` |
| `GET /corridas/{id}` | `{id, agente, estado, sessionId, iniciadaEn, terminadaEn, costoUsd, error}` |
| `GET /corridas/{id}/eventos` | SSE, `text/event-stream` |
| `POST /corridas/{id}/continuar` | `409` si la corrida sigue en curso |

El stream publica eventos propios de la API, nunca tipos internos del SDK: `event:` es
uno de `texto`, `herramienta`, `resultado`, `fin`, y `data:` es un JSON con
`{orden, contenido}`. Que el SDK cambie sus mensajes no puede romper al cliente.

Dos garantías:

- El stream **siempre cierra con un evento `fin`**, también cuando la corrida falla,
  con el error dentro en vez de cortarse en seco.
- Admite **replay**: `evento_corrida` persiste la traza, y el cliente que se reconecta
  manda `Last-Event-ID` con el último `orden` recibido y recupera lo perdido antes de
  seguir en vivo. Sin eso, una consola que se reconecta muestra un agujero.

## Errores

| Slug | Código | Cuándo |
|---|---|---|
| `paciente_no_encontrado`, `propuesta_no_encontrada`, `incidencia_no_encontrada`, `corrida_no_encontrada` | 404 | el id no existe |
| `propuesta_ya_resuelta`, `incidencia_ya_resuelta` | 409 | segunda resolución sobre lo mismo |
| `corrida_en_curso` | 409 | `/continuar` sin `sessionId` todavía |
| `parametro_invalido` | 400 | `riesgo` fuera de la unión, `estado` no permitido |
| `agente_desconocido` | 404 | `{agente}` no es `recolector` ni `contralor` |

Los `409` son la garantía de que una propuesta nunca queda en estado ambiguo: o se ve
resuelta, o se ve pendiente con el error visible.

Dos de estos códigos exigen trabajo explícito en `api/`, porque FastAPI no los produce
solo: un query param fuera de su `Literal` y un `{agente}` desconocido devuelven hoy
`422` con la forma de error de Pydantic, no `400`/`404` con la forma `{error, detalle}`.
Cumplir la tabla requiere un handler de `RequestValidationError` y validar `{agente}`
a mano. Se anota aquí porque, sin esto, la prueba de conformidad falla y la causa no es
evidente.

## Invariantes de dominio

Reglas que ambos lados duplican en `web/src/lib/dominio/` y `app/dominio/`. El
documento las declara para que la duplicación tenga una norma común en vez de dos
implementaciones que se descubren distintas en producción.

- **Umbrales.** GES en rojo a 5 días o menos del vencimiento o ya vencido; ámbar a más
  de 30 días sin movimiento; verde el resto. Rojo gana sobre ámbar. El documento fija
  los valores y deja los nombres de las constantes a cada lenguaje.
- **Vencimiento GES: `diaActual > plazo`** (`W`). Los dos lados discrepaban en el
  borde: `api/` usa `>` y `web/` usa `>=`, de modo que en el día exacto del plazo un
  episodio aparece vencido en `web/` y en plazo en `api/`. El contrato lee la garantía
  como «atender dentro de N días»: el día N todavía está en plazo. La diferencia es de
  un día, pero arrastra el semáforo, el KPI `fueraDePlazo` y la composición de la cola.
- **El servidor clasifica.** El `riesgo` viaja como dato calculado y `web/` no lo
  recalcula al recibirlo, aunque conserve su dominio para el modo prototipo. Dos
  clasificadores sobre el mismo episodio es una discrepancia esperando a ocurrir.
- **Fecha inyectada.** Ninguna función de dominio consulta el reloj: `hoy` es
  parámetro. Ya se cumple en ambos lados; se fija porque es lo que hace determinista
  todo lo derivado.
- **RUT.** El dígito verificador se valida con módulo 11 en el borde, antes de
  persistir. Un RUT inválido no entra: la herramienta del Recolector devuelve error y
  el agente levanta incidencia en vez de adivinar.
- **Ningún agente ejecuta acciones de gestión sin aprobación humana.** La distinción
  importa y conviene decirla con precisión: el Recolector **sí** escribe estado
  clínico —crea pacientes, episodios e hitos— porque su trabajo es registrar lo que ya
  consta en las fuentes. Lo que ningún agente puede hacer es **actuar sobre la lista**:
  agendar, escalar a jefatura o fusionar duplicados. Esas acciones solo existen como
  filas en `propuesta`, y su transición de `pendiente` a `aprobada` ocurre
  exclusivamente por `PATCH /propuestas/{id}`, que es acción de una persona y queda
  registrada con `resolutor` y `resueltaEn`. El Contralor, que es quien propone, no
  tiene ninguna herramienta que escriba estado clínico. La garantía no vive en un
  prompt: vive en qué herramientas existen y qué rutas hay.

## Conformidad

`api/` exporta `docs/openapi.json` con un comando del proyecto y lo versiona. Una
prueba de pytest lee ese archivo y verifica:

- que exista toda ruta y método listados en el documento;
- que ningún campo publicado esté en snake_case, comprobable con una expresión regular
  sobre los `properties` de cada schema;
- que los campos declarados nulables lo sean, y que los no nulables no lo sean;
- que cada respuesta de error documentada aparezca con su código.

La prueba falla cuando el backend se desvía, no cuando alguien se acuerda de mirar. Es
deliberadamente estructural, no exhaustiva: no verifica semántica ni valores, solo la
forma que el documento fija. Lo demás lo cubren las pruebas de endpoint existentes.

Se eligió este mecanismo sobre la alternativa de solo escribir el documento porque la
disciplina humana es exactamente lo que produjo el estado actual: el spec de `api/` ya
declaraba que replicaba el contrato de `web/` y aun así divergieron las seis rutas de
lectura y tres reglas de dominio.

## Estado de cumplimiento

El documento cierra con una tabla franca de lo que todavía no cumple, en ambos repos:

- **Migraciones de `api/`**: `hito.fecha` nulable, `hito.observacion`,
  `fuente.etiqueta`, `fuente.detalle`, `incidencia.fuente` convertida en FK.
- **Renombre a camelCase** en la salida de `api/`.
- **Endpoints de `web/` que cambian de forma**: `/listas`, `/pacientes`,
  `/pacientes/[id]`, `/fuentes`, `/cola`.
- **Métricas que `api/` no calcula**: `flujoMensual`, `trazabilidadOk`.
- **KPI que `api/` cuenta distinto**: `enEspera` incluye cerrados, `sinMovimiento`
  cuenta solo los ámbar.
- **Vencimiento GES**: `web/` usa `>=` donde el contrato fija `>`.
- **Errores**: `api/` devuelve `422` de Pydantic donde el contrato pide `400` y `404`
  con la forma `{error, detalle}`.

Sin esa sección el documento parece describir el sistema y engaña a quien lo lea de
aquí a un mes. Con ella dice lo que es: una norma y su deuda.

## Fuera de alcance

- Autenticación, roles y permisos: ningún endpoint los tiene y el contrato no los
  inventa.
- Paginación: los volúmenes actuales no la justifican. Se anota como la primera
  extensión probable.
- Generación de tipos TypeScript en `web/` desde el `openapi.json`. Es la evolución
  natural del mecanismo de conformidad, pero `web/` todavía no consume `api/`: montar
  codegen contra una API que nadie llama es maquinaria sin carga. Se hace en el
  momento del corte.
- Migrar `web/` para que efectivamente consuma `api/`. Este documento fija la norma;
  el corte es trabajo aparte.
