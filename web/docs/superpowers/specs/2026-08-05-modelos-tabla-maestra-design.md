# Adaptación de los modelos a la tabla maestra

Fecha: 2026-08-05
Estado: implementado en el backend; su parte de `web` va a medio camino
Enmendado por: `api/docs/superpowers/specs/2026-08-05-reconciliacion-contrato-maestra.md`

Alcance: los dos repos, `web/` y `api/`. Este documento vive en `web/` pero
describe cambios en ambos; el plan de implementación los ordena.

> **Estado por sección.** El modelo de datos, la regla de riesgo, la ingesta y el
> contrato de API están implementados en `api` y verificados sobre las 500 filas
> reales (plan `api/docs/superpowers/plans/2026-08-05-maestra-modelo-e-ingesta.md`).
> De «Cambios en `web`» está hecho el tablero, `/listas` y `/pacientes`; faltan
> `/cola`, la ficha, `/aprobaciones` y las dos consolas de agentes.
>
> Ese resto ya no se ejecuta desde el plan `2026-08-05-web-consume-api.md`, que
> quedó cerrado a medias: lo absorbe
> `2026-08-05-migrar-api-a-nextjs-design.md`, que porta el backend a TypeScript
> dentro de `web`. **Lo que este documento decide sobre el dato no cambia con
> eso** —el tramo etario en vez de la edad exacta, la previsión nulable, el RUT
> como texto, `clave_maestra` como referencia lógica y no FK, y las pantallas que
> pierden dato— porque son decisiones sobre qué dice la fuente real, no sobre en
> qué lenguaje corre el backend.

## Problema

El prototipo modela el dominio contra datos inventados. La primera fuente real
—`TABLA_MAESTRA_TIPO.sql`, 500 filas sintéticas pero con la forma del dato de
producción— no calza con ese modelo. Los choques no son cosméticos: `rut` es un
token no numérico, la edad viene por tramo, la previsión es un código que puede
faltar, y no hay hitos de agendamiento, atención ni egreso.

Además, `web` y `api` hoy implementan el mismo dominio dos veces, en TypeScript
y en Python, con reglas que ya divergen (el `Hito` de cada lado tiene forma
distinta). Adaptar los modelos en ambos sin resolver esa duplicación deja el
problema instalado.

## Decisiones

1. **La maestra es una fuente de ingesta**, no el modelo canónico. Se persiste
   cruda en staging y se normaliza al modelo `paciente`/`episodio`/`hito` que ya
   existe.
2. **`web` consume `api`.** El cálculo del dominio queda en un solo lugar.
   `web` conserva sus tipos y su presentación, y pierde su store en memoria.
3. **Todos los campos nuevos de la maestra suben al dominio**: clínicos, de
   gestión, demográficos y de auditoría.
4. **El riesgo se calcula, no se copia.** La regla incorpora `prioridad` y días
   de espera; `alerta_vencimiento` no se usa como verdad.
5. **Los hitos se derivan de lo que el dato permite.** Los que no tienen
   respaldo quedan ausentes: el vacío de trazabilidad es el hallazgo, no un
   defecto a rellenar.

## Arquitectura

Cuatro capas, cada una con un límite claro:

```
TABLA_MAESTRA_TIPO.sql
  → tabla_maestra_tipo        (staging, api)
  → FuenteTablaMaestra        (adaptador del Protocol Fuente, api)
  → app/ingesta/maestra.py    (normalizador puro, api)
  → paciente / episodio / hito
  → endpoints de api
  → route handlers de web (proxy)
  → pantallas
```

**Staging** existe para dos cosas: reproducir la normalización sin volver al
archivo, y responder «¿de dónde salió este dato?» apuntando a un `row_id`.
Ninguna pantalla lo consulta.

**La fuente** implementa el `Protocol` `Fuente` que ya usa `FuenteArchivos`
—mismo `leer()` / `salud()`— de modo que los agentes no se enteran del cambio.

**El normalizador** es una función pura sobre un dataclass de la fila: recibe
datos, devuelve entidades, no toca la sesión. El upsert vive en un repositorio
aparte.

## Modelo de datos

### Staging: `tabla_maestra_tipo`

