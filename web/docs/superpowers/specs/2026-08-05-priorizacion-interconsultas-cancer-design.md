# Priorización de interconsultas por sospecha de cáncer

Fecha: 2026-08-05

> **Vigente. Decisiones tomadas el 2026-08-05.** Este documento ya no espera una
> reescritura: se implementa como está, sobre el store en memoria, con una sola
> enmienda.
>
> - **Punto 1 — store en memoria:** se mantiene. La migración a Next va en la
>   fase 1 de 6, y sus fases 3 y 4 reescribirán esta capa sobre repositorios
>   Drizzle. Se acepta ese costo a cambio de tener la pantalla funcionando ahora.
> - **Punto 3 — `Riesgo` con dos significados:** se resuelve reutilizando
>   `Riesgo`, como este documento ya proponía. Se acepta que el rojo signifique
>   «mucha espera» en una pantalla y «alta probabilidad de cáncer» en otra, a
>   cambio de no introducir un tercer vocabulario de severidad.
> - **Punto 6 — dos poblaciones:** se resuelve a favor del catálogo existente,
>   con nombre y RUT. La anonimización del prototipo se descarta y el panel
>   conserva el bloque de laboratorio.
> - **Punto 7 — GES:** *enmienda.* El episodio que nace al aceptar **no lleva
>   plazo GES**; se crea como episodio común y el plazo se asigna después. Este
>   documento lo hacía nacer GES con plazo. El motivo del cambio es no inventar
>   un dato normativo que hoy no tiene origen en la tabla maestra.
> - **Puntos 2, 4 y 5** dejaron de aplicar: el backend vuelve a TypeScript dentro
>   de `web`, así que `prioridad.ts` se queda en `lib/dominio/` y lo que
>   reemplaza a `consultas.ts` y `mutaciones.ts` son repositorios en proceso, no
>   endpoints.
>
> Lo que sigue es el diseño original. Los siete puntos abiertos se conservan como
> registro de qué se decidió y por qué:
>
> 1. **Store en memoria.** El «Fuera de alcance» de este documento dice que el
>    store sigue en memoria. Deja de ser cierto.
> 2. **`consultas.ts` y `mutaciones.ts`** desaparecen; sus cinco consultas y
>    `revisarInterconsulta` pasan a endpoints.
> 3. **`Riesgo` con dos significados.** `nivelPrioridad` reutiliza el tipo
>    `Riesgo` para la probabilidad del modelo, mientras `clasificarRiesgo` lo usa
>    para espera y plazo GES. Con ambos vivos, un chip rojo significa dos cosas
>    distintas en dos pantallas. Hay que separar los vocabularios o unificarlos a
>    conciencia.
> 4. **`/aprobaciones`.** Aquí es bitácora de dos orígenes; en el otro spec se
>    alimenta de `GET /propuestas?estado=`. La bitácora necesita endpoint propio.
> 5. **`prioridad.ts`** es dominio nuevo en TypeScript, justo lo que el otro spec
>    saca de `web`. Pasa a `app/dominio/`.
> 6. **Dos poblaciones de pacientes.** Este spec asume RUT real, edad exacta y
>    laboratorio; la maestra entrega token anonimizado, tramo etario y ningún
>    laboratorio. Definir si conviven o si las interconsultas se derivan de la
>    maestra.
> 7. **GES y `prioridad`.** Aquí el episodio nace GES con plazo; en el otro spec
>    `plazo_ges_dias` no tiene origen y la regla de riesgo incorpora `prioridad`,
>    que un episodio nacido de interconsulta no tendría. Definir el default.
>
> **Actualización.** El backend ya no va a ser FastAPI:
> `2026-08-05-migrar-api-a-nextjs-design.md` lo porta a TypeScript dentro de
> `web` y elimina `api/`. Esto cambia dos de los siete puntos y no toca los otros
> cinco:
>
> - **El punto 5 se cae y se invierte.** `prioridad.ts` ya no tiene que emigrar a
>   Python: el dominio vuelve a ser TypeScript y su lugar es `lib/dominio/`,
>   justo donde este plan lo pone. Lo que sí sigue en pie es que sea un módulo
>   puro con la fecha inyectada.
> - **El punto 2 se ablanda.** `consultas.ts` y `mutaciones.ts` igual
>   desaparecen, pero lo que las reemplaza son repositorios que los Server
>   Components llaman en proceso, no endpoints con un salto de red. Solo necesita
>   endpoint lo que consuma el navegador.
>
> Los puntos 1, 3, 4, 6 y 7 siguen abiertos tal como están escritos: son
> decisiones de producto y de modelo, no de arquitectura.
>
> **Orden:** la reescritura de este spec va después de la migración a Next.
> Escribirlo antes es escribir contra un backend que está cambiando de lenguaje.

