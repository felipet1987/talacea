# Seguimiento pendiente — plataforma de listas de espera

Hallazgos conocidos al cerrar la implementación del plan
`2026-08-05-plataforma-listas-espera.md`. Ninguno bloquea el uso del prototipo;
se dejan anotados para no perderlos.

> **Revisión al planificar la migración a Next.** Buena parte de esta lista
> apunta al store en memoria y a los route handlers, que
> `docs/superpowers/specs/2026-08-05-migrar-api-a-nextjs-design.md` reescribe o
> elimina. Conviene releerla al escribir ese plan, no tratarla como deuda aparte.
>
> - **«Coherencia de datos»** ya no aplica tal cual: el seed desaparece. La
>   pregunta de fondo —si el total por especialidad debe excluir o rotular los
>   egresados— sigue abierta y ahora se decide sobre el dato real.
> - **«Cobertura de pruebas»** se resuelve por construcción en las fases 3 y 4:
>   `store.ts`, `consultas.ts` y `mutaciones.ts` se eliminan con sus pruebas, y
>   los handlers ya son proxy con prueba propia (`src/app/api/proxy.test.ts`).
> - **«Duplicación»** sigue viva y se agravó: `/cola` y `/agentes/contralor` no
>   solo se parecen, sino que ambas deben rediseñarse por el cambio de
>   cardinalidad de las propuestas. Decidir si se unifican **antes** de
>   rediseñarlas dos veces. `esRiesgo` sigue duplicando el esquema en
>   `src/app/cola/page.tsx:8`.
> - **«Contrato del dominio», «Validación» y «Accesibilidad»** siguen abiertos
>   sin cambios: son decisiones de producto y de rigor, independientes del
>   lenguaje del backend.

## Coherencia de datos

- **Los totales por especialidad incluyen episodios egresados.** En `/listas`, el
  número junto al nombre de la especialidad cuenta también los episodios ya
  cerrados, mientras el KPI «En espera» del dashboard los excluye. La fila del
  paciente sí muestra el chip «Egresado», así que la discrepancia es visible pero
  no está explicada en el propio resumen. Decidir si el total debe excluirlos o
  rotularlos.
- **`fechaUltimoMovimiento` del seed no siempre corresponde a un hito.** Los dos
  ejes de «movimiento» del modelo (la fecha del episodio y los hitos registrados)
  son independientes y en algunos episodios se contradicen. Es dato de demo, pero
  conviene alinearlo antes de conectar fuentes reales.

## Cobertura de pruebas

- `store.ts` no tiene test propio; se ejercita indirectamente en los `beforeEach`.
- `obtenerPacientes` y `obtenerAprobaciones` sin test propio. Vale la pena cubrir
  el **orden** de `obtenerAprobaciones`, que es el orden del registro de auditoría.
- De los route handlers solo `propuestas/[id]` tiene test. Falta `incidencias/[id]`
  (mutación con ramas 404/409), `cola` con riesgo inválido y `pacientes/[id]` con 404.

## Contrato del dominio

- `coberturaFuentes`: un hito con `fuentes: []` conserva su `fecha` y `observacion`,
  a diferencia de un hito ausente. No cambia ninguna cifra visible porque `presente`
  es la fuente de verdad, pero conviene fijar el contrato con un test.
- `coberturaFuentes` no valida hitos duplicados por tipo: el último gana en silencio.

## Duplicación

- `/cola` y `/agentes/contralor` son casi la misma pantalla: ambas listan las
  propuestas pendientes con `TarjetaPropuesta`, con distinto encabezado. Evaluar si
  se unifican o si cada una gana un propósito propio.
- `/cola` filtra por riesgo en la página en vez de delegar en `obtenerCola({riesgo})`,
  que es lo que sí hace el route handler; y `esRiesgo` duplica `esquemaRiesgo`.

## Validación

- Los esquemas zod no usan `.strict()`: los campos extra del cuerpo se ignoran en
  lugar de rechazarse. Sin autenticación ni persistencia no hay superficie de abuso,
  pero conviene endurecerlo antes de exponer la API.

## Accesibilidad

- `MatrizFuentes` señala una fila inconsistente solo con color de fondo cuando
  `inconsistente` es `true` y `observacion` es `null`. El seed no produce ese caso,
  pero el modelo lo permite.

---

# Fase 1 de la migración a Next.js — pendientes

Anotados al ejecutar `plans/2026-08-05-migrar-api-fase-1-persistencia.md`.
Ninguno bloquea; se dejan para no perderlos. Los riesgos de fondo —el límite del
comparador, el pool a nivel de módulo y la prueba de concepto de `after()` sin
hacer— viven en la spec, no aquí.

## Comparador de esquemas

- El filtro de bookkeeping de `scripts/comparar-esquema.sh` es por subcadena y
  descarta el párrafo entero, así que borraría cualquier objeto real cuyo bloque
  contenga `alembic_version` o `__drizzle_migrations`. Anclarlo al nombre del
  objeto lo dejaría igual de efectivo y sin filo.
- La regla que quita la coma final es específica de este corpus. Si la fase 2
  agrega un `CREATE TYPE ... AS ENUM`, borraría el orden de sus labels, que en
  Postgres sí es semántico. **Revisar en la fase 2 si aparece un enum.**
- El script usa rutas relativas y nombres fijos en `/tmp`: solo corre desde la
  raíz del repositorio, y dos corridas simultáneas se pisan.