Las 25 columnas del `.sql` con sus tipos laxos (`TEXT`, `DATE`, `INTEGER`) más
`row_id SERIAL PRIMARY KEY`. No se corrige nada en la carga: corregir en staging
borra la evidencia de que el dato venía mal.

Se agrega una columna `clave_natural TEXT`, con índice único, que el cargador
puebla: `rut_paciente|fecha_ingreso_lista|especialidad_destino`.

No es columna generada: convertir una fecha a texto depende de `DateStyle` y
Postgres rechaza expresiones no inmutables en columnas generadas. La arma el
cargador, que es el único que escribe en staging.
Es la que referencia `episodio`, **no** el `row_id`: como la carga trunca y
recarga, el `SERIAL` se reasigna en cada corrida y una FK contra él dejaría a
cada episodio apuntando a la fila equivocada a partir de la segunda carga. La
clave natural sobrevive a la recarga.

Nótese que usa `especialidad_destino` cruda, no la recortada: la clave no puede
depender de un mapeo que este mismo documento anticipa que va a cambiar.

El esquema lo define una migración Alembic. Del archivo `.sql` se ejecutan solo
las sentencias `INSERT`; su `DROP TABLE` y `CREATE TABLE` se ignoran, para que el
esquema no tenga dos dueños.

### `Paciente`

| Campo | Antes | Ahora | Motivo |
|---|---|---|---|
| `rut` | `int` / `number` | `str` | `'ANON-0000001'` no es numérico |
| `edad` | `int` | `edad_rango: str` | la maestra entrega tramo (`'70-79'`) |
| `prevision` | `str` | `str \| None` | 98 de 500 filas vienen nulas |
| `telefono` | — | `str \| None` | nuevo |
| `comuna` | — | `str \| None` | nuevo |
| `region` | — | `str \| None` | nuevo |
| `sexo` | — | `str \| None` | nuevo |

`calcularDv` se conserva para RUTs reales. `formatearRut` cambia de firma a
`(rut: string)` y gana una rama: si el valor no es todo dígitos, lo devuelve tal
cual.

**`sexo` y `prevision` se guardan como código, sin traducir.** El `.sql` no trae
diccionario (`sexo`: 303 filas en `2`, 197 en `1`; `prevision`: 401 en `1`, 1 en
`2`, 98 nulas). La pantalla muestra el código hasta que exista el diccionario:
inventar la etiqueta equivocada en una ficha clínica es peor que mostrar un
número.

### `Episodio`

Campos que se mantienen, con nuevo origen:

| Campo del modelo | Columna de la maestra |
|---|---|
| `especialidad` | `especialidad_destino`, sin el sufijo del establecimiento |
| `establecimiento` | `establecimiento_origen` |
| `fecha_ingreso` | `fecha_ingreso_lista` |
| `fecha_ultimo_movimiento` | `fecha_ultima_actualizacion` |
| `es_ges` | `ges == 'S'` (hoy `'N'` en las 500 filas) |
| `plazo_ges_dias` | sin origen: queda `None` |
| `estado_ruta` | derivado del hito más avanzado presente |

Campos nuevos: `codigo_diagnostico`, `diagnostico`, `sospecha_diag`,
`motivo_resumen`, `prioridad`, `estado_revision`, `origen_dato`,
`usuario_creacion`, `fecha_creacion_registro`, `usuario_ultima_modificacion`, y
`clave_maestra`, el hilo hacia la fila cruda.

`clave_maestra` es una **referencia lógica indexada**, no una FK con
restricción: una FK real haría fallar el `TRUNCATE` de cada recarga, acoplando
el ciclo de vida de la zona de aterrizaje al de los datos normalizados. Staging
se recarga; el episodio no tiene por qué enterarse.

**Dos columnas no se persisten en el modelo**: `dias_en_espera` y
`alerta_vencimiento`. Son derivadas — `dias_en_espera` es exactamente la resta
entre `fecha_ingreso_lista` y la fecha de generación del archivo (2026-08-05),
verificado en las filas 1 y 2. Guardar un derivado congelado garantiza que
mañana la tabla diga 191 y la pantalla diga 192. El dominio ya lo calcula con
`hoy` explícito. Ambas quedan en staging como constancia de lo que reportó el
origen.

