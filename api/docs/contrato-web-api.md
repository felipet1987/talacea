# Contrato entre `web/` y `api/`

Estado: **normativo**. Este documento define la superficie HTTP que `api/` sirve y
`web/` consume. No describe lo que hoy existe: describe lo que debe existir. La
sección «Estado de cumplimiento» dice qué falta.

Cadena de autoridad: este documento manda sobre `docs/openapi.json`, que se genera
desde el código; el `openapi.json` manda sobre los tipos que `web/` derive más
adelante. Ante contradicción, gana este documento.

Diseño que lo origina: `docs/superpowers/specs/2026-08-05-contrato-web-api-design.md`.

## Índice

1. Reglas transversales
2. Recursos
3. Endpoints de lectura y decisión
4. Agentes, corridas y streaming
5. Errores
6. Invariantes de dominio
7. Conformidad
8. Estado de cumplimiento
9. Fuera de alcance

## 1. Reglas transversales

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

## 2. Recursos

### Paciente

| Campo | Resolución |
|---|---|
| `rut` | `string` canónico `"12345678-9"`, sin puntos, con el dígito verificador en mayúscula |
| `nombre`, `edad`, `prevision` | sin cambios |

### Episodio

| Campo | Resolución |
|---|---|
| `paciente` | objeto `Paciente` anidado |
| `fechaUltimoMovimiento` | se publica |
| `hitos` | no viajan en las listas, solo en la ficha |
| `cerrado` | booleano derivado, junto a `estadoRuta` |
| `ges` | objeto `{aplica, diaActual, plazo, vencido}`, con `diaActual` y `plazo` nulables |
| `diasEspera`, `diasSinMovimiento`, `riesgo` | derivados, calculados por el servidor |

### Hito y cobertura

`api/` guarda una fila por par (hito, fuente) y agrega al leer. El contrato publica la
forma agregada `{tipo, fecha, fuentes[], inconsistente, observacion}`.

`hito.fecha` es nulable: `null` significa que el hito aún no ocurrió. Se agrega la
columna `observacion`.

La cobertura se calcula por episodio, no agregada por paciente.

### Propuesta

| Campo | Resolución |
|---|---|
| cardinalidad | `propuestas: Propuesta[]` |
| `agente`, `estado` | uniones cerradas |
| `fechaResolucion` → `resueltaEn` | se renombra |
| `accionPropuesta` / `accionAprobada` | separadas |

### Fuente e incidencia

`salud` es la unión cerrada `"rojo"|"ambar"|"verde"`. Se agregan las columnas
`etiqueta` y `detalle`.

Las incidencias no se anidan dentro de `/fuentes`: `/incidencias` admite el filtro
`?fuenteId=`.

`incidencia.fuenteId` referencia por id. `incidencia.episodioId` es nulable.

## 3. Endpoints de lectura y decisión

Los derivados viven en el episodio, no repetidos en el envoltorio: con `Episodio`
publicando `riesgo`, `diasEspera`, `ges` y `cerrado`, `ItemCola` se reduce a
`{episodio, propuestas[]}`.

| Ruta | Respuesta | Estado |
|---|---|---|
| `GET /metricas` | `Metricas` | vigente |
| `GET /cola?riesgo=` | `ItemCola[]` | vigente |
| `GET /listas?especialidad=` | `Listas` | vigente |
| `GET /pacientes` | `Episodio[]` | vigente |
| `GET /pacientes/{id}` | `Ficha` | vigente |
| `GET /fuentes` | `Fuente[]` | vigente |
| `POST /fuentes` | `Fuente` | vigente |
| `GET /incidencias?estado=&fuenteId=` | `Incidencia[]` | vigente |
| `GET /propuestas?estado=` | `Propuesta[]` | vigente |
| `PATCH /propuestas/{id}` | `Propuesta` | vigente |
| `PATCH /incidencias/{id}` | `Incidencia` | vigente |

`PATCH /propuestas/{id}` recibe `{estado, accion?, nota?, resolutor?}`.
`PATCH /incidencias/{id}` recibe `{estado: "resuelta"}`.

Definiciones de los KPI:

- **`enEspera`** excluye los episodios cerrados.
- **`fueraDePlazo`** cuenta los episodios GES vencidos según la regla de vencimiento
  fijada en las invariantes de dominio.