## Propósito

Incorporar a la plataforma una pantalla de priorización de interconsultas por
sospecha de cáncer: un modelo puntúa cada derivación, y un médico contralor
acepta, rechaza o escala esa recomendación antes de que el caso entre a la
lista de espera.

El punto de partida es el prototipo estático
`cancer-referral-prioritization-system.html`, que se porta a componentes React
sobre el dominio existente. No se aloja el HTML: se reconstruye.

La pantalla **complementa** al Agente Contralor, no lo reemplaza. El Contralor
sigue levantando alertas sobre episodios que ya están en espera; el Priorizador
actúa antes, sobre lo que todavía no entra.

## Decisiones de diseño

| Decisión | Elección |
| --- | --- |
| Forma de integración | Sección nativa: componentes React, dominio propio, tests |
| Relación con el dominio | Interconsulta ligada a `Paciente` y, al aceptarse, a `Episodio` |
| Alcance del prototipo | Todo: cola, panel, decisión, SHAP, métricas, drift, reentrenamiento |
| Auditoría | Bitácora unificada: propuestas e interconsultas en un solo registro |
| Consecuencia de aceptar | Crea el episodio; el seed además trae historia previa |
| Ubicación | `/agentes/priorizador`, etiquetado «Priorización» en el sidebar |

## Dominio

### Tipos nuevos (`src/lib/dominio/tipos.ts`)

```ts
export type DecisionInterconsulta = "aceptada" | "rechazada" | "escalada";
export type EstadoInterconsulta = "pendiente" | "revisada";
export type Urgencia = "urgente" | "semi-urgente" | "no-urgente";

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
  /** Especialidad, establecimiento y plazo del episodio que se creará al aceptar. */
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

/** Propiedades del modelo, no de su uso. Los contadores no viven aquí. */
export interface MetricasModelo {
  aucRoc: number;
  sensibilidad: number;
  especificidad: number;
  ultimoReentrenamiento: string;
  proximoReentrenamiento: string;
}

/** Tasa de rechazo médico sobre la cual se sospecha desviación del modelo. */
export const UMBRAL_DESVIACION = 0.2;
```

`especialidad`, `establecimiento` y `plazoGesDias` viven en la interconsulta
porque sin ellos no se puede construir un `Episodio` válido al aceptarla.

### Lógica pura (`src/lib/dominio/prioridad.ts`)

- `nivelPrioridad(probabilidad): Riesgo` — mapea el puntaje al tipo `Riesgo`
  que ya existe: `> 0,6` rojo, `> 0,4` ámbar, resto verde. Se reutiliza el tipo
  en lugar de introducir un tercer vocabulario de severidad.
- `contarDecisiones(interconsultas)` — aceptadas, rechazadas, escaladas y total
  revisado.
- `tasaRechazo(interconsultas)` — rechazadas sobre revisadas. Devuelve `0`
  cuando no hay revisadas, para no dividir por cero.
- `hayDesviacion(tasa)` — `tasa > UMBRAL_DESVIACION`.

**Los contadores se derivan, no se guardan.** En el prototipo el objeto
`retroalimentacion` arrancaba en 127 casos sin relación con los tres visibles,
de modo que la tasa se movía sobre una base inventada. Aquí todo se calcula
desde las interconsultas revisadas del store. Lo único constante es
`MetricasModelo`.

### Pacientes

Se reutiliza el catálogo existente, con nombre completo y RUT. La
anonimización del prototipo (`J.M., 58 años`) era un artefacto de no tener
pacientes reales y se descarta.