**Especialidad.** `especialidad_destino` trae el establecimiento pegado al final
(`'Ginecología ONCOLÓGICA ESTABLECIMIENTO_SINTETICO_1'`). El sufijo se recorta
cuando coincide con `establecimiento_origen`: funciona en 494 de 500 filas; las
otras 6 se guardan íntegras. Quedan 56 especialidades con ortografía
inconsistente entre sí (`'Traumatología General'` junto a
`'Traumatologia general Minsal'`, `'MEDICINA INTERNA HONORARIOS'`).

**La ingesta no las unifica.** Desde el dato no se puede saber si son la misma
prestación o servicios distintos. Unificarlas exige un catálogo de especialidades
y es un problema aparte, fuera de este alcance.

### `Hito`

Los dos repos lo modelan distinto: `api` tiene una fila por `(tipo, fuente)` y
deriva `inconsistente` comparando fechas; `web` tiene una fila por tipo con
`fuentes[]` e `inconsistente` almacenado.

**Se adopta la forma de `api`.** Una inconsistencia derivada no se puede
desincronizar del dato que la produce. Se agrega `observacion` nullable, que hoy
nadie puebla y los agentes van a usar.

`web` deja de calcular `coberturaFuentes` y consume la cobertura ya armada desde
la API.

**Poblado desde la maestra:**

- `derivacion` — desde `fecha_ingreso_lista`, con fuente = `origen_dato`
- `priorizacion` — solo cuando `estado_revision` no es `PENDIENTE`, fechado en
  `fecha_ultima_actualizacion`, con fuente = `origen_dato`
- `agendamiento`, `atencion`, `egreso` — ausentes

### `Fuente`

Tercer choque entre repos, independiente de la maestra pero que este cambio
obliga a resolver:

| | `web` | `api` |
|---|---|---|
| identidad | slug derivado del nombre (`idDesdeNombre`) | `UUID` |
| referencia desde `Hito` | `fuentes: IdFuente[]` (slugs) | `fuente: str` (nombre) |
| referencia desde `Incidencia` | `fuenteId: IdFuente` | `fuente: str` |
| última lectura | `ultimaLecturaMin: number \| null` (minutos) | `ultima_lectura: datetime \| None` |

Se adopta el **slug como identidad estable**: `api` agrega `slug` único a
`fuente`, generado con la misma regla que `idDesdeNombre` (mayúsculas, sin
acentos, guion bajo por espacio). `Hito.fuente` e `Incidencia.fuente` pasan a
referenciar el slug en vez del nombre libre, de modo que renombrar una fuente no
huerfanice los hitos que respalda. El `UUID` se conserva como llave primaria
interna.

La **última lectura viaja como timestamp**, no como minutos. `web` calcula el
«hace N minutos» al presentar: un número de minutos serializado envejece entre
que se genera y que se muestra.

**Qué fuente respalda un hito.** El catálogo distingue dos papeles, y la ingesta
registra cinco entradas:

- `TABLA_MAESTRA` — el **conducto**. Es la que el adaptador lee, la que reporta
  `salud()` y `ultima_lectura`, y a la que se atribuyen las incidencias de
  ingesta.
- `SIGTE`, `AMBULATORIO`, `EGRESO_HOSPITALARIO`, `UEH` — el **respaldo**. Son
  los valores de `origen_dato` y es a ellas que se atribuye cada hito, porque un
  hito lo respalda el sistema que lo reportó, no el archivo por el que viajó.

Las cuatro de respaldo nacen con `salud = 'ambar'` y `ultima_lectura = None`, con
`detalle` explicando que llegan a través de `TABLA_MAESTRA` y no se leen directo.
Es la misma convención que `web` ya usa para una fuente recién conectada, y dice
la verdad: nadie ha leído de ellas todavía.

Todos los identificadores de fuente son slugs en mayúsculas, incluido el de las
incidencias de ingesta (`TABLA_MAESTRA`).

## Regla de riesgo

Vive solo en `app/dominio/riesgo.py` y desaparece de `web`.

- **rojo** — GES vencido o a menos de `DIAS_ALERTA_GES` (5) de vencer; *o*
  `prioridad == 'Alta Prioridad Clínica'` con más de `DIAS_ESPERA_ALERTA` (90)
  días de espera
- **ámbar** — más de `DIAS_ESPERA_ALERTA` (90) días de espera sin ser prioridad
  alta; *o* más de `DIAS_SIN_MOVIMIENTO_ALERTA` (30) días sin movimiento
