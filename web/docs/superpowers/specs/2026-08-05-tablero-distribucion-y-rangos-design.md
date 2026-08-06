# Distribución por especialidad y filtro por rango de espera

Fecha: 2026-08-05

## Propósito

Acercar el tablero a la maqueta `dashboard de prioridad de pacientes`, tomando
solo lo que los datos actuales sostienen.

El tablero ya desagrega la espera por prioridad y filtra por especialidad. Lo
que falta para leer la disparidad entre especialidades de un vistazo es verla
dibujada, poder acotar la lista a las esperas largas, y que la misma espera no
se escriba de dos formas distintas en la misma pantalla.

## Alcance

Tres cambios:

1. **Distribución por especialidad** — gráfico de barras horizontales.
2. **Filtro por rango de espera** — acota la lista a esperas largas.
3. **Días → años en la tabla** — unificar con el resto de la pantalla.

### Fuera de alcance, y por qué

Dos elementos de la maqueta se omiten deliberadamente. No es recorte de
esfuerzo: construirlos afirmaría algo que el sistema no puede sostener.

- **Tendencia de tiempo de espera máximo.** Exige una serie histórica de espera
  máxima por período que el sistema no guarda: hoy solo existe el estado
  actual. Dibujarla obligaría a inventar una segunda serie de demostración,
  además de la del flujo mensual, y dos gráficos ficticios en un mismo tablero
  ya no se leen como ilustración sino como datos.
- **Acciones de contacto por fila** (correo, WhatsApp, teléfono, eliminar). Son
  mutaciones sobre datos de pacientes. Las mutaciones de la aplicación ya
  fallan en producción —solo funcionan las del Priorizador, que tienen ruta
  local—, así que serían botones que no hacen nada. Un botón de WhatsApp
  inerte en una ficha clínica es peor que su ausencia: promete un canal que no
  existe.

Ambas omisiones se anotan **en el propio tablero**, no solo aquí: quien mire la
pantalla junto a la maqueta debe entender por qué falta lo que falta.

También queda fuera el **score numérico de prioridad** (`96 (crítico)` en la
maqueta). La prioridad de la lista de espera es cualitativa por construcción
—se deriva de plazo GES y tiempo sin movimiento, no de un modelo— y ponerle un
número le daría una precisión que no tiene. El score numérico existe donde sí
hay modelo: en el Priorizador.

## Decisiones de diseño

| Decisión | Elección |
| --- | --- |
| Orientación del gráfico | Barras horizontales |
| Color de las barras | Los tres del semáforo, segmentando por prioridad |
| Forma del filtro de rango | Chips, como los de especialidad y bitácora |
| Combinación de filtros | Especialidad y rango se combinan; ambos en `searchParams` |
| Unidad de la espera | `esperaLegible`: días bajo el año, años sobre él |
| Especialidad activa | Su barra se destaca; el resto se atenúa |

**Barras horizontales y no verticales.** Los nombres de especialidad son largos
—«Cirugía Vascular», «Broncopulmonar»—; la maqueta los rota 45° y quedan
apenas legibles. En horizontal la etiqueta se lee sin girar la cabeza.

**Se reutiliza el semáforo.** Prioridad *es* un estado, así que usar la paleta
de estado es su propósito, no una desviación. Segmentar cada barra por prioridad
—en vez de una barra plana por especialidad— responde la pregunta que el
tablero existe para responder: no solo cuántos esperan en cada especialidad,
sino cuántos de ellos están en rojo.

**El nivel no viaja solo en el color.** Cada segmento lleva su cifra, y hay
leyenda con las tres etiquetas.

**La barra de la especialidad activa se destaca y las demás se atenúan.** Sin
eso, seleccionar una especialidad cambia la tabla y los indicadores mientras el
gráfico se queda idéntico, sin ninguna señal de por qué: se lee como que el
filtro no funcionó. La atenuación es el único acuse de recibo que el gráfico
puede dar sin dejar de cumplir su trabajo, que es comparar unas especialidades
con otras. El nombre de la barra activa además queda en negrita, para que la
selección no dependa solo de la opacidad.

## Arquitectura

### Dominio (`src/lib/dominio/espera.ts`)

El módulo ya existe y ya calcula el resumen por especialidad. Se le agrega una
sola función pura:

```ts
export type RangoEspera = "todos" | "sobre-1-anio" | "sobre-2-anios" | "sobre-5-anios";

/** Días mínimos de espera que exige cada rango. `todos` no exige ninguno. */
export const MINIMO_DEL_RANGO: Record<RangoEspera, number>;

export function filtrarPorRango<T extends { diasEspera: number }>(
  episodios: T[],
  rango: RangoEspera,
): T[];
```

