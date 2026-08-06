# Reconciliación entre el contrato web-api y la tabla maestra

Fecha: 2026-08-05
Estado: aplicado por completo (`e1b0978` aplica las enmiendas a los dos planes;
ambos planes están ejecutados e integrados)

Addendum normativo sobre dos specs aprobados que se contradicen:

- `api/docs/superpowers/specs/2026-08-05-contrato-web-api-design.md` (el contrato)
- `web/docs/superpowers/specs/2026-08-05-modelos-tabla-maestra-design.md` (la maestra)

Ambos tocan `app/db/modelos.py` y `app/api/esquemas.py`, y ambos tienen plan escrito.
Este documento resuelve punto por punto qué gana y por qué, para que los dos planes
se puedan ejecutar en secuencia sin pisarse.

## Principio de resolución

Cuando el desacuerdo es sobre **la forma del contrato** —nombres, envoltorios,
nulabilidad, qué endpoint devuelve qué— manda el contrato: fue escrito para eso y
tiene prueba de conformidad que lo sostiene.

Cuando el desacuerdo es sobre **qué dice el dato real**, manda la maestra: el contrato
se escribió comparando dos prototipos entre sí, antes de que existiera una fuente de
producción. Un contrato que promete un campo que la fuente no entrega es una promesa
que se rompe en la primera carga.

## Orden de ejecución

1. El plan del contrato (`2026-08-05-contrato-web-api.md`), con las enmiendas de este
   documento.
2. El plan de modelo e ingesta (`2026-08-05-maestra-modelo-e-ingesta.md`), con las
   suyas.
3. Los planes pendientes: endpoints sobre datos reales, y la migración de `web`.

El contrato va primero porque fija la forma en la que la ingesta tiene que encajar.
Invertirlo obliga a migrar dos veces las mismas columnas.

## Resoluciones

### 1. Identidad de fuente en `hito` e `incidencia` — reconciliado

| Spec | Qué pide |
|---|---|
| Contrato | `incidencia.fuente_id` como FK a `fuente.id` (UUID), en vez del nombre |
| Maestra | `Hito.fuente` e `Incidencia.fuente` referencian el **slug** |

Los dos atacan el mismo defecto —hoy la referencia es el nombre libre, y renombrar una
fuente huerfaniza lo que respalda— y difieren solo en el reemplazo.

**Resolución: las dos cosas, en capas distintas.** `fuente` tiene `id` UUID como llave
primaria y `slug` único como identidad estable. Las columnas de referencia de `hito` e
`incidencia` son `fuente_id` UUID con FK real, que es lo que da integridad referencial
y lo que pide el contrato. El JSON publica `fuenteSlug` junto a `fuenteId`, porque un
UUID no le dice nada a quien lee una respuesta y el slug es lo que aparece en la
matriz de trazabilidad.

La maestra ya aceptaba el UUID —dice «el `UUID` se conserva como llave primaria
interna»—, así que la concesión es menor de lo que parece: solo cambia qué guarda la
columna de referencia.

Consecuencia para la ingesta: resuelve slug → id una vez, al registrar el catálogo, y
reusa ese mapa para las 500 filas. La clave de upsert del hito pasa a ser
`(episodio_id, tipo, fuente_id)`.

### 2. `hito.fecha` nulable — gana el contrato, sin costo para la maestra

No era contradicción. El contrato la hace nulable porque `null` significa «el hito aún
no ocurrió», que es lo que vuelve visible un vacío de trazabilidad. La maestra nunca
crea hitos sin fecha, y una columna nulable no la obliga a crearlos.

**Resolución: nulable.** La maestra conserva su regla de no inventar hitos:
agendamiento, atención y egreso quedan **ausentes**, no presentes con fecha nula.

### 3. Nombres del payload — gana el contrato, sin costo para la maestra

Tampoco era contradicción. El contrato publica camelCase con
`alias_generator=to_camel` sobre la config base de Pydantic; los nombres Python siguen
en snake_case. La tabla de la maestra («`PacienteSalida` gana `edad_rango`») habla de
campos Python, que el alias publica como `edadRango`.

**Resolución: camelCase en el JSON, snake_case en Python.** Ninguna enmienda a la
maestra más allá de leer su tabla como nombres Python.

### 4. `hito.observacion`, `fuente.etiqueta`, `fuente.detalle` — mismo cambio, dos veces

Los dos planes agregan las tres columnas.

**Resolución: las agrega el plan del contrato**, que va primero. El plan de la maestra
las quita de su Tarea 1 y da por hechas.

### 5. `paciente.edad` — gana la maestra

| Spec | Qué dice |
|---|---|
| Contrato | «`nombre`, `edad`, `prevision`: sin cambio — coinciden» |
| Maestra | `edad: int` pasa a `edad_rango: str`; `prevision` pasa a nulable |

El contrato comparó los dos prototipos, que coincidían en tener `edad` entera. La
maestra entrega tramo (`'70-79'`) y 98 previsiones nulas de 500.

**Resolución: `edadRango: string` y `prevision: string | null`.** El contrato se
enmienda. Una edad entera que la fuente no entrega no se puede publicar, y derivarla
del tramo sería inventar precisión que el dato no tiene.

