# talacea

Monorepo de la plataforma de gestión y priorización de listas de espera clínicas.

## Estructura

| Carpeta | Descripción |
| --- | --- |
| `api/` | Backend en Python (FastAPI, Alembic, uv). Ver [`api/README.md`](api/README.md). |
| `web/` | Frontend en Next.js con Drizzle, Vitest y Playwright. Ver [`web/README.md`](web/README.md). |

En la raíz también hay prototipos HTML, notas de análisis y el script `TABLA_MAESTRA_TIPO.sql`
con el esquema de la tabla maestra de trazabilidad.

## Datos

Los conjuntos de datos incluidos (`api/datos_muestra/`, `TABLA_MAESTRA_TIPO.sql`) son
**sintéticos y anonimizados**, destinados únicamente a desarrollo y pruebas.

## Puesta en marcha

Cada subproyecto tiene su propio `docker-compose.yml`, su `.env.example` y sus instrucciones
de instalación en el README correspondiente.