- **verde** — el resto

El rojo tiene prioridad sobre el ámbar, como hoy.

**El ámbar mira días de espera y no solo movimiento** porque, si mirara solo
movimiento, un caso crónico con actividad cosmética se escaparía por el hueco
entre ambos colores. Verificado contra las 500 filas: con el ámbar limitado a
movimiento, 16 episodios con más de 180 días de espera salían verdes — el peor
esperaba hace 397 días y se veía verde porque lo habían tocado hacía 21. Ese es
precisamente el paciente que la plataforma debe levantar.

Distribución resultante sobre las 500 filas: **376 rojo, 17 ámbar, 107 verde**,
y ningún episodio de más de 180 días en verde.

`alerta_vencimiento` de la maestra no se usa: viene en `'SI'` en 464 de 500
filas y la regla que la genera no está documentada.

Los umbrales son constantes nombradas, para poder ajustarlos sin buscar números
sueltos.

## Contrato de API

`api` debe extenderse; su contrato actual es más angosto que lo que `web`
dibuja.

| Endpoint | Cambio |
|---|---|
| `GET /pacientes`, `/pacientes/{id}` | `PacienteSalida` gana `edad_rango`, `telefono`, `comuna`, `region`, `sexo`; `rut` pasa a `str`, `prevision` a opcional |
| `GET /listas` | pasa de lista plana a `{especialidades: [{nombre, total, rojos}], items: [...]}` |
| `GET /propuestas?estado=` | **nuevo**; `/aprobaciones` lo necesita, con el orden del registro de auditoría |
| `POST /fuentes` | **nuevo**; `agregarFuente` no tiene contraparte |
| `GET /fuentes` | `FuenteSalida` gana `slug`, `etiqueta`, `detalle` e incidencias abiertas anidadas; `ultima_lectura` viaja como timestamp |
| `GET /pacientes/{id}` | `cobertura` gana `fecha`, `presente`, `porcentaje` y las columnas del catálogo |
| `GET /cola` | devuelve todos los episodios ordenados por riesgo, no solo los que tienen propuesta pendiente; `web` filtra en pantalla |
| `GET /metricas` | gana `trazabilidad_ok`. **No** gana `flujo_mensual`: el gráfico que lo consumiría queda en `PendienteDeDiseno` mientras no haya hitos de agendamiento ni egreso, y no se construye un endpoint para alimentar un componente que no se muestra |
| Todos | `EpisodioSalida` gana los campos clínicos, `estado_revision`, `origen_dato` y `dias_sin_movimiento` |

## Cambios en `web`

- `src/lib/dominio/tipos.ts` se realinea al contrato de la API.
- `src/lib/store/consultas.ts` y `mutaciones.ts` se reemplazan por
  `src/lib/api/cliente.ts`: fetch tipado que valida cada respuesta con zod. Un
  contrato que cruza dos lenguajes sin validación en el borde se rompe en
  silencio.
- Los route handlers de `src/app/api/` quedan como proxy delgado.
- `/cola` pasa a listar todos los episodios ordenados por riesgo, con filtro en
  pantalla, en vez de solo los que tienen propuesta pendiente. `ItemColaPendiente`
  deja de tener sentido como tipo. `/listas` conserva su papel propio: es la que
  agrupa por especialidad con sus totales y conteo de rojos.
- Los componentes que muestran `paciente.edad` pasan a mostrar `edadRango`, que
  es texto y no admite aritmética.
- Se eliminan `src/lib/dominio/riesgo.ts`, `cobertura.ts`, `cola.ts` y
  `episodio.ts`: ese cálculo pasa a `api`.
- `idDesdeNombre` se traslada a `api`, que es quien genera el slug al crear una
  fuente. `web` deja de derivarlo: dos generadores del mismo identificador en
  dos lenguajes divergen en el primer caso con acento.
- Se conservan `src/lib/dominio/rut.ts` y `src/lib/fecha.ts`: son presentación.
- `src/lib/data/seed.ts` deja de alimentar la aplicación y sobrevive como
  fábrica de fixtures para los tests de componentes.

## Pantallas que pierden dato

