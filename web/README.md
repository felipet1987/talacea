Plataforma de gestión de listas de espera para la red asistencial chilena,
construida con Next.js. Coordina pacientes, episodios e hitos de atención
entre los distintos puntos de la red, sobre un esquema persistido con Drizzle
ORM y Postgres.

## Puesta en marcha

El desarrollo y las pruebas requieren un Postgres corriendo. Estos son los
pasos verificados, en orden.

### 1. Instalar dependencias

```bash
npm install
```

### 2. Levantar Postgres

```bash
docker compose -f /Users/muruna/Documents/talacea/api/docker-compose.yml up -d
```

El contenedor pertenece al proyecto Docker de `api/` (el backend Python del
que se está migrando), por eso se referencia con esa ruta absoluta: el
`docker-compose.yml` copiado en este repositorio define el mismo servicio pero
es otro proyecto de Docker y levantaría un contenedor distinto.

Postgres queda publicado en el puerto **5433** del host, no el 5432 por
defecto: el 5432 ya lo ocupa un contenedor de otro proyecto en esta máquina.
`DATABASE_URL` y `TEST_DATABASE_URL` en `.env` ya apuntan a 5433.

### 3. Crear y migrar la base de pruebas

```bash
npm run db:rehacer:test
```

Este comando recrea `talacea_test` desde cero y aplica las migraciones
versionadas en `drizzle/` con `drizzle-kit migrate`, así la base queda
administrada por migraciones en vez de por `push`. No existe un `db:push` sin
sufijo: la base `talacea` (desarrollo, con los 500 registros de demo que
comparte con el backend Python) la administra Alembic durante esta migración,
no Drizzle, así que no hay una vía de un solo comando para sobrescribirla por
accidente.

### 4. Correr las pruebas

```bash
npm test
```

Con Postgres levantado y `talacea_test` rehecha desde las migraciones, la
suite completa corre en verde (178 pruebas). Si falta cualquiera de los dos
pasos anteriores, las pruebas de `src/lib/db/` fallan con errores de conexión
o de columnas inexistentes.

## Desarrollo

```bash
npm run dev
```

Abrir [http://localhost:3000](http://localhost:3000) para ver la aplicación.

## Otros comandos

- `npm run lint` — ESLint.
- `npm run test:watch` — pruebas en modo watch.
- `npm run test:e2e` — pruebas end-to-end con Playwright.
- `npm run db:generate` — genera una migración de Drizzle a partir de
  `src/lib/db/esquema.ts`.
- `npm run db:migrate` — aplica migraciones pendientes con `drizzle-kit
  migrate`.
- `npm run db:rehacer:test` — recrea `talacea_test` desde cero y la deja
  administrada por las migraciones de `drizzle/`.
- `npm run cargar-maestra -- [ruta]` — carga un archivo de la tabla maestra
  (por defecto `TABLA_MAESTRA_TIPO.sql`) a staging y lo normaliza a
  paciente/episodio/hito, en una única transacción. Escribe sobre `talacea`,
  no sobre `talacea_test`.

## Ingesta de la tabla maestra

`npm run cargar-maestra` es idempotente por clave natural (correrlo dos veces
no duplica pacientes, episodios ni hitos), pero no vacía las tablas de dominio
antes de escribir: dos corridas sucesivas se apilan sobre `paciente`,
`episodio` y `hito`. Para dejar la base en un estado reproducible antes de una
corrida, o para comparar el resultado contra el backend Python:

```bash
./scripts/vaciar-tablas-dominio.sh   # vacía hito, incidencia, episodio, paciente, fuente
npm run cargar-maestra
./scripts/instantanea-ingesta.sh > /tmp/ts.txt
```

`scripts/instantanea-ingesta.sh` vuelca el estado resultante en una forma
comparable (ordenado, sin UUID) y trae en su encabezado la secuencia completa
para comparar contra la ingesta equivalente del backend Python.

## Aprender más

- [Documentación de Next.js](https://nextjs.org/docs)
- [Documentación de Drizzle ORM](https://orm.drizzle.team/docs/overview)