Es genérica en `T` para que sirva tanto al `Episodio` del contrato como a
cualquier forma que traiga `diasEspera`, igual que hace el resto del módulo.

### Presentación (`src/components/distribucion-especialidad.tsx`)

Componente nuevo. Recibe `filas: ResumenEspecialidadEspera[]` por props y no
consulta nada: toda la lógica está en el dominio, así que se prueba en
aislamiento pasándole filas construidas a mano.

Dibuja SVG inline —sin librería, como `FlujoMensual`— con una barra por
especialidad, segmentada en alta / media / baja. La escala la fija la
especialidad con más episodios. Separación de 2px del color de la superficie
entre segmentos, para que dos colores contiguos no se lean como una masa.

### Tablero (`src/app/page.tsx`)

Gana el parámetro `rango` junto al de `especialidad`. El orden importa:

1. Se calcula `resumenPorEspecialidad` sobre **todos** los episodios, para que
   los chips de especialidad no cambien al filtrar.
2. Se aplica el filtro de especialidad.
3. Se aplica el filtro de rango.
4. Sobre ese resultado se calculan el desglose por prioridad y la tabla.

El gráfico se alimenta del paso 1: muestra siempre la red completa, porque su
trabajo es comparar especialidades entre sí. Filtrar el gráfico por la
especialidad seleccionada lo dejaría con una sola barra y sin nada que comparar.

**Los filtros activos se nombran en el subtítulo, los dos.** Bajo un rango, el
indicador «En espera» deja de contar a los que esperan y pasa a contar a los que
esperan más de ese tiempo, mientras el rótulo sigue diciendo «En espera». En una
plataforma de listas de espera clínicas un número que dice una cosa y significa
otra es el error que no se puede cometer: el subtítulo debe leerse como
«Urología · más de 2 años · 3 episodios en espera», de modo que ningún indicador
quede sin contexto. El subtítulo ya nombra la especialidad; el rango se suma con
el mismo tratamiento.

### Tabla (`src/components/fila-episodio.tsx`)

La celda de espera pasa a `esperaLegible(item.diasEspera)`.

## Errores

Un valor desconocido en `rango` se ignora y se trata como `todos`, igual que
hoy se ignora una especialidad desconocida. Un filtro mal escrito en la URL no
debe vaciar el tablero: eso se lee como «no hay pacientes», que es lo contrario
de lo que pasa.

**Estado vacío.** Si la combinación de filtros no deja ningún episodio, la
tabla lo dice con palabras y ofrece volver a la vista sin filtros. Es trabajo
nuevo: hoy el tablero no tiene ese estado porque nunca lo necesitó —sin filtros
siempre hay episodios—, pero «Cirugía Vascular» con «más de 5 años» lo produce
de inmediato. Una tabla con encabezados y ninguna fila se lee como un fallo de
carga, no como una respuesta.

## Verificación

- `filtrarPorRango`: los límites son inclusivos hacia arriba —«más de 1 año» es
  `> 365`, no `>= 365`— y `todos` no descarta nada.
- El gráfico: una especialidad por barra, los segmentos suman el total de la
  fila, y las cifras aparecen como texto además del color.
- El tablero: los chips de especialidad no cambian al aplicar un rango; el
  desglose por prioridad sí; un rango desconocido se comporta como `todos`.
- La tabla: una espera de 2.190 días se lee «6 años», la misma cifra que el
  chip de su especialidad.
- Con una especialidad activa, su barra se distingue de las demás por algo que
  no sea solo la opacidad.
- Con filtros que no dejan episodios, la tabla muestra su estado vacío y el
  camino de vuelta.
- Con un rango activo, el subtítulo lo nombra: ningún indicador queda sin decir
  sobre qué población está contando.

## Riesgos conocidos

- **`fila-episodio.test.tsx` fija esperas en días.** Cambiar la unidad rompe
  esas aserciones; hay que actualizarlas, no silenciarlas.
- **El seed tiene doce episodios.** Con tan pocos, el gráfico se ve escaso y
  varias especialidades tienen un solo caso. Es limitación del dato de
  demostración, no del diseño; no se agranda el seed en este trabajo porque
  movería conteos que muchas pruebas fijan.
- **Todo esto se construye sobre el store en memoria**, que las fases 3 y 4 de
  la migración a Next reescriben sobre repositorios Drizzle. El dominio
  (`espera.ts`) sobrevive sin cambios; lo que se reescribe es de dónde salen
  los episodios.

## Referencias

- Maqueta: «Dashboard de prioridad de pacientes · Consulta de especialidad».
- `src/lib/dominio/espera.ts` — el resumen por especialidad y `esperaLegible`.
- `src/components/flujo-mensual.tsx` — el patrón de SVG inline sin librería.