Con los datos reales varias cifras se aplanan, por la misma razón por la que se
aplanaba el riesgo: la maestra no reporta agendamiento ni egreso.

- `flujoMensual` — ingresos reales, agendamientos y egresos en cero
- `enEspera` = 500 — ningún episodio egresa, ninguno sale de la lista
- `fueraDePlazo` = 0 — sin casos GES
- `trazabilidadOk` ≈ 20–40% — como máximo 2 de 5 hitos por episodio

Esto es el vacío de trazabilidad que la plataforma existe para mostrar, pero un
gráfico con dos series en cero se lee como error, no como hallazgo.

**El gráfico de flujo y los KPI sin dato se reemplazan por el componente
`PendienteDeDiseno`** hasta que una fuente reporte esos hitos.

## Manejo de errores

**En la ingesta.** Una fila inválida —rut vacío, `fecha_ingreso_lista` nula,
`fecha_ultima_actualizacion` anterior al ingreso— no aborta el proceso: genera
una `Incidencia` con `fuente = 'TABLA_MAESTRA'` y el motivo, y la ingesta sigue.
Una carga que se cae entera por una fila mala esconde las otras 499.

**En la carga.** `cargar-maestra` trunca y recarga dentro de una transacción:
staging es un espejo del archivo, no un acumulado.

**En la normalización.** Upsert por clave natural — `paciente` por
`rut_paciente`, `episodio` por `clave_maestra`, `hito` por
`(episodio, tipo, fuente)`. Correrla dos veces no duplica nada, que es lo que
permite re-normalizar cuando el mapeo cambie.

La clave del episodio es la del staging y **no** incluye la `especialidad`
recortada. Si dependiera de un campo derivado, cambiar el recorte del sufijo
—algo que este documento anticipa— haría que el upsert dejara de reconocer los
episodios existentes y los duplicara, que es exactamente lo que la idempotencia
debe evitar.

**Entre `web` y `api`.** Si `api` no responde, los route handlers devuelven 502
con el formato de error uniforme que ya usan. Si la respuesta no valida contra
el esquema zod, 502 también: un contrato roto no se propaga a la pantalla.

## Pruebas

**En `api`:**

- El normalizador como función pura —fila entra, entidades salen— con los casos
  que el dato real obliga: fila completa; `prevision` nula; especialidad sin el
  sufijo del establecimiento; `estado_revision = PENDIENTE`, que no debe
  producir hito de priorización; fila inválida, que debe producir incidencia y
  no excepción.
- Idempotencia: correr la ingesta dos veces y contar filas. Un caso específico
  debe **recargar el staging entremedio**, para fijar que `episodio` sigue
  enlazado a su fila cruda aunque los `row_id` se hayan reasignado.
- La regla de riesgo contra el umbral de 90 y cada valor de `prioridad`,
  incluido el caso que motivó el ámbar por espera: prioridad mediana, espera
  larga, movimiento reciente → ámbar, no verde.
- Los esquemas Pydantic nuevos y extendidos.

**En `web`:**

- El cliente de API con `fetch` simulado, incluyendo respuesta que no valida
  contra el esquema zod.
- Los tests de componentes siguen con fixtures del seed.
- Los tests de `dominio/riesgo`, `cobertura`, `cola` y `episodio` se eliminan
  junto con el código que prueban; su cobertura se traslada a `api`, donde
  varios equivalentes ya existen.

**End to end.** Playwright corre contra `api` real: levanta el Postgres de
Docker, corre las migraciones, carga un subconjunto de la maestra y arranca
`api` + `web`. Es más lento y exige Docker, pero verifica lo único verdaderamente
nuevo: que los dos lenguajes hablen el mismo contrato.

## Fuera de alcance

- Unificar el catálogo de especialidades (56 valores con ortografía dispar).
- Traducir los códigos de `sexo` y `prevision` a etiquetas.
- Conectar fuentes que reporten agendamiento, atención y egreso.
- Autenticación y autorización, que siguen ausentes en ambos repos.
- El priorizador de interconsultas por sospecha de cáncer. Su spec
  (`2026-08-05-priorizacion-interconsultas-cancer-design.md`) se escribió contra
  el store en memoria que este documento elimina, y se reescribe sobre la API
  una vez implementado este. La cabecera de ese documento lista los siete puntos
  a resolver.