- **`sinMovimiento`** cuenta todo episodio con más de 30 días sin movimiento, sea rojo
  o ámbar. Los tres KPI de conteo se solapan entre sí y no suman al total.
- **`trazabilidadOk`** es el promedio, redondeado a entero, del porcentaje de
  cobertura de fuentes de cada episodio. Es un porcentaje, no un conteo. El porcentaje
  por episodio es la proporción de hitos respaldados por al menos una fuente sobre el
  total de hitos del tipo esperado; se deriva de la `cobertura` que ya publica la
  ficha.
- **`flujoMensual`** queda **definido y fuera de vigencia**: su forma está acordada,
  pero `api/` no lo publica todavía y la prueba de conformidad no lo exige. La tabla
  maestra no reporta agendamiento ni egreso, así que el diagrama saldría con dos de sus
  tres series en cero, y eso se lee como error y no como el hallazgo que es. Entra en
  vigencia cuando exista una fuente que reporte esos hitos. Su forma: una ventana de
  doce meses que termina en el mes actual, donde cada punto es
  `{mes, ingresos, agendamientos, egresos, ingresosAcumulados, agendadosAcumulados, egresosAcumulados}`.
  Los tres acumulados se cuentan desde el origen del dataset, no desde el inicio de la
  ventana. El campo `mes` viaja como `YYYY-MM`.

Otras normas de estos endpoints:

- `/cola` es la cola de trabajo: devuelve los episodios con al menos una propuesta
  pendiente. Para ver todos los episodios está `/listas`.
- `especialidades[].total` se publica partido en `enEspera` y `cerrados`.
- La ficha de paciente admite varios episodios por paciente.
- Mientras no exista autenticación, `resolutor` viaja en el cuerpo del `PATCH` y es
  opcional, con `"gestor"` por defecto.

## 4. Agentes, corridas y streaming

| Ruta | Respuesta | Estado |
|---|---|---|
| `POST /agentes/{agente}/corridas` | `Corrida` | vigente |
| `GET /corridas` | `Corrida[]` | vigente |
| `GET /corridas/{id}` | `Corrida` | vigente |
| `GET /corridas/{id}/eventos` | SSE | vigente |
| `POST /corridas/{id}/continuar` | `Corrida` | vigente |

`POST /agentes/{agente}/corridas` responde `201` con
`{id, agente, estado, iniciadaEn}` y no bloquea. `GET /corridas` admite los filtros
`?agente=&estado=`. `GET /corridas/{id}` responde
`{id, agente, estado, sessionId, iniciadaEn, terminadaEn, costoUsd, error}`.
`GET /corridas/{id}/eventos` es `text/event-stream`. `POST /corridas/{id}/continuar`
responde `409` si la corrida sigue en curso.

El stream publica eventos propios de la API, nunca tipos internos del SDK: `event:`
es uno de `texto`, `herramienta`, `resultado`, `fin`, y `data:` es un JSON con
`{orden, contenido}`.

Dos garantías:

- El stream siempre cierra con un evento `fin`, también cuando la corrida falla, con
  el error dentro en vez de cortarse en seco.
- Admite replay: `evento_corrida` persiste la traza, y el cliente que se reconecta
  manda `Last-Event-ID` con el último `orden` recibido y recupera lo perdido antes de
  seguir en vivo.

## 5. Errores

| Slug | Código | Cuándo |
|---|---|---|
| `paciente_no_encontrado`, `propuesta_no_encontrada`, `incidencia_no_encontrada`, `corrida_no_encontrada` | 404 | el id no existe |
| `propuesta_ya_resuelta`, `incidencia_ya_resuelta` | 409 | segunda resolución sobre lo mismo |
| `fuente_duplicada` | 409 | ya existe una fuente con ese slug |
| `nombre_invalido` | 400 | el nombre de la fuente no produce identificador |
| `corrida_en_curso` | 409 | `/continuar` sin `sessionId` todavía |
| `parametro_invalido` | 400 | `riesgo` fuera de la unión, `estado` no permitido |
| `agente_desconocido` | 404 | `{agente}` no es `recolector` ni `contralor` |

Los `409` son la garantía de que una propuesta nunca queda en estado ambiguo: o se ve
resuelta, o se ve pendiente con el error visible.