### 6. `rut` canónico — gana la maestra

| Spec | Qué dice |
|---|---|
| Contrato | `string` canónico `"12345678-9"`, sin puntos, DV en mayúscula |
| Maestra | `'ANON-0000001'`, token no numérico |

**Resolución: `rut` es un string opaco.** Se normaliza al formato canónico cuando es
un RUT chileno válido y se publica tal cual cuando no lo es. Es exactamente la rama
que la maestra ya define para `formatearRut`, subida al contrato.

La razón que el contrato da para su forma canónica —«hace indetectable un RUT mal
capturado»— se conserva para los RUT reales y no aplica a un token anonimizado, que no
tiene dígito verificador que validar.

### 7. `GET /cola` — gana el contrato, con una consecuencia declarada

| Spec | Qué pide |
|---|---|
| Contrato | Solo episodios con al menos una propuesta pendiente: `/cola` es la cola de trabajo, no el catálogo |
| Maestra | Todos los episodios ordenados por riesgo; `web` filtra en pantalla |

**Resolución: `/cola` es la cola de trabajo.** La distinción del contrato es correcta
y `/listas` existe justamente para ver todo.

Consecuencia que hay que declarar: con la maestra recién cargada no hay ninguna
propuesta, así que `/cola` responde vacío hasta que un agente corra. La pantalla de
cola de `web` debe decir que no hay trabajo pendiente y enlazar a `/listas`, no
aparentar que no hay pacientes esperando. Va como requisito del plan de `web`.

### 8. `flujoMensual` — se define, no se implementa todavía

| Spec | Qué dice |
|---|---|
| Contrato | `GET /metricas` incluye `flujoMensual: PuntoFlujo[]`, ventana de doce meses |
| Maestra | No se construye el endpoint: el gráfico queda en `PendienteDeDiseno` mientras no haya hitos de agendamiento ni egreso |

**Resolución: el contrato conserva la definición; la implementación queda fuera de
vigencia.** La sección 9 del contrato —«Estado de cumplimiento y fuera de alcance»— la
lista como definida y no vigente, y la prueba de conformidad la excluye.

Definirla sin implementarla tiene valor: cuando aparezca una fuente que reporte esos
hitos, la forma ya está acordada. Implementarla ahora produciría un gráfico de tres
series en cero, que se lee como error y no como hallazgo.

### 9. `sinMovimiento` y la regla de riesgo — compatible, con una precisión

El contrato define `sinMovimiento` como **todo** episodio con más de 30 días sin
movimiento, sea rojo o ámbar, porque el KPI mide estancamiento y no semáforo. La
maestra agrega a la regla de riesgo el umbral de 90 días de espera.

**Resolución: ambas.** No se tocan: una define un KPI y la otra un semáforo. La
precisión que hay que escribir es que `sinMovimiento` deja de derivarse de
`clasificar_riesgo(...) == "ambar"` —como hace hoy `api`— y pasa a contarse
directamente sobre los días sin movimiento. Con la regla nueva esa derivación habría
quedado doblemente mal: un episodio estancado y además de alta prioridad con espera
larga se clasifica rojo y desaparecía del recuento.

## Enmiendas por documento

**Al plan del contrato (`2026-08-05-contrato-web-api.md`):**

- Tarea 3: agregar `slug` único a `fuente`; `hito.fuente` pasa a `fuente_id` UUID con
  FK, igual que `incidencia`; la restricción única del hito es
  `(episodio_id, tipo, fuente_id)`.
- Tarea 4 u 8, donde se defina `Hito`: publicar `fuenteSlug` junto a `fuenteId`.
- Tarea 8: `rut` es string opaco con normalización condicional, no canónico
  obligatorio.
- Donde se defina `PacienteSalida`: `edadRango: string`, `prevision: string | null`.
- Tarea 6: `sinMovimiento` se cuenta sobre días sin movimiento, no sobre el semáforo;
  `flujoMensual` queda definido y fuera de vigencia.

**Al plan de la maestra (`2026-08-05-maestra-modelo-e-ingesta.md`):**

- Tarea 1: quitar `observacion`, `etiqueta` y `detalle` —las agrega el contrato— y
  quitar `slug` si el contrato ya lo agregó. Mantener los campos de `paciente` y
  `episodio`, que son suyos.
- Tarea 1: `hito.fecha` queda nulable por el contrato; la ingesta sigue sin crear
  hitos sin fecha.
- Tareas 6, 7 y 8: el hito se escribe con `fuente_id`, resuelto desde el slug con el
  mapa del catálogo. La clave de upsert es `(episodio_id, tipo, fuente_id)`.
- Tarea 8: `registrar_catalogo_fuentes` devuelve el mapa `slug -> id` que la ingesta
  usa para las 500 filas.
- Tarea 9: el test que verifica el reparto de hitos por fuente compara slugs
  resolviendo el id, no la columna directa.

## Lo que este documento no decide

- El orden interno de las tareas dentro de cada plan.
- La migración de `web`, que depende de los dos anteriores y se planifica después.
- El priorizador de interconsultas, que sigue en espera de reescritura sobre la API.