## Bitácora unificada

### Tipo

```ts
export type OrigenAuditoria = "propuesta" | "interconsulta";

export interface RegistroAuditoria {
  id: string;
  fecha: string;
  origen: OrigenAuditoria;
  /** Id de la propuesta o de la interconsulta que originó el registro. */
  referenciaId: string;
  accion: string;
  autor: string;
  detalle: string;
}
```

Vive en `store.auditoria`. Se escribe desde un único punto interno en
`mutaciones.ts`, por el que pasan tanto `resolverPropuesta` como
`revisarInterconsulta`. `crearSeed` genera los registros de las propuestas que
nacen resueltas, para que la página no aparezca vacía respecto de lo que la app
ya muestra hoy.

### Página `/aprobaciones`

Pasa a listar `RegistroAuditoria` ordenada por fecha descendente, con filtro por
origen: todo, propuestas, interconsultas.

El registro aporta lo común —cuándo, quién, qué—, y el renderizado de cada fila
despacha por origen a un componente que lee el objeto referenciado. Así la fila
de propuesta conserva sus columnas de acción propuesta contra acción aprobada y
el chip *modificada por una persona*, que se perderían si todo se aplanara a un
campo de texto. El tipo compartido se queda solo con lo que de verdad es común.

## Mutaciones y API

### `revisarInterconsulta(id, { decision, justificacion })`

En `src/lib/store/mutaciones.ts`. Devuelve `null` si la interconsulta no existe
o si ya fue revisada, misma convención que `resolverPropuesta`, que la ruta
traduce a 404 y 409 respectivamente.

Efectos:

1. Marca `estado: "revisada"` y guarda decisión, fecha de revisión y
   justificación.
2. Al **aceptar**, crea el episodio: entra a la lista de espera con su hito de
   `derivacion` fechado y la interconsulta como respaldo, y queda ligado por
   `episodioId` en ambos sentidos. El episodio nace **GES**, con
   `plazoGesDias` tomado de la interconsulta: una sospecha de cáncer tiene plazo
   garantizado, así que el caso cae de inmediato bajo `clasificarRiesgo` y
   empieza a contar contra su plazo.
3. Al **rechazar**, la interconsulta queda cerrada sin episodio.
4. Al **escalar**, queda revisada y marcada para segunda opinión, sin episodio.
5. En los tres casos escribe su registro en la bitácora.

La fecha se toma de `store.creadoEn`, como hace hoy `resolverPropuesta`.

### Rutas

- `PATCH /api/interconsultas/[id]` — cuerpo validado con un esquema Zod nuevo en
  `src/lib/api/esquemas.ts`: `decision` como enum de los tres valores y
  `justificacion` opcional con largo acotado.
- `GET /api/interconsultas` — la cola.

El cliente sigue el patrón de `BotonResolver`: `fetch` más `router.refresh()`,
con el error en un elemento `role="alert"`.

### Consultas (`src/lib/store/consultas.ts`)

- `obtenerInterconsultas()` — pendientes primero, luego por puntaje descendente.
- `obtenerInterconsulta(id)` — con su paciente y, si existe, su episodio.
- `obtenerMetricasModelo()` — métricas fijas más contadores derivados y tasa de
  rechazo.
- `obtenerBitacora(origen?)`.
- `obtenerResumenNavegacion()` suma un campo con las interconsultas pendientes,
  para la cifra del sidebar.

## Seed

`DatosSeed` incorpora `interconsultas` y `auditoria`, con días relativos a *hoy*
como el resto del seed.

- Doce interconsultas históricas, ya revisadas y ligadas por `episodioId` a
  episodios existentes, de modo que las fichas de paciente muestren el puntaje y
  la decisión previa desde el primer render. De esas doce: ocho aceptadas, dos
  rechazadas y dos escaladas.
- Cuatro pendientes: las tres del prototipo (hematuria persistente, tos seca en
  no fumador, baja de peso con antecedente tabáquico) más una cuarta de puntaje
  bajo, para que la cola no sea toda roja.