Los códigos `400` y `404` de esta tabla, con la forma `{error, detalle}`, no los
produce FastAPI por sí solo: un query param fuera de su `Literal` y un `{agente}`
desconocido devuelven por defecto `422` con la forma de error de Pydantic. Cumplir
esta tabla requiere un handler de `RequestValidationError` y validar `{agente}` a
mano.

## 6. Invariantes de dominio

Reglas que ambos lados duplican en `web/src/lib/dominio/` y `app/dominio/`. El
documento las declara como norma común.

- **Umbrales.** GES en rojo a 5 días o menos del vencimiento o ya vencido; ámbar a
  más de 30 días sin movimiento; verde el resto. Rojo gana sobre ámbar. El documento
  fija los valores y deja los nombres de las constantes a cada lenguaje.
- **Vencimiento GES: `diaActual > plazo`.** El día del plazo todavía está en plazo. La
  discrepancia entre los dos lados es de exactamente un día, pero arrastra el
  semáforo, el KPI `fueraDePlazo` y la composición de la cola.
- **El servidor clasifica.** El `riesgo` viaja como dato calculado y `web/` no debe
  recalcularlo al recibirlo, aunque conserve su dominio para el modo prototipo: dos
  clasificadores sobre el mismo episodio son una discrepancia esperando a ocurrir.
- **Fecha inyectada.** Ninguna función de dominio consulta el reloj: `hoy` es
  parámetro. Ya se cumple en ambos lados; es lo que hace determinista todo lo
  derivado.
- **RUT.** El dígito verificador se valida con módulo 11 en el borde, antes de
  persistir. Un RUT inválido no entra: la herramienta del Recolector devuelve error
  y el agente levanta incidencia.
- **Ningún agente ejecuta acciones de gestión sin aprobación humana.** El Recolector
  sí escribe estado clínico —crea pacientes, episodios e hitos— porque su trabajo es
  registrar lo que ya consta en las fuentes. Lo que ningún agente puede hacer es
  actuar sobre la lista: agendar, escalar a jefatura o fusionar duplicados. Esas
  acciones solo existen como filas en `propuesta`, y su transición de `pendiente` a
  `aprobada` ocurre exclusivamente por `PATCH /propuestas/{id}`, que es acción de una
  persona y queda registrada con `resolutor` y `resueltaEn`. El Contralor, que es
  quien propone, no tiene ninguna herramienta que escriba estado clínico. La garantía
  no vive en un prompt: vive en qué herramientas existen y qué rutas hay.

## 7. Conformidad

`api/` exporta `docs/openapi.json` con un comando del proyecto y lo versiona. Una
prueba estructural verifica:

- que exista toda ruta y método marcados `vigente` en este documento;
- que ningún campo publicado esté en snake_case;
- que los campos declarados nulables lo sean, y que los no nulables no lo sean;
- que cada respuesta de error documentada en la sección «Errores» aparezca con su
  código.

La verificación es estructural, no semántica: comprueba la forma que este documento
fija, no valores ni comportamiento.

## 8. Estado de cumplimiento

Todo lo que esta seccion listaba como deuda de `api/` quedó saldado: las migraciones
del esquema, el renombre a camelCase, las formas de los endpoints, `trazabilidadOk`, la
definición de los tres KPI de conteo, el vencimiento GES y los códigos de error.

Queda pendiente, y declarado:

- **`flujoMensual`**, definido y fuera de vigencia por falta de fuente que reporte
  agendamiento y egreso.
- **La alineación de `web/`**, que es el corte y se planifica aparte.
- **`paciente.edad`** pasó a `edadRango` y `prevision` a opcional, contra lo que la
  sección 3 declaraba: la fuente real entrega tramo etario y 98 previsiones nulas de
  500. Ver el punto 5 de
  `docs/superpowers/specs/2026-08-05-reconciliacion-contrato-maestra.md`.
- **`rut`** es canónico cuando es un RUT chileno y opaco cuando no lo es, por la misma
  razón: los tokens anonimizados no tienen dígito verificador que validar (punto 6).

## 9. Fuera de alcance

- Autenticación, roles y permisos: ningún endpoint los tiene y el contrato no los
  inventa.
- Paginación: los volúmenes actuales no la justifican. Se anota como la primera
  extensión probable.
- Generación de tipos TypeScript en `web/` desde el `openapi.json`. Se hace en el
  momento del corte.
- Migrar `web/` para que efectivamente consuma `api/`. Este documento fija la norma;
  el corte es trabajo aparte.
