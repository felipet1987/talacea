# Talacea — backend de agentes

Backend FastAPI que implementa con el Claude Agent SDK los agentes **Recolector**
y **Contralor** de la plataforma de gestion de listas de espera.

Ningun agente actua sin aprobacion humana: el Contralor no expone ninguna
herramienta que mute el estado clinico, solo puede crear propuestas pendientes.
El Recolector, por su parte, lee los archivos de la carpeta de fuentes con la
herramienta `Read` del SDK —que soporta PDF de forma nativa ademas de texto
plano y CSV— y no tiene acceso a una linea de comandos.

## Puesta en marcha

```bash
uv sync
cp .env.example .env          # completar ANTHROPIC_API_KEY
docker compose up -d
docker compose exec db psql -U talacea -c "CREATE DATABASE talacea_test;"
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --workers 1
```

**Puerto 5433.** `docker-compose.yml` publica Postgres en el puerto 5433 del
host (no el 5432 por defecto) porque el 5432 ya lo ocupa un contenedor de otro
proyecto; el contenedor sigue escuchando en su puerto interno 5432, solo
cambia el puerto expuesto. `.env.example` y los valores por defecto de
`app/config.py` ya apuntan a 5433.

**Un solo worker.** El SDK guarda los transcripts de sesion en disco, en un
directorio derivado del `cwd`. Con varios procesos, reanudar una corrida falla de
forma intermitente. Los datos clinicos viven en Postgres y no dependen de esto.

## Pruebas

```bash
uv run pytest                 # suite completa sin llamar al modelo
uv run pytest -m llm          # prueba de extremo a extremo con el modelo real
```

## Contrato

```bash
uv run python scripts/exportar_openapi.py
```

`docs/openapi.json` se versiona y es la fuente de verdad para tipar el cliente de
`web/`.

## Documentos

- Diseno: `docs/superpowers/specs/2026-08-05-agentes-backend-design.md`
- Plan: `docs/superpowers/plans/2026-08-05-agentes-backend.md`