Esa proporción deja la tasa de rechazo en 2/12, es decir 16,7%, **justo bajo el
umbral del 20%**: la alerta de desviación no aparece al abrir la app, y al
rechazar una recomendación en pantalla la tasa pasa a 3/13, o sea 23,1%, y la
alerta aparece. El umbral queda demostrable en vez de decorativo, y los tests
fijan ese comportamiento.

## Pantallas

### `/agentes/priorizador`

Cola de interconsultas ordenadas por puntaje descendente, con las pendientes
primero. Columna lateral con las métricas del modelo. La alerta de desviación,
cuando corresponde, va sobre todo lo demás.

### `/agentes/priorizador/[id]`

Panel de revisión: datos del paciente y laboratorio, presentación clínica,
predicción con sus diagnósticos probables, factores SHAP, y el bloque de
decisión —o el resumen de la decisión ya tomada, si la interconsulta está
revisada.

En el prototipo el panel aparecía bajo la cola al hacer clic en un `div` con
`role="button"` y su propio manejador de teclado. Aquí cada caso tiene URL
propia y se navega con `Link`: la revisión queda enlazable y compartible, y la
accesibilidad sale del elemento correcto en vez de reconstruirse a mano.

### Navegación

Enlace nuevo en el grupo «Agentes» del sidebar, etiquetado **Priorización**,
con la cifra de interconsultas pendientes.

## Componentes

Nuevos en `src/components/`, todos construidos sobre los primitivos existentes
(`Tarjeta`, `Chip`, `Boton`, `Tabla`, `Semaforo`):

- `fila-interconsulta` — la tarjeta de la cola.
- `panel-modelo` — AUC-ROC, sensibilidad, especificidad, casos revisados, tasa
  de rechazo, contadores de decisiones y fechas de reentrenamiento.
- `alerta-desviacion`.
- `factores-shap`.
- `formulario-revision` — el único componente cliente: textarea de justificación
  y los tres botones.
- `bitacora-auditoria`, con sus dos filas por origen.

Se agrega `src/lib/numero.ts` con `porcentaje` y `decimal` sobre
`Intl.NumberFormat("es-CL")`. El prototipo hacía `.replace('.', ',')`, que
produce un resultado incorrecto en cuanto aparece un separador de miles.

## Estética y accesibilidad

Se adopta la identidad visual de la app, no la del prototipo. Se descartan el
azul institucional, la banda del Ministerio con el escudo y el chip de
prototipo: la app ya tiene su propio marco y su paleta papel/tinta. Los tres
niveles de puntaje reutilizan rojo, ámbar y verde, que en esta app ya
significan algo. Se conservan la nota de uso responsable y las citas del pie,
porque son contenido y no decoración.

Siguiendo el principio que la app ya sostiene de no dejar información solo en el
color:

- El nivel de prioridad lleva etiqueta textual además del color.
- Los factores SHAP muestran signo explícito y barras que crecen desde un eje
  central hacia lados opuestos, en vez de distinguirse solo por rojo contra
  azul.
- La alerta de desviación va con `role="alert"`.

## Verificación

**Vitest**

- `prioridad.ts`: umbrales de nivel, contadores, tasa de rechazo con cero
  revisadas, detección de desviación.
- `revisarInterconsulta`: las tres decisiones, revisión doble rechazada,
  creación y ligado del episodio al aceptar, escritura en la bitácora.
- Seed: la tasa de rechazo arranca bajo el umbral y lo cruza al rechazar una
  interconsulta.
- Consultas: orden de la cola, métricas derivadas, filtro de la bitácora.
- Componentes nuevos, incluido el canal no cromático de los factores SHAP.

**Rutas**: 200, 400 con cuerpo inválido, 404 con id inexistente, 409 con
interconsulta ya revisada.

**Playwright**: abrir la cola, entrar a un caso pendiente, aceptar la
recomendación, y comprobar que el episodio aparece en la lista de espera y la
decisión en la bitácora.

## Fuera de alcance

- Conectar el modelo a un servicio real de inferencia. Los puntajes y los
  factores SHAP son datos del seed.
- Disparar un reentrenamiento. Las fechas son informativas.
- Persistencia: el store sigue viviendo en memoria, como el resto de la app.