- El `trap` de limpieza silencia stdout, así que un fallo del `DROP DATABASE` se
  mezclaría con el diff.

## Pruebas de esquema

- La prueba de `episodio` verifica la nulabilidad de 5 de sus 19 columnas y
  ningún tipo ni largo, a diferencia de la de `paciente`, que es exhaustiva.
- Las aserciones de índices usan `toContainEqual` y `arrayContaining` en vez de
  `toEqual` estricto, así que un índice extra espurio pasaría inadvertido. Las
  de claves foráneas sí usan `toEqual`, salvo la de `hito`.
- `referenciasDe` une `key_column_usage` con `constraint_column_usage` solo por
  `constraint_name`, sin `ordinal_position`. No aplica hoy —todas las claves
  foráneas son de una columna— pero con una compuesta el join cruzaría
  combinaciones. El aviso conviene en el docstring de la función, no solo aquí.
- `cliente.test.ts` no envuelve `insert`/`delete` en `try/finally`. Una falla a
  mitad dejaría una fila huérfana. No rompe corridas futuras: el `rut` se deriva
  de `Date.now()` y el `id` de `randomUUID()`. Es higiene, no integridad.

## Infraestructura

- `introspeccion.ts` vive en el árbol de fuentes sin sufijo de prueba y lee
  `TEST_DATABASE_URL` de forma incondicional. Importarlo fuera de pruebas abriría
  un pool contra la base equivocada en silencio, o peor: sin la variable, `libpq`
  cae al puerto 5432, que es el Postgres de otro proyecto.
- Hay dos pools hacia la misma base con dos convenciones de cierre: el de
  `cliente.ts` y el de `introspeccion.ts`. Nacieron en tareas distintas.
- `tsx` quedó instalado sin uso: lo anticipa la fase 2 para `cargar-maestra`.
- `db:push:test` lleva las credenciales en literal en `package.json`, duplicando
  un valor que ya vive en `.env` y del que puede divergir sin aviso.
- `vitest.config.ts` desactiva el paralelismo entre archivos, lo que lleva la
  suite de 2,1 s a 10,0 s. El comentario explica por qué, pero no deja
  constancia de ese costo.

---

# Fase 2 de la migración: ingesta — pendientes

Anotados al ejecutar `plans/2026-08-05-migrar-api-fase-2-ingesta.md`. Ninguno
bloquea. Los dos defectos de fondo que aparecieron —el `??` que no replicaba el
`or` de Python y la instantánea que comparaba menos de la mitad de las
columnas— se corrigieron dentro de la fase y no figuran aquí.

## Verificación

- **El vaciado de tablas es un paso separado, no parte del comando.**
  `scripts/vaciar-tablas-dominio.sh` hay que correrlo a mano antes de cada
  ingesta para que la comparación contra el backend Python signifique algo. Se
  dejó así para no cambiar el comportamiento de la ingesta sin pedido explícito,
  pero quien no lea la secuencia documentada obtiene una comparación que no
  detecta filas de más.
- `README.md` afirma que la suite corre 178 pruebas; son 224 desde esta fase.

## Cobertura de pruebas

- Las pruebas versionadas de `slugDesdeNombre` solo cubren acentos del español.
  Los 42 casos límite Unicode —ß, I turca, ligaduras, NBSP, dígitos full-width—
  se compararon contra Python durante la revisión y coincidieron, pero esa
  evidencia no quedó versionada. Conviene fijar tres o cuatro antes de que la
  fase 4 permita crear fuentes por API.
- La prueba de la clave natural en `cargar.test.ts` compara contra el mismo
  valor que la produjo, así que solo verifica auto-consistencia. La instantánea
  la cubre desde afuera, así que ya no es la única red.
- La prueba de idempotencia de `repos.test.ts` pasa los mismos datos en las dos
  vueltas: confirma que no duplica con entrada idéntica, nada más.

## Deuda que hereda la fase 3

- **Dos hogares de repositorios.** El diseño declara `db/repos/` con lectura,
  decisiones, corridas e ingesta; la fase 2 puso los upsert en
  `ingesta/repos.ts`. La fase 3 va a crear `db/repos/` y quedarán dos
  convenciones conviviendo. Conviene decidir antes de escribir el primero.
- **`hito.fecha` promete distinto según de dónde se tipe.** El esquema la
  declara nulable y el diseño le da significado —«null = el hito todavía no
  ocurre»—, pero `HitoNormalizado.fecha` es `string` no nulo y la ingesta nunca
  produce null. Un serializador que tipe desde `$inferSelect` verá `string |
  null` y uno que tipe desde `HitoNormalizado` verá `string`. Fijar cuál manda
  antes del primer serializador.
- **`ejecutar.ts` usa `normalizar(fila as FilaMaestra)`.** Hoy el calce está
  verificado por el compilador, pero una aserción no convierte: si la fase 6
  toca el esquema de staging, la divergencia llega como `undefined` en tiempo de
  ejecución sin que TypeScript diga nada.
- **La ingesta no es idempotente en `incidencia`**: se insertan sin clave de
  conflicto, así que correr dos veces las duplica. Es fiel al backend Python y
  está documentado como decisión consciente en `ejecutar.ts`. Hoy no se nota
  porque hay 0 filas inválidas.
- **`ejecutar.test.ts` deja `talacea_test` con 500 pacientes y episodios.** Cada
  archivo limpia en su `beforeEach`, así que es inocuo, pero las pruebas de
  lectura de la fase 3 no pueden asumir una base vacía sin borrar primero.
