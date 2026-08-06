# Reemplazar GES por umbrales de espera

Fecha: 2026-08-05

> **No ejecutado.** La decisión está tomada; la implementación no empezó. Toca
> 33 archivos y necesita su propio plan y su propia sesión.

## Propósito

Sacar el GES del sistema y poner el tiempo de espera en su lugar como criterio
de urgencia.

Hoy el nivel rojo sale exclusivamente del plazo GES —vencido, o a menos de
cinco días de vencer—. Quitar GES sin reemplazarlo dejaría a la plataforma sin
ninguna condición que produzca un caso urgente, que es aproximadamente su
propósito entero.

## Qué se quita

Todo lo relacionado con GES, en las 33 ubicaciones que hoy lo nombran:

- **Dominio:** `EstadoGes`, `estadoGes()`, `DIAS_GES_POR_VENCER`, y los campos
  `esGes` y `plazoGesDias` de `Episodio` e `Interconsulta`.
- **Contrato:** `esquemaEstadoGes`, y los campos `esGes`, `plazoGesDias` y `ges`
  de `esquemaEpisodio`.
- **Pantallas:** `/reportes` completa; el KPI «Fuera de plazo»; el medidor de
  plazo del encabezado (`MedidorPlazo`); la columna «Plazo» de la tabla; el
  bloque GES de la ficha del paciente.
- **Módulos:** `src/lib/dominio/cumplimiento.ts` y su prueba, que existen solo
  para la reportería GES.

## Qué lo reemplaza

### Umbral de espera crítica

```ts
/** Días de espera sobre los cuales un caso se considera crítico. */
export const DIAS_ESPERA_CRITICA = 365;
```

`clasificarRiesgo` pasa a:

- **Rojo** — más de `DIAS_ESPERA_CRITICA` días esperando.
- **Ámbar** — más de `DIAS_SIN_MOVIMIENTO` días sin registro (sin cambios).
- **Verde** — el resto.

El rojo sigue mandando sobre el ámbar: un caso que lleva dos años esperando es
rojo aunque se le haya registrado algo ayer.

**Un solo umbral global, no uno por especialidad.** Un umbral por especialidad
es más justo clínicamente —no es lo mismo esperar un año en Dermatología que en
Oncología— pero hoy no existe ninguna fuente que diga cuál corresponde a cada
una, y inventarlos sería repetir el error del plazo GES sin origen. Se empieza
global; cuando haya una fuente, el umbral por especialidad es un cambio
localizado en esa constante.

### Qué muestra el tablero en su lugar

- El KPI «Fuera de plazo» pasa a **«Espera crítica»**, contando los episodios
  sobre el umbral. El desglose alta / media / baja sigue funcionando: cambia lo
  que produce el nivel alto, no la escala.
- La columna «Plazo» de la tabla desaparece. La columna «Espera» ya dice lo
  necesario, ahora en la unidad legible.
- El encabezado deja de mostrar «Neurocirugía, día 96 de 90» y pasa a nombrar el
  caso con más espera acumulada.

## Consecuencias que hay que aceptar

**Se pierde la exigibilidad legal.** En Chile el GES es la garantía que hace
que un plazo se pueda reclamar ante la autoridad sanitaria. Un umbral interno
de 365 días no tiene esa fuerza: sirve para gestionar, no para exigir. Si el
motivo del cambio es que el dato GES no llega de las fuentes reales, conviene
revisar esta decisión antes de ejecutarla — el problema sería de ingesta, no de
modelo.

**El Agente Contralor cambia de propósito.** Sus alertas hoy son sobre plazos
por vencer. Pasan a ser sobre esperas largas, que es una señal más débil: un
plazo por vencer tiene fecha; una espera larga solo tiene magnitud.

**El seed queda desbalanceado.** Con umbral de 365 días, los episodios que hoy
son rojos por GES —58, 96 y 27 días de espera— pasan a verde o ámbar, y los
únicos rojos serían Urología (2.190 días) y Cirugía General (1.460). El seed
hay que recalibrarlo o el tablero mostrará un solo caso crítico.

## Verificación

- Ningún archivo de `src/` menciona GES, `esGes`, `plazoGesDias` ni `Plazo`
  como columna.
- `clasificarRiesgo` devuelve rojo para un episodio con más de 365 días de
  espera y movimiento reciente, y ámbar para uno con 100 días de espera y 40
  sin movimiento.
- El desglose del tablero sigue sumando: alta + media + baja = total.
- El seed produce al menos dos casos en cada nivel.

## Riesgos conocidos

- **Es el cambio más grande hecho hasta ahora en el dominio**: 33 archivos, con
  el contrato entre `web` y la API incluido. Quitar campos del esquema zod no
  rompe la validación —los campos extra se ignoran— pero sí deja de mostrarlos.
- **Colisiona con la migración a Next**, cuyas fases 3 y 4 reescriben esta misma
  capa. Conviene decidir cuál va primero: hacer ambos en paralelo garantiza
  conflictos.
- **`api/` sigue produciendo los campos GES.** Mientras exista, el contrato los
  recibirá y se ignorarán. No es un problema mientras `DATOS_MOCK=1`.
