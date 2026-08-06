# Adaptación de los modelos a la tabla maestra — Plan de implementación

> **SUPERADO — no ejecutar.** Este plan quedó reemplazado por los de `api/`,
> que cubren lo mismo con más detalle y ya están reconciliados con el contrato:
>
> - `api/docs/superpowers/specs/2026-08-05-reconciliacion-contrato-maestra.md` —
>   addendum normativo que resuelve punto por punto el spec de la tabla maestra
>   contra el contrato web-api, y fija el orden de ejecución.
> - `api/docs/superpowers/plans/2026-08-05-maestra-modelo-e-ingesta.md` —
>   nueve tareas que cubren la Fase 1 de este plan.
> - `api/docs/superpowers/plans/2026-08-05-contrato-web-api.md` — va primero:
>   fija la forma en la que la ingesta tiene que encajar.
>
> **El spec sigue vigente**: `web/docs/superpowers/specs/2026-08-05-modelos-tabla-maestra-design.md`
> es entrada normativa del addendum de reconciliación. Lo que muere es este
> plan, no el diseño.
>
> La Task 1 llegó a implementarse (rama `tabla-maestra-staging`, commit
> `2c17533`) y se descartó: duplicaba la Task 3 del plan de `api`. La migración
> se revirtió y las bases `talacea` y `talacea_test` quedaron limpias.
>
> **Actualización.** Los dos planes de `api` que reemplazaron a este ya están
> ejecutados e integrados. Su código, a su vez, se porta a TypeScript en
> `docs/superpowers/specs/2026-08-05-migrar-api-a-nextjs-design.md`, que elimina
> `api/`.
>
> Dos hallazgos de la revisión de este plan que conviene verificar que el plan
> de `api` cubra, porque no son obvios:
>
> 1. **El ámbar debe mirar días de espera**, no solo movimiento. Con el ámbar
>    limitado a movimiento, 16 episodios de más de 180 días salen verdes; el peor
>    espera hace 397 y lo tocaron hace 21.
> 2. **`clave_natural` no puede ser columna generada**: convertir una fecha a
>    texto depende de `DateStyle` y Postgres rechaza expresiones no inmutables en
>    columnas generadas.
>
> Choques que el addendum de reconciliación ya resolvió (se dejan como registro):
>
> | Contrato aprobado | Este plan |
> |---|---|
> | camelCase en todo el JSON | snake_case en todo |
> | `rut` canónico `"12345678-9"` con dígito verificador | token `ANON-0000001`, sin DV posible |
> | `edad` sin cambios | `edad_rango` (tramo) |
> | `paciente` anidado en Episodio | `paciente_nombre` aplanado |
> | `ges` objeto `{aplica, diaActual, plazo, vencido}` | `es_ges` + `plazo_ges_dias` + `ges_vencido` |
> | Incidencias no anidadas; `/incidencias?fuenteId=` | `FuenteConIncidencias` anidadas |
> | `cerrado` + `estadoRuta` | `cerrado` no existe |
>
> Los dos primeros son los de fondo. La nomenclatura invalida cada esquema zod y
> cada modelo Pydantic de este plan. Y `rut`/`edad` no es un renombre: **el
> contrato asume RUT real y edad exacta, datos que la tabla maestra no tiene**,
> así que la reconciliación obliga a corregir también el contrato, no solo este
> plan.
>
> Además había cambios sin commitear en `web` sobre `grafico-flujo.tsx` y
> `store/consultas.ts` —una tercera línea de trabajo construyendo el flujo
> mensual que la Task 13 elimina—. Verificar su estado antes de retomar.
>
> Las tareas 1, 2, 4 y 5 (staging, cargador, normalizador, ingesta) son las
> únicas independientes del contrato y podrían adelantarse sin conflicto.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cargar `TABLA_MAESTRA_TIPO.sql` en Postgres, normalizarla al modelo de dominio de `api`, y migrar `web` de su store en memoria a consumir esa API.

**Architecture:** La maestra entra como tabla de staging que se recarga entera; un normalizador puro la traduce a `paciente`/`episodio`/`hito` con upsert idempotente por clave natural. El dominio (riesgo, cobertura, cola) queda solo en `api`; `web` conserva presentación y tipos, y consume la API a través de un cliente que valida cada respuesta con zod.

**Tech Stack:** FastAPI, SQLAlchemy 2 async, Alembic, Postgres 16 en Docker, pytest-asyncio · Next.js 16, React 19, zod 4, Vitest, Playwright.

## Global Constraints

- Español neutro impersonal en código, comentarios, commits y documentación. Términos técnicos en inglés cuando es lo natural (`commit`, `endpoint`, `merge`).
- `api`: Python >=3.11,<3.14, ruff con `line-length = 100`, todo comando por `uv run`.
- `api`: los tests corren dentro de una transacción que se revierte (fixture `sesion` de `tests/conftest.py`); no limpiar tablas a mano.
- `api`: ninguna función de dominio consulta el reloj — `hoy` siempre entra por parámetro.
- Postgres del proyecto: puerto **5433**, no 5432.
- `web`: alias `@/` apunta a `./src`.
- Los tres colores de riesgo son `"rojo" | "ambar" | "verde"` en ambos repos.
- Umbrales como constantes nombradas: `DIAS_ALERTA_GES = 5`, `DIAS_ESPERA_ALERTA = 90`, `DIAS_SIN_MOVIMIENTO_ALERTA = 30`.
- Identificadores de fuente: slug en MAYÚSCULAS, sin acentos, guion bajo por espacio.
- Errores de API con forma `{error, detalle}`.

**Rutas de los repos:** `api` está en `../api` respecto de este documento. Las rutas de cada tarea se dan relativas a la raíz del repo que corresponde, indicada en el encabezado de cada fase.

---

## Estructura de archivos

**Fase 1 y 2 — repo `api`:**

| Archivo | Responsabilidad |
| --- | --- |
| `alembic/versions/<hash>_staging_tabla_maestra.py` | Crea `tabla_maestra_tipo` |
| `alembic/versions/<hash>_campos_maestra.py` | Amplía `paciente`, `episodio`, `hito`, `fuente` |
| `app/db/modelos.py` | Modelos ORM; se agrega `TablaMaestraTipo` y campos nuevos |
| `app/ingesta/__init__.py` | Paquete nuevo |
| `app/ingesta/fila.py` | `FilaMaestra`: dataclass de una fila cruda |
| `app/ingesta/cargador.py` | Lee el `.sql` y puebla staging |
| `app/ingesta/maestra.py` | Normalizador **puro**: `FilaMaestra` → entidades |
| `app/ingesta/repositorio.py` | Upsert idempotente de lo que devuelve el normalizador |
| `app/fuentes/tabla_maestra.py` | `FuenteTablaMaestra`: adaptador del `Protocol` `Fuente` |
| `app/cli.py` | Comandos `cargar-maestra` e `ingestar-maestra` |
| `app/dominio/riesgo.py` | Regla de riesgo; se agrega el eje de espera y prioridad |
| `app/api/esquemas.py` | Contrato Pydantic ampliado |
| `app/api/lectura.py` | Endpoints de lectura ampliados |
| `app/api/fuentes.py` | `POST /fuentes` (router nuevo) |

**Fase 3 — repo `web`:**

| Archivo | Responsabilidad |
| --- | --- |
| `src/lib/dominio/tipos.ts` | Tipos realineados al contrato de la API |
| `src/lib/api/contratos.ts` | Esquemas zod de cada respuesta |
| `src/lib/api/cliente.ts` | Fetch tipado contra `api` |
| `src/app/api/**/route.ts` | Proxy delgado |
| `src/lib/store/*` | **Se elimina** |
| `src/lib/dominio/{riesgo,cobertura,cola,episodio}.ts` | **Se elimina** |
| `src/lib/data/seed.ts` | Pasa a `src/lib/data/fixtures.ts`, solo para tests |

---

# Fase 1 — Ingesta en `api`

> Todas las rutas de esta fase son relativas a `/Users/muruna/Documents/talacea/api`.

## Task 1: Tabla de staging

**Files:**
- Modify: `app/db/modelos.py`
- Create: `alembic/versions/<hash>_staging_tabla_maestra.py` (autogenerada)
- Test: `tests/test_staging.py`

**Interfaces:**
- Produces: `TablaMaestraTipo` con las 25 columnas del `.sql`, `row_id: int` PK autoincremental y `clave_natural: str` con índice único.

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/test_staging.py`:

```python
"""La tabla de staging refleja el .sql sin corregir nada."""

from datetime import date

import sqlalchemy as sa

from app.db.modelos import TablaMaestraTipo


async def test_acepta_una_fila_con_los_campos_laxos(sesion):
    fila = TablaMaestraTipo(
        rut_paciente="ANON-0000001",
        nombre_paciente="PACIENTE PRUEBA 0001",
        fecha_ingreso_lista=date(2026, 1, 26),
        especialidad_destino="Ginecología ONCOLÓGICA ESTABLECIMIENTO_SINTETICO_1",
        prevision=None,
        clave_natural="ANON-0000001|2026-01-26|Ginecología ONCOLÓGICA ESTABLECIMIENTO_SINTETICO_1",
    )
    sesion.add(fila)
    await sesion.flush()

    assert fila.row_id is not None
    assert fila.prevision is None


async def test_la_clave_natural_es_unica(sesion):
    for _ in range(2):
        sesion.add(
            TablaMaestraTipo(
                rut_paciente="ANON-0000002",
                fecha_ingreso_lista=date(2025, 9, 4),
                especialidad_destino="Neurología General",
                clave_natural="ANON-0000002|2025-09-04|Neurología General",
            )
        )
    with pytest_raises_integrity():
        await sesion.flush()


def pytest_raises_integrity():
    import pytest
    from sqlalchemy.exc import IntegrityError

    return pytest.raises(IntegrityError)
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_staging.py -v`
Expected: FAIL con `ImportError: cannot import name 'TablaMaestraTipo'`

- [ ] **Step 3: Agregar el modelo**

En `app/db/modelos.py`, al final del archivo:

```python
class TablaMaestraTipo(Base):
    """Zona de aterrizaje de TABLA_MAESTRA_TIPO.sql.

    Refleja el archivo sin corregir nada: los tipos son laxos a proposito.
    Corregir aqui borraria la evidencia de que el dato venia mal. Ninguna
    pantalla la consulta; existe para reproducir la normalizacion sin volver al
    archivo y para responder de donde salio cada dato.
    """

    __tablename__ = "tabla_maestra_tipo"

    row_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

    # `clave_natural` no es columna generada: convertir una fecha a texto
    # depende de DateStyle y Postgres rechaza expresiones no inmutables en
    # columnas generadas. La arma el cargador, unico escritor de staging.
    clave_natural: Mapped[str] = mapped_column(Text, unique=True, index=True)

    rut_paciente: Mapped[str | None] = mapped_column(Text, nullable=True)
    nombre_paciente: Mapped[str | None] = mapped_column(Text, nullable=True)
    telefono_contacto: Mapped[str | None] = mapped_column(Text, nullable=True)
    codigo_diagnostico: Mapped[str | None] = mapped_column(Text, nullable=True)
    diagnostico: Mapped[str | None] = mapped_column(Text, nullable=True)
    sospecha_diag: Mapped[str | None] = mapped_column(Text, nullable=True)
    motivo_resumen: Mapped[str | None] = mapped_column(Text, nullable=True)
    prioridad: Mapped[str | None] = mapped_column(Text, nullable=True)
    ges: Mapped[str | None] = mapped_column(Text, nullable=True)
    especialidad_destino: Mapped[str | None] = mapped_column(Text, nullable=True)
    estado_revision: Mapped[str | None] = mapped_column(Text, nullable=True)
    fecha_ingreso_lista: Mapped[date | None] = mapped_column(Date, nullable=True)
    fecha_ultima_actualizacion: Mapped[date | None] = mapped_column(Date, nullable=True)
    dias_en_espera: Mapped[int | None] = mapped_column(Integer, nullable=True)
    alerta_vencimiento: Mapped[str | None] = mapped_column(Text, nullable=True)
    establecimiento_origen: Mapped[str | None] = mapped_column(Text, nullable=True)
    comuna_paciente: Mapped[str | None] = mapped_column(Text, nullable=True)
    region: Mapped[str | None] = mapped_column(Text, nullable=True)
    sexo: Mapped[int | None] = mapped_column(Integer, nullable=True)
    edad_rango: Mapped[str | None] = mapped_column(Text, nullable=True)
    prevision: Mapped[int | None] = mapped_column(Integer, nullable=True)
    origen_dato: Mapped[str | None] = mapped_column(Text, nullable=True)
    usuario_creacion: Mapped[str | None] = mapped_column(Text, nullable=True)
    fecha_creacion_registro: Mapped[date | None] = mapped_column(Date, nullable=True)
    usuario_ultima_modificacion: Mapped[str | None] = mapped_column(Text, nullable=True)
```

Verificar que el import de `Text` esté en la línea de imports de `sqlalchemy` al inicio del archivo; si falta, agregarlo.

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `uv run pytest tests/test_staging.py -v`
Expected: PASS, 2 tests

- [ ] **Step 5: Generar y aplicar la migración**

```bash
docker compose up -d db
uv run alembic revision --autogenerate -m "staging de la tabla maestra"
uv run alembic upgrade head
```

Revisar el archivo generado en `alembic/versions/`: debe crear `tabla_maestra_tipo` y su índice único, y **nada más**. Si toca otras tablas, borrar esas operaciones.

- [ ] **Step 6: Commit**

```bash
git add app/db/modelos.py alembic/versions/ tests/test_staging.py
git commit -m "feat: agregar la tabla de staging de la maestra"
```

---

## Task 2: Cargador del archivo `.sql`

**Files:**
- Create: `app/ingesta/__init__.py`, `app/ingesta/cargador.py`
- Test: `tests/test_cargador.py`
- Create: `tests/datos/maestra_minima.sql`

**Interfaces:**
- Consumes: `TablaMaestraTipo` de la Task 1.
- Produces: `sentencias_insert(texto: str) -> Iterator[str]` y `async def cargar(sesion, ruta: Path) -> int` (devuelve filas cargadas).

- [ ] **Step 1: Crear el archivo de datos de prueba**

Crear `tests/datos/maestra_minima.sql` con tres filas, incluyendo el DDL que el cargador debe ignorar:

```sql
-- Recorte de TABLA_MAESTRA_TIPO.sql para pruebas.
DROP TABLE IF EXISTS tabla_maestra_tipo;

CREATE TABLE tabla_maestra_tipo (
    row_id SERIAL PRIMARY KEY,
    rut_paciente TEXT
);

INSERT INTO tabla_maestra_tipo (rut_paciente, nombre_paciente, telefono_contacto, codigo_diagnostico, diagnostico, sospecha_diag, motivo_resumen, prioridad, ges, especialidad_destino, estado_revision, fecha_ingreso_lista, fecha_ultima_actualizacion, dias_en_espera, alerta_vencimiento, establecimiento_origen, comuna_paciente, region, sexo, edad_rango, prevision, origen_dato, usuario_creacion, fecha_creacion_registro, usuario_ultima_modificacion) VALUES
('ANON-0000001', 'PACIENTE PRUEBA 0001', '+56 9 00000001', 'C54.1', 'Tumor maligno del endometrio', 'C54.1 - TUMOR', 'Derivacion por sospecha.', 'Alta Prioridad Clínica', 'N', 'Ginecología ONCOLÓGICA ESTABLECIMIENTO_SINTETICO_1', 'PENDIENTE', '2026-01-26', '2026-07-21', 191, 'SI', 'ESTABLECIMIENTO_SINTETICO_1', 'COMUNA_PACIENTE_05', 'REGION_SINTETICA_1', 2, '0-9', NULL, 'EGRESO_HOSPITALARIO', 'AGENTE_INGESTA_02', '2026-01-26', 'AGENTE_INGESTA_01'),
('ANON-0000002', 'PACIENTE PRUEBA 0002', '+56 9 00000002', 'G20', 'Enfermedad de Parkinson', 'G20 - PARKINSON', 'Derivacion por sospecha.', 'Alta Prioridad Clínica', 'N', 'Neurología General ESTABLECIMIENTO_SINTETICO_1', 'REVISADO SECUNDARIA - PERTINENTE', '2025-09-04', '2026-07-29', 335, 'SI', 'ESTABLECIMIENTO_SINTETICO_1', 'COMUNA_PACIENTE_06', 'REGION_SINTETICA_1', 1, '10-19', 1, 'SIGTE', 'AGENTE_INGESTA_01', '2025-09-04', 'AGENTE_INGESTA_01'),
('ANON-0000003', 'PACIENTE PRUEBA 0003', '+56 9 00000003', 'N18.4', 'Enfermedad renal crónica', 'N18.4 - ERC', 'Derivacion por sospecha.', 'Mediana Prioridad Clínica', 'N', 'Nefrología General ESTABLECIMIENTO_SINTETICO_1', 'PENDIENTE', '2025-09-14', '2026-08-03', 325, 'SI', 'ESTABLECIMIENTO_SINTETICO_2', 'COMUNA_PACIENTE_03', 'REGION_SINTETICA_1', 2, '70-79', 1, 'SIGTE', 'AGENTE_INGESTA_01', '2025-09-14', 'AGENTE_INGESTA_01');
```

- [ ] **Step 2: Escribir el test que falla**

Crear `tests/test_cargador.py`:

```python
"""El cargador refleja el archivo en staging, ignorando su DDL."""

from pathlib import Path

import sqlalchemy as sa

from app.db.modelos import TablaMaestraTipo
from app.ingesta.cargador import cargar

ARCHIVO = Path(__file__).parent / "datos" / "maestra_minima.sql"


async def test_carga_las_filas_e_ignora_el_ddl(sesion):
    cargadas = await cargar(sesion, ARCHIVO)
    assert cargadas == 3

    filas = list(await sesion.scalars(sa.select(TablaMaestraTipo).order_by(TablaMaestraTipo.row_id)))
    assert [f.rut_paciente for f in filas] == ["ANON-0000001", "ANON-0000002", "ANON-0000003"]
    assert filas[0].prevision is None
    assert filas[0].dias_en_espera == 191
    assert filas[2].establecimiento_origen == "ESTABLECIMIENTO_SINTETICO_2"


async def test_arma_la_clave_natural(sesion):
    await cargar(sesion, ARCHIVO)
    fila = await sesion.scalar(
        sa.select(TablaMaestraTipo).where(TablaMaestraTipo.rut_paciente == "ANON-0000002")
    )
    assert fila.clave_natural == "ANON-0000002|2025-09-04|Neurología General ESTABLECIMIENTO_SINTETICO_1"


async def test_recargar_no_acumula(sesion):
    await cargar(sesion, ARCHIVO)
    await cargar(sesion, ARCHIVO)

    total = await sesion.scalar(sa.select(sa.func.count()).select_from(TablaMaestraTipo))
    assert total == 3
```

- [ ] **Step 3: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_cargador.py -v`
Expected: FAIL con `ModuleNotFoundError: No module named 'app.ingesta'`

- [ ] **Step 4: Implementar el cargador**

Crear `app/ingesta/__init__.py` vacío y `app/ingesta/cargador.py`:

```python
"""Carga TABLA_MAESTRA_TIPO.sql en la tabla de staging.

Del archivo se ejecutan solo las sentencias INSERT: su DROP TABLE y su CREATE
TABLE se ignoran, porque el esquema lo define Alembic y no puede tener dos
duenos.
"""

import re
from collections.abc import Iterator
from datetime import date
from pathlib import Path

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.modelos import TablaMaestraTipo

COLUMNAS = [
    "rut_paciente", "nombre_paciente", "telefono_contacto", "codigo_diagnostico",
    "diagnostico", "sospecha_diag", "motivo_resumen", "prioridad", "ges",
    "especialidad_destino", "estado_revision", "fecha_ingreso_lista",
    "fecha_ultima_actualizacion", "dias_en_espera", "alerta_vencimiento",
    "establecimiento_origen", "comuna_paciente", "region", "sexo", "edad_rango",
    "prevision", "origen_dato", "usuario_creacion", "fecha_creacion_registro",
    "usuario_ultima_modificacion",
]

ENTEROS = {"dias_en_espera", "sexo", "prevision"}
FECHAS = {"fecha_ingreso_lista", "fecha_ultima_actualizacion", "fecha_creacion_registro"}

# Una tupla de VALUES por linea, terminada en coma o punto y coma.
TUPLA = re.compile(r"^\((.*)\)[,;]\s*$", re.MULTILINE)


def _partir(tupla: str) -> list[str | None]:
    """Separa una tupla SQL respetando las comillas simples y sus escapes."""
    valores: list[str | None] = []
    actual = ""
    en_comillas = False
    i = 0
    while i < len(tupla):
        caracter = tupla[i]
        if caracter == "'":
            if en_comillas and i + 1 < len(tupla) and tupla[i + 1] == "'":
                actual += "'"
                i += 2
                continue
            en_comillas = not en_comillas
            i += 1
            continue
        if caracter == "," and not en_comillas:
            valores.append(actual.strip())
            actual = ""
            i += 1
            continue
        actual += caracter
        i += 1
    valores.append(actual.strip())
    return [None if v == "NULL" else v for v in valores]


def _convertir(columna: str, valor: str | None) -> str | int | date | None:
    if valor is None:
        return None
    if columna in ENTEROS:
        return int(valor)
    if columna in FECHAS:
        return date.fromisoformat(valor)
    return valor


def filas_del_archivo(texto: str) -> Iterator[dict]:
    """Cada tupla de VALUES como diccionario de columna a valor tipado."""
    for coincidencia in TUPLA.finditer(texto):
        crudos = _partir(coincidencia.group(1))
        if len(crudos) != len(COLUMNAS):
            continue
        yield {c: _convertir(c, v) for c, v in zip(COLUMNAS, crudos)}


def clave_natural(fila: dict) -> str:
    """Identidad estable de una fila, inmune a la reasignacion del row_id."""
    return "|".join(
        [
            fila["rut_paciente"] or "",
            fila["fecha_ingreso_lista"].isoformat() if fila["fecha_ingreso_lista"] else "",
            fila["especialidad_destino"] or "",
        ]
    )


async def cargar(sesion: AsyncSession, ruta: Path) -> int:
    """Trunca staging y lo repuebla desde el archivo. Devuelve las filas cargadas.

    Staging es un espejo del archivo, no un acumulado: por eso trunca en vez de
    agregar. `clave_maestra` en episodio es una referencia logica y no una FK,
    justamente para que este borrado no la arrastre.
    """
    await sesion.execute(sa.delete(TablaMaestraTipo))

    total = 0
    for fila in filas_del_archivo(ruta.read_text(encoding="utf-8")):
        sesion.add(TablaMaestraTipo(clave_natural=clave_natural(fila), **fila))
        total += 1

    await sesion.flush()
    return total
```

- [ ] **Step 5: Correr el test y verificar que pasa**

Run: `uv run pytest tests/test_cargador.py -v`
Expected: PASS, 3 tests

- [ ] **Step 6: Verificar contra el archivo real**

```bash
uv run python -c "
from pathlib import Path
from app.ingesta.cargador import filas_del_archivo
texto = Path('../TABLA_MAESTRA_TIPO.sql').read_text(encoding='utf-8')
filas = list(filas_del_archivo(texto))
print('filas parseadas:', len(filas))
print('primera:', filas[0]['rut_paciente'], filas[0]['fecha_ingreso_lista'])
"
```

Expected: `filas parseadas: 500` y `primera: ANON-0000001 2026-01-26`. Si sale menos de 500, el separador de tuplas está descartando filas: revisar `_partir`.

- [ ] **Step 7: Commit**

```bash
git add app/ingesta/ tests/test_cargador.py tests/datos/
git commit -m "feat: cargar la tabla maestra en staging desde el .sql"
```

---

## Task 3: Campos nuevos en los modelos de dominio

**Files:**
- Modify: `app/db/modelos.py`
- Modify: `tests/fabricas.py`
- Create: `alembic/versions/<hash>_campos_maestra.py` (autogenerada)
- Test: `tests/test_modelos.py`

**Interfaces:**
- Produces: `Paciente` con `edad_rango: str`, `prevision: str | None`, `telefono`, `comuna`, `region`, `sexo`; `Episodio` con los campos clínicos, de gestión, de auditoría y `clave_maestra`; `Hito` con `observacion`; `Fuente` con `slug`, `etiqueta`, `detalle`.

- [ ] **Step 1: Escribir el test que falla**

Agregar al final de `tests/test_modelos.py`:

```python
async def test_paciente_acepta_los_campos_de_la_maestra(sesion):
    from app.db.modelos import Paciente

    paciente = Paciente(
        nombre="PACIENTE PRUEBA 0001",
        rut="ANON-0000001",
        edad_rango="70-79",
        prevision=None,
        telefono="+56 9 00000001",
        comuna="COMUNA_PACIENTE_05",
        region="REGION_SINTETICA_1",
        sexo="2",
    )
    sesion.add(paciente)
    await sesion.flush()

    assert paciente.edad_rango == "70-79"
    assert paciente.prevision is None


async def test_episodio_guarda_el_hilo_hacia_la_fila_cruda(sesion):
    from app.db.modelos import Episodio, Paciente

    paciente = Paciente(nombre="P", rut="ANON-0000009", edad_rango="40-49")
    sesion.add(paciente)
    await sesion.flush()

    episodio = Episodio(
        paciente_id=paciente.id,
        especialidad="Neurología General",
        establecimiento="ESTABLECIMIENTO_SINTETICO_1",
        fecha_ingreso=date(2025, 9, 4),
        fecha_ultimo_movimiento=date(2026, 7, 29),
        es_ges=False,
        plazo_ges_dias=None,
        estado_ruta="derivacion",
        codigo_diagnostico="G20",
        diagnostico="Enfermedad de Parkinson",
        prioridad="Alta Prioridad Clínica",
        estado_revision="PENDIENTE",
        origen_dato="SIGTE",
        clave_maestra="ANON-0000009|2025-09-04|Neurología General",
    )
    sesion.add(episodio)
    await sesion.flush()

    assert episodio.clave_maestra.startswith("ANON-0000009|")
    assert episodio.prioridad == "Alta Prioridad Clínica"
```

Verificar que `from datetime import date` esté entre los imports del archivo; si falta, agregarlo.

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_modelos.py -v`
Expected: FAIL con `TypeError: 'edad_rango' is an invalid keyword argument for Paciente`

- [ ] **Step 3: Ampliar los modelos**

En `app/db/modelos.py`, reemplazar el cuerpo de `Paciente` por:

```python
class Paciente(Base):
    __tablename__ = "paciente"

    id: Mapped[uuid.UUID] = _pk()
    nombre: Mapped[str] = mapped_column(String(200))
    # `rut` es texto y no numero: la maestra entrega un token anonimizado
    # ('ANON-0000001') que no admite calculo de digito verificador.
    rut: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    # Tramo etario, no edad exacta: es lo que entrega la fuente.
    edad_rango: Mapped[str] = mapped_column(String(20))
    # Codigo de prevision sin traducir: el .sql no trae diccionario y una
    # etiqueta inventada en una ficha clinica es peor que un numero.
    prevision: Mapped[str | None] = mapped_column(String(50), nullable=True)
    telefono: Mapped[str | None] = mapped_column(String(50), nullable=True)
    comuna: Mapped[str | None] = mapped_column(String(100), nullable=True)
    region: Mapped[str | None] = mapped_column(String(100), nullable=True)
    sexo: Mapped[str | None] = mapped_column(String(10), nullable=True)

    episodios: Mapped[list["Episodio"]] = relationship(back_populates="paciente")
```

Agregar a `Episodio`, después de `estado_ruta`:

```python
    codigo_diagnostico: Mapped[str | None] = mapped_column(String(20), nullable=True)
    diagnostico: Mapped[str | None] = mapped_column(Text, nullable=True)
    sospecha_diag: Mapped[str | None] = mapped_column(Text, nullable=True)
    motivo_resumen: Mapped[str | None] = mapped_column(Text, nullable=True)
    prioridad: Mapped[str | None] = mapped_column(String(50), nullable=True, index=True)
    estado_revision: Mapped[str | None] = mapped_column(String(50), nullable=True)
    origen_dato: Mapped[str | None] = mapped_column(String(50), nullable=True)
    usuario_creacion: Mapped[str | None] = mapped_column(String(50), nullable=True)
    fecha_creacion_registro: Mapped[date | None] = mapped_column(Date, nullable=True)
    usuario_ultima_modificacion: Mapped[str | None] = mapped_column(String(50), nullable=True)

    # Referencia logica a tabla_maestra_tipo.clave_natural, sin restriccion de
    # FK: una FK real haria fallar el TRUNCATE de cada recarga de staging.
    clave_maestra: Mapped[str | None] = mapped_column(Text, nullable=True, index=True)
```

Agregar a `Hito`, después de `fuente`:

```python
    observacion: Mapped[str | None] = mapped_column(Text, nullable=True)
```

Y hacer `fecha` nullable en `Hito` — un hito puede constar sin fecha conocida:

```python
    fecha: Mapped[date | None] = mapped_column(Date, nullable=True)
```

Reemplazar el cuerpo de `Fuente` por:

```python
class Fuente(Base):
    __tablename__ = "fuente"

    id: Mapped[uuid.UUID] = _pk()
    # `slug` es la identidad estable que referencian hitos e incidencias:
    # renombrar una fuente no debe huerfanar los hitos que respalda.
    slug: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    nombre: Mapped[str] = mapped_column(String(100))
    etiqueta: Mapped[str] = mapped_column(String(200))
    detalle: Mapped[str] = mapped_column(Text, default="")
    salud: Mapped[str] = mapped_column(String(20), default="verde")
    ultima_lectura: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    registros_leidos: Mapped[int] = mapped_column(Integer, default=0)
```

- [ ] **Step 4: Actualizar las fábricas de prueba**

En `tests/fabricas.py`, reemplazar los valores por defecto de `crear_paciente`:

```python
async def crear_paciente(sesion, **kwargs) -> Paciente:
    datos = {
        "nombre": "Rosa Millaray Coñuepan",
        "rut": "ANON-0000001",
        "edad_rango": "60-69",
        "prevision": "1",
    } | kwargs
    paciente = Paciente(**datos)
    sesion.add(paciente)
    await sesion.flush()
    return paciente
```

Y agregar `"prioridad": "Alta Prioridad Clínica"` al diccionario `datos` de `crear_episodio`.

- [ ] **Step 5: Correr toda la batería y arreglar lo que rompió**

Run: `uv run pytest -v`
Expected: los tests nuevos PASAN. Los que usaban `edad=68` o `prevision="FONASA B"` fallan; corregirlos a `edad_rango` y código. Repetir hasta verde.

- [ ] **Step 6: Generar y aplicar la migración**

```bash
uv run alembic revision --autogenerate -m "campos de la maestra en el dominio"
uv run alembic upgrade head
```

Revisar el archivo generado: `alembic` no sabe renombrar, así que va a emitir `drop_column('edad')` + `add_column('edad_rango')`. Con la base vacía de datos reales eso está bien; dejarlo.

- [ ] **Step 7: Commit**

```bash
git add app/db/modelos.py tests/ alembic/versions/
git commit -m "feat: incorporar los campos de la maestra al modelo de dominio"
```

---

## Task 4: Normalizador puro

**Files:**
- Create: `app/ingesta/fila.py`, `app/ingesta/maestra.py`
- Test: `tests/test_normalizador.py`

**Interfaces:**
- Consumes: nada de la base — es una función pura.
- Produces:
  - `FilaMaestra` (dataclass congelada con los 25 campos + `clave_natural`)
  - `EntidadesNormalizadas(paciente: DatosPaciente, episodio: DatosEpisodio, hitos: list[DatosHito])`
  - `normalizar(fila: FilaMaestra) -> EntidadesNormalizadas | Rechazo`
  - `Rechazo(clave_natural: str, motivo: str)`
  - `especialidad_limpia(destino: str | None, establecimiento: str | None) -> str`

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/test_normalizador.py`:

```python
"""El normalizador traduce una fila cruda a entidades del dominio.

Es una funcion pura: recibe datos, devuelve datos, no toca la sesion.
"""

from datetime import date

from app.ingesta.fila import FilaMaestra
from app.ingesta.maestra import Rechazo, especialidad_limpia, normalizar


def fila(**kwargs) -> FilaMaestra:
    datos = {
        "clave_natural": "ANON-0000002|2025-09-04|Neurología General ESTABLECIMIENTO_SINTETICO_1",
        "rut_paciente": "ANON-0000002",
        "nombre_paciente": "PACIENTE PRUEBA 0002",
        "telefono_contacto": "+56 9 00000002",
        "codigo_diagnostico": "G20",
        "diagnostico": "Enfermedad de Parkinson",
        "sospecha_diag": "G20 - ENFERMEDAD DE PARKINSON",
        "motivo_resumen": "Derivacion por sospecha.",
        "prioridad": "Alta Prioridad Clínica",
        "ges": "N",
        "especialidad_destino": "Neurología General ESTABLECIMIENTO_SINTETICO_1",
        "estado_revision": "PENDIENTE",
        "fecha_ingreso_lista": date(2025, 9, 4),
        "fecha_ultima_actualizacion": date(2026, 7, 29),
        "dias_en_espera": 335,
        "alerta_vencimiento": "SI",
        "establecimiento_origen": "ESTABLECIMIENTO_SINTETICO_1",
        "comuna_paciente": "COMUNA_PACIENTE_06",
        "region": "REGION_SINTETICA_1",
        "sexo": 1,
        "edad_rango": "10-19",
        "prevision": 1,
        "origen_dato": "SIGTE",
        "usuario_creacion": "AGENTE_INGESTA_01",
        "fecha_creacion_registro": date(2025, 9, 4),
        "usuario_ultima_modificacion": "AGENTE_INGESTA_01",
    } | kwargs
    return FilaMaestra(**datos)


def test_recorta_el_establecimiento_del_nombre_de_especialidad():
    assert (
        especialidad_limpia("Neurología General ESTABLECIMIENTO_SINTETICO_1", "ESTABLECIMIENTO_SINTETICO_1")
        == "Neurología General"
    )


def test_deja_intacta_la_especialidad_cuando_el_sufijo_no_calza():
    assert (
        especialidad_limpia("Traumatologia general Minsal", "ESTABLECIMIENTO_SINTETICO_1")
        == "Traumatologia general Minsal"
    )


def test_normaliza_una_fila_completa():
    resultado = normalizar(fila())

    assert resultado.paciente.rut == "ANON-0000002"
    assert resultado.paciente.edad_rango == "10-19"
    assert resultado.paciente.prevision == "1"
    assert resultado.paciente.sexo == "1"

    assert resultado.episodio.especialidad == "Neurología General"
    assert resultado.episodio.establecimiento == "ESTABLECIMIENTO_SINTETICO_1"
    assert resultado.episodio.es_ges is False
    assert resultado.episodio.plazo_ges_dias is None
    assert resultado.episodio.prioridad == "Alta Prioridad Clínica"
    assert resultado.episodio.clave_maestra == fila().clave_natural


def test_prevision_nula_queda_nula():
    assert normalizar(fila(prevision=None)).paciente.prevision is None


def test_pendiente_solo_produce_el_hito_de_derivacion():
    hitos = normalizar(fila(estado_revision="PENDIENTE")).hitos

    assert [h.tipo for h in hitos] == ["derivacion"]
    assert hitos[0].fecha == date(2025, 9, 4)
    assert hitos[0].fuente == "SIGTE"


def test_revisado_agrega_el_hito_de_priorizacion():
    hitos = normalizar(fila(estado_revision="REVISADO SECUNDARIA - PERTINENTE")).hitos

    assert [h.tipo for h in hitos] == ["derivacion", "priorizacion"]
    assert hitos[1].fecha == date(2026, 7, 29)


def test_el_estado_de_ruta_es_el_hito_mas_avanzado():
    assert normalizar(fila(estado_revision="PENDIENTE")).episodio.estado_ruta == "derivacion"
    assert normalizar(fila(estado_revision="revisado")).episodio.estado_ruta == "priorizacion"


def test_una_fila_sin_rut_se_rechaza():
    resultado = normalizar(fila(rut_paciente=None))

    assert isinstance(resultado, Rechazo)
    assert "rut" in resultado.motivo.lower()


def test_una_fila_sin_fecha_de_ingreso_se_rechaza():
    assert isinstance(normalizar(fila(fecha_ingreso_lista=None)), Rechazo)


def test_una_fila_con_movimiento_anterior_al_ingreso_se_rechaza():
    resultado = normalizar(fila(fecha_ultima_actualizacion=date(2025, 1, 1)))

    assert isinstance(resultado, Rechazo)
    assert "anterior" in resultado.motivo.lower()
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_normalizador.py -v`
Expected: FAIL con `ModuleNotFoundError: No module named 'app.ingesta.fila'`

- [ ] **Step 3: Implementar la fila**

Crear `app/ingesta/fila.py`:

```python
"""Una fila de la tabla maestra, sin dependencia de SQLAlchemy.

El normalizador trabaja sobre esta dataclass y no sobre el modelo ORM, para que
se pueda probar sin base de datos.
"""

from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True)
class FilaMaestra:
    clave_natural: str
    rut_paciente: str | None
    nombre_paciente: str | None
    telefono_contacto: str | None
    codigo_diagnostico: str | None
    diagnostico: str | None
    sospecha_diag: str | None
    motivo_resumen: str | None
    prioridad: str | None
    ges: str | None
    especialidad_destino: str | None
    estado_revision: str | None
    fecha_ingreso_lista: date | None
    fecha_ultima_actualizacion: date | None
    dias_en_espera: int | None
    alerta_vencimiento: str | None
    establecimiento_origen: str | None
    comuna_paciente: str | None
    region: str | None
    sexo: int | None
    edad_rango: str | None
    prevision: int | None
    origen_dato: str | None
    usuario_creacion: str | None
    fecha_creacion_registro: date | None
    usuario_ultima_modificacion: str | None

    @classmethod
    def desde_orm(cls, fila) -> "FilaMaestra":
        campos = cls.__dataclass_fields__
        return cls(**{nombre: getattr(fila, nombre) for nombre in campos})
```

- [ ] **Step 4: Implementar el normalizador**

Crear `app/ingesta/maestra.py`:

```python
"""Traduce una fila de la tabla maestra al modelo de dominio.

Funcion pura: recibe datos, devuelve datos, no toca la sesion. El upsert vive
en app/ingesta/repositorio.py.
"""

from dataclasses import dataclass
from datetime import date

from app.ingesta.fila import FilaMaestra

#: Estado de revision que significa "todavia nadie lo priorizo".
SIN_REVISAR = "PENDIENTE"
#: Fuente a la que se atribuye un hito cuando la fila no declara su origen.
ORIGEN_DESCONOCIDO = "TABLA_MAESTRA"


@dataclass(frozen=True)
class DatosPaciente:
    rut: str
    nombre: str
    edad_rango: str
    prevision: str | None
    telefono: str | None
    comuna: str | None
    region: str | None
    sexo: str | None


@dataclass(frozen=True)
class DatosHito:
    tipo: str
    fecha: date | None
    fuente: str
    observacion: str | None


@dataclass(frozen=True)
class DatosEpisodio:
    especialidad: str
    establecimiento: str
    fecha_ingreso: date
    fecha_ultimo_movimiento: date
    es_ges: bool
    plazo_ges_dias: int | None
    estado_ruta: str
    codigo_diagnostico: str | None
    diagnostico: str | None
    sospecha_diag: str | None
    motivo_resumen: str | None
    prioridad: str | None
    estado_revision: str | None
    origen_dato: str | None
    usuario_creacion: str | None
    fecha_creacion_registro: date | None
    usuario_ultima_modificacion: str | None
    clave_maestra: str


@dataclass(frozen=True)
class EntidadesNormalizadas:
    paciente: DatosPaciente
    episodio: DatosEpisodio
    hitos: list[DatosHito]


@dataclass(frozen=True)
class Rechazo:
    """Una fila que no se puede normalizar. Se convierte en incidencia."""

    clave_natural: str
    motivo: str


def especialidad_limpia(destino: str | None, establecimiento: str | None) -> str:
    """Quita del nombre de la especialidad el sufijo del establecimiento.

    La maestra entrega 'Neurologia General ESTABLECIMIENTO_SINTETICO_1'. El
    sufijo se recorta solo cuando calza: en 6 de 500 filas no calza, y ahi el
    nombre se conserva entero antes que mutilarlo a ciegas.
    """
    nombre = (destino or "").strip()
    if establecimiento and nombre.endswith(establecimiento):
        nombre = nombre[: -len(establecimiento)].strip()
    return nombre


def _hitos(fila: FilaMaestra) -> list[DatosHito]:
    """Los hitos que el dato permite sostener, y ninguno mas.

    Agendamiento, atencion y egreso quedan ausentes porque ninguna columna los
    reporta. Ese vacio es el hallazgo que la plataforma existe para mostrar.
    """
    fuente = fila.origen_dato or ORIGEN_DESCONOCIDO
    hitos = [
        DatosHito(
            tipo="derivacion",
            fecha=fila.fecha_ingreso_lista,
            fuente=fuente,
            observacion=None,
        )
    ]

    revisado = (fila.estado_revision or "").strip().upper() not in {"", SIN_REVISAR}
    if revisado:
        hitos.append(
            DatosHito(
                tipo="priorizacion",
                fecha=fila.fecha_ultima_actualizacion,
                fuente=fuente,
                observacion=fila.estado_revision,
            )
        )
    return hitos


def _validar(fila: FilaMaestra) -> str | None:
    """Devuelve el motivo del rechazo, o None si la fila sirve."""
    if not (fila.rut_paciente or "").strip():
        return "La fila no trae rut de paciente."
    if fila.fecha_ingreso_lista is None:
        return "La fila no trae fecha de ingreso a la lista."
    if (
        fila.fecha_ultima_actualizacion is not None
        and fila.fecha_ultima_actualizacion < fila.fecha_ingreso_lista
    ):
        return (
            "La fecha de ultima actualizacion es anterior a la de ingreso "
            f"({fila.fecha_ultima_actualizacion} < {fila.fecha_ingreso_lista})."
        )
    return None


def normalizar(fila: FilaMaestra) -> EntidadesNormalizadas | Rechazo:
    motivo = _validar(fila)
    if motivo is not None:
        return Rechazo(clave_natural=fila.clave_natural, motivo=motivo)

    hitos = _hitos(fila)

    paciente = DatosPaciente(
        rut=fila.rut_paciente.strip(),
        nombre=(fila.nombre_paciente or "Sin nombre").strip(),
        edad_rango=(fila.edad_rango or "").strip(),
        # Codigo sin traducir: el .sql no trae diccionario.
        prevision=str(fila.prevision) if fila.prevision is not None else None,
        telefono=fila.telefono_contacto,
        comuna=fila.comuna_paciente,
        region=fila.region,
        sexo=str(fila.sexo) if fila.sexo is not None else None,
    )

    episodio = DatosEpisodio(
        especialidad=especialidad_limpia(fila.especialidad_destino, fila.establecimiento_origen),
        establecimiento=(fila.establecimiento_origen or "").strip(),
        fecha_ingreso=fila.fecha_ingreso_lista,
        fecha_ultimo_movimiento=fila.fecha_ultima_actualizacion or fila.fecha_ingreso_lista,
        es_ges=(fila.ges or "").strip().upper() == "S",
        # La maestra no reporta plazo GES: inventarlo seria fabricar un reloj.
        plazo_ges_dias=None,
        estado_ruta=hitos[-1].tipo,
        codigo_diagnostico=fila.codigo_diagnostico,
        diagnostico=fila.diagnostico,
        sospecha_diag=fila.sospecha_diag,
        motivo_resumen=fila.motivo_resumen,
        prioridad=fila.prioridad,
        estado_revision=fila.estado_revision,
        origen_dato=fila.origen_dato,
        usuario_creacion=fila.usuario_creacion,
        fecha_creacion_registro=fila.fecha_creacion_registro,
        usuario_ultima_modificacion=fila.usuario_ultima_modificacion,
        clave_maestra=fila.clave_natural,
    )

    return EntidadesNormalizadas(paciente=paciente, episodio=episodio, hitos=hitos)
```

- [ ] **Step 5: Correr el test y verificar que pasa**

Run: `uv run pytest tests/test_normalizador.py -v`
Expected: PASS, 11 tests

- [ ] **Step 6: Commit**

```bash
git add app/ingesta/fila.py app/ingesta/maestra.py tests/test_normalizador.py
git commit -m "feat: normalizar una fila de la maestra al modelo de dominio"
```

---

## Task 5: Upsert idempotente, adaptador de fuente y comandos

**Files:**
- Create: `app/ingesta/repositorio.py`, `app/fuentes/tabla_maestra.py`, `app/cli.py`
- Test: `tests/test_ingesta.py`

**Interfaces:**
- Consumes: `normalizar`, `Rechazo`, `FilaMaestra` de la Task 4; `cargar` de la Task 2.
- Produces:
  - `async def ingestar(sesion) -> ResumenIngesta` con `ResumenIngesta(normalizadas: int, rechazadas: int)`
  - `FUENTES_DE_RESPALDO: list[str]`, `SLUG_CONDUCTO: str`
  - `async def asegurar_catalogo(sesion) -> None`
  - `FuenteTablaMaestra` con `leer()` y `salud()`

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/test_ingesta.py`:

```python
"""La ingesta normaliza staging al dominio, sin duplicar ni caerse."""

from pathlib import Path

import sqlalchemy as sa

from app.db.modelos import Episodio, Fuente, Hito, Incidencia, Paciente
from app.ingesta.cargador import cargar
from app.ingesta.repositorio import SLUG_CONDUCTO, ingestar

ARCHIVO = Path(__file__).parent / "datos" / "maestra_minima.sql"


async def test_normaliza_las_filas_de_staging(sesion):
    await cargar(sesion, ARCHIVO)
    resumen = await ingestar(sesion)

    assert resumen.normalizadas == 3
    assert resumen.rechazadas == 0

    pacientes = list(await sesion.scalars(sa.select(Paciente)))
    assert {p.rut for p in pacientes} == {"ANON-0000001", "ANON-0000002", "ANON-0000003"}

    episodios = list(await sesion.scalars(sa.select(Episodio)))
    assert {e.especialidad for e in episodios} == {
        "Ginecología ONCOLÓGICA",
        "Neurología General",
        "Nefrología General",
    }


async def test_correrla_dos_veces_no_duplica(sesion):
    await cargar(sesion, ARCHIVO)
    await ingestar(sesion)
    await ingestar(sesion)

    assert await sesion.scalar(sa.select(sa.func.count()).select_from(Paciente)) == 3
    assert await sesion.scalar(sa.select(sa.func.count()).select_from(Episodio)) == 3
    # Dos con hito de derivacion solamente, uno tambien con priorizacion.
    assert await sesion.scalar(sa.select(sa.func.count()).select_from(Hito)) == 4


async def test_recargar_staging_no_desengancha_al_episodio(sesion):
    """Los row_id se reasignan al recargar; la clave natural no."""
    await cargar(sesion, ARCHIVO)
    await ingestar(sesion)

    await cargar(sesion, ARCHIVO)
    await ingestar(sesion)

    assert await sesion.scalar(sa.select(sa.func.count()).select_from(Episodio)) == 3
    episodio = await sesion.scalar(
        sa.select(Episodio).where(Episodio.clave_maestra.like("ANON-0000002%"))
    )
    assert episodio is not None


async def test_una_fila_invalida_genera_incidencia_y_no_detiene_la_ingesta(sesion):
    await cargar(sesion, ARCHIVO)
    # Se rompe una fila directamente en staging.
    await sesion.execute(
        sa.text(
            "UPDATE tabla_maestra_tipo SET rut_paciente = NULL "
            "WHERE rut_paciente = 'ANON-0000001'"
        )
    )

    resumen = await ingestar(sesion)

    assert resumen.normalizadas == 2
    assert resumen.rechazadas == 1

    incidencias = list(await sesion.scalars(sa.select(Incidencia)))
    assert len(incidencias) == 1
    assert incidencias[0].fuente == SLUG_CONDUCTO
    assert incidencias[0].estado == "abierta"


async def test_registra_el_conducto_y_las_fuentes_de_respaldo(sesion):
    await cargar(sesion, ARCHIVO)
    await ingestar(sesion)

    fuentes = {f.slug: f for f in await sesion.scalars(sa.select(Fuente))}

    assert "TABLA_MAESTRA" in fuentes
    assert {"SIGTE", "AMBULATORIO", "EGRESO_HOSPITALARIO", "UEH"} <= set(fuentes)
    # Las de respaldo no se leen directo: nacen sin lectura y en ambar.
    assert fuentes["SIGTE"].ultima_lectura is None
    assert fuentes["SIGTE"].salud == "ambar"
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_ingesta.py -v`
Expected: FAIL con `ModuleNotFoundError: No module named 'app.ingesta.repositorio'`

- [ ] **Step 3: Implementar el repositorio de ingesta**

Crear `app/ingesta/repositorio.py`:

```python
"""Persiste lo que devuelve el normalizador, sin duplicar.

El upsert va por clave natural para que re-normalizar sea seguro: cuando el
mapeo cambie —y va a cambiar— se vuelve a correr sobre el mismo staging.
"""

from dataclasses import dataclass
from datetime import datetime, timezone

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.modelos import Episodio, Fuente, Hito, Incidencia, Paciente, TablaMaestraTipo
from app.ingesta.fila import FilaMaestra
from app.ingesta.maestra import EntidadesNormalizadas, Rechazo, normalizar

#: La fuente por la que viaja el dato. Es la que se lee y la que reporta salud.
SLUG_CONDUCTO = "TABLA_MAESTRA"

#: Los sistemas que respaldan cada hito. Son los valores de `origen_dato`: un
#: hito lo respalda el sistema que lo reporto, no el archivo por el que viajo.
FUENTES_DE_RESPALDO = ["SIGTE", "AMBULATORIO", "EGRESO_HOSPITALARIO", "UEH"]


@dataclass(frozen=True)
class ResumenIngesta:
    normalizadas: int
    rechazadas: int


async def asegurar_catalogo(sesion: AsyncSession) -> None:
    """Registra el conducto y las fuentes de respaldo si aun no existen."""
    existentes = set(await sesion.scalars(sa.select(Fuente.slug)))

    if SLUG_CONDUCTO not in existentes:
        sesion.add(
            Fuente(
                slug=SLUG_CONDUCTO,
                nombre="Maestra",
                etiqueta="Tabla maestra de listas de espera",
                detalle="Archivo consolidado de derivaciones en espera",
                salud="ambar",
            )
        )

    for slug in FUENTES_DE_RESPALDO:
        if slug in existentes:
            continue
        sesion.add(
            Fuente(
                slug=slug,
                nombre=slug[:12],
                etiqueta=slug.replace("_", " ").capitalize(),
                # Nace sin lectura porque es la verdad: nadie ha leido de ella.
                detalle=f"Respalda hitos a traves de {SLUG_CONDUCTO}; sin lectura directa",
                salud="ambar",
            )
        )

    await sesion.flush()


async def _upsert_paciente(sesion: AsyncSession, datos) -> Paciente:
    paciente = await sesion.scalar(sa.select(Paciente).where(Paciente.rut == datos.rut))
    if paciente is None:
        paciente = Paciente(rut=datos.rut)
        sesion.add(paciente)

    paciente.nombre = datos.nombre
    paciente.edad_rango = datos.edad_rango
    paciente.prevision = datos.prevision
    paciente.telefono = datos.telefono
    paciente.comuna = datos.comuna
    paciente.region = datos.region
    paciente.sexo = datos.sexo
    await sesion.flush()
    return paciente


async def _upsert_episodio(sesion: AsyncSession, paciente: Paciente, datos) -> Episodio:
    episodio = await sesion.scalar(
        sa.select(Episodio).where(Episodio.clave_maestra == datos.clave_maestra)
    )
    if episodio is None:
        episodio = Episodio(clave_maestra=datos.clave_maestra)
        sesion.add(episodio)

    episodio.paciente_id = paciente.id
    for campo in (
        "especialidad", "establecimiento", "fecha_ingreso", "fecha_ultimo_movimiento",
        "es_ges", "plazo_ges_dias", "estado_ruta", "codigo_diagnostico", "diagnostico",
        "sospecha_diag", "motivo_resumen", "prioridad", "estado_revision", "origen_dato",
        "usuario_creacion", "fecha_creacion_registro", "usuario_ultima_modificacion",
    ):
        setattr(episodio, campo, getattr(datos, campo))
    await sesion.flush()
    return episodio


async def _upsert_hitos(sesion: AsyncSession, episodio: Episodio, hitos) -> None:
    existentes = {
        (h.tipo, h.fuente): h
        for h in await sesion.scalars(sa.select(Hito).where(Hito.episodio_id == episodio.id))
    }
    for datos in hitos:
        hito = existentes.get((datos.tipo, datos.fuente))
        if hito is None:
            hito = Hito(episodio_id=episodio.id, tipo=datos.tipo, fuente=datos.fuente)
            sesion.add(hito)
        hito.fecha = datos.fecha
        hito.observacion = datos.observacion
    await sesion.flush()


async def _registrar_rechazo(sesion: AsyncSession, rechazo: Rechazo) -> None:
    """Una fila mala no detiene la ingesta: se anota y se sigue.

    Una carga que se cae entera por una fila esconde las otras 499.
    """
    ya_existe = await sesion.scalar(
        sa.select(Incidencia).where(
            Incidencia.fuente == SLUG_CONDUCTO,
            Incidencia.motivo == f"{rechazo.clave_natural}: {rechazo.motivo}",
        )
    )
    if ya_existe is not None:
        return
    sesion.add(
        Incidencia(
            fuente=SLUG_CONDUCTO,
            episodio_id=None,
            motivo=f"{rechazo.clave_natural}: {rechazo.motivo}",
            estado="abierta",
        )
    )
    await sesion.flush()


async def ingestar(sesion: AsyncSession) -> ResumenIngesta:
    """Normaliza todo staging al dominio. Idempotente."""
    await asegurar_catalogo(sesion)

    normalizadas = 0
    rechazadas = 0

    for cruda in await sesion.scalars(sa.select(TablaMaestraTipo).order_by(TablaMaestraTipo.row_id)):
        resultado = normalizar(FilaMaestra.desde_orm(cruda))

        if isinstance(resultado, Rechazo):
            await _registrar_rechazo(sesion, resultado)
            rechazadas += 1
            continue

        paciente = await _upsert_paciente(sesion, resultado.paciente)
        episodio = await _upsert_episodio(sesion, paciente, resultado.episodio)
        await _upsert_hitos(sesion, episodio, resultado.hitos)
        normalizadas += 1

    conducto = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == SLUG_CONDUCTO))
    conducto.ultima_lectura = datetime.now(timezone.utc)
    conducto.registros_leidos = normalizadas
    conducto.salud = "verde" if rechazadas == 0 else "ambar"
    await sesion.flush()

    return ResumenIngesta(normalizadas=normalizadas, rechazadas=rechazadas)
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `uv run pytest tests/test_ingesta.py -v`
Expected: PASS, 5 tests

- [ ] **Step 5: Implementar el adaptador de fuente**

Crear `app/fuentes/tabla_maestra.py`:

```python
"""Adaptador de fuente sobre la tabla maestra.

Implementa el mismo Protocol que FuenteArchivos para que los agentes no se
enteren de que hay una fuente nueva.
"""

from collections.abc import Iterator

import sqlalchemy as sa
from sqlalchemy.orm import Session

from app.fuentes.base import RegistroCrudo, SaludFuente
from app.ingesta.repositorio import SLUG_CONDUCTO


class FuenteTablaMaestra:
    """Emite cada fila de staging como registro crudo."""

    def __init__(self, sesion: Session, nombre: str = SLUG_CONDUCTO) -> None:
        self.sesion = sesion
        self.nombre = nombre
        self._leidos = 0
        self._hubo_lectura = False

    def leer(self) -> Iterator[RegistroCrudo]:
        from app.db.modelos import TablaMaestraTipo

        self._leidos = 0
        self._hubo_lectura = True
        filas = self.sesion.scalars(
            sa.select(TablaMaestraTipo).order_by(TablaMaestraTipo.row_id)
        )
        for fila in filas:
            self._leidos += 1
            yield RegistroCrudo(
                fuente=self.nombre,
                ruta=f"tabla_maestra_tipo#{fila.clave_natural}",
                contenido=(
                    f"{fila.rut_paciente} | {fila.nombre_paciente} | "
                    f"{fila.especialidad_destino} | ingreso {fila.fecha_ingreso_lista} | "
                    f"{fila.diagnostico} | prioridad {fila.prioridad} | "
                    f"estado {fila.estado_revision}"
                ),
            )

    def salud(self) -> SaludFuente:
        if not self._hubo_lectura or self._leidos == 0:
            estado = "ambar"
        else:
            estado = "verde"
        return SaludFuente(nombre=self.nombre, salud=estado, registros_leidos=self._leidos)
```

- [ ] **Step 6: Implementar los comandos**

Crear `app/cli.py`:

```python
"""Comandos de operacion. Se invocan con `uv run python -m app.cli <comando>`."""

import asyncio
import sys
from pathlib import Path

from app.config import obtener_ajustes
from app.db.sesion import crear_session_factory
from app.ingesta.cargador import cargar
from app.ingesta.repositorio import ingestar


async def _cargar_maestra(ruta: Path) -> None:
    factory = crear_session_factory(obtener_ajustes().database_url)
    async with factory() as sesion:
        total = await cargar(sesion, ruta)
        await sesion.commit()
    print(f"Filas cargadas en staging: {total}")


async def _ingestar_maestra() -> None:
    factory = crear_session_factory(obtener_ajustes().database_url)
    async with factory() as sesion:
        resumen = await ingestar(sesion)
        await sesion.commit()
    print(f"Normalizadas: {resumen.normalizadas} · rechazadas: {resumen.rechazadas}")


def main() -> None:
    if len(sys.argv) < 2:
        print("Uso: python -m app.cli [cargar-maestra <ruta> | ingestar-maestra]")
        raise SystemExit(2)

    comando = sys.argv[1]
    if comando == "cargar-maestra":
        if len(sys.argv) < 3:
            print("Falta la ruta del archivo .sql")
            raise SystemExit(2)
        asyncio.run(_cargar_maestra(Path(sys.argv[2])))
    elif comando == "ingestar-maestra":
        asyncio.run(_ingestar_maestra())
    else:
        print(f"Comando desconocido: {comando}")
        raise SystemExit(2)


if __name__ == "__main__":
    main()
```

- [ ] **Step 7: Correr la ingesta real de punta a punta**

```bash
docker compose up -d db
uv run alembic upgrade head
uv run python -m app.cli cargar-maestra ../TABLA_MAESTRA_TIPO.sql
uv run python -m app.cli ingestar-maestra
```

Expected: `Filas cargadas en staging: 500` y luego `Normalizadas: 500 · rechazadas: 0`.

Verificar los conteos:

```bash
docker exec api-db-1 psql -U talacea -d talacea -c \
  "SELECT (SELECT count(*) FROM paciente) AS pacientes,
          (SELECT count(*) FROM episodio) AS episodios,
          (SELECT count(*) FROM hito) AS hitos,
          (SELECT count(*) FROM fuente) AS fuentes;"
```

Expected: 500 pacientes, 500 episodios, 533 hitos (500 de derivación + 33 de priorización), 5 fuentes.

- [ ] **Step 8: Correr toda la batería**

Run: `uv run pytest -v && uv run ruff check .`
Expected: todo PASS, sin hallazgos de ruff.

- [ ] **Step 9: Commit**

```bash
git add app/ingesta/repositorio.py app/fuentes/tabla_maestra.py app/cli.py tests/test_ingesta.py
git commit -m "feat: ingestar la maestra al dominio de forma idempotente"
```

---

# Fase 2 — Dominio y contrato en `api`

> Rutas relativas a `/Users/muruna/Documents/talacea/api`.

## Task 6: Regla de riesgo con espera y prioridad

**Files:**
- Modify: `app/dominio/riesgo.py`
- Test: `tests/test_dominio.py`

**Interfaces:**
- Produces: `DIAS_ESPERA_ALERTA = 90`, `PRIORIDAD_ALTA = "Alta Prioridad Clínica"`; `EpisodioLike` gana `prioridad: str | None`; `clasificar_riesgo` sin cambio de firma.

- [ ] **Step 1: Escribir el test que falla**

Agregar al final de `tests/test_dominio.py`:

```python
from datetime import date

from app.dominio.riesgo import clasificar_riesgo


class EpisodioFalso:
    """Satisface EpisodioLike sin tocar la base."""

    def __init__(self, **kwargs):
        self.fecha_ingreso = kwargs.get("fecha_ingreso", date(2026, 7, 1))
        self.es_ges = kwargs.get("es_ges", False)
        self.plazo_ges_dias = kwargs.get("plazo_ges_dias")
        self.fecha_ultimo_movimiento = kwargs.get("fecha_ultimo_movimiento", date(2026, 8, 1))
        self.prioridad = kwargs.get("prioridad", "Alta Prioridad Clínica")


HOY_RIESGO = date(2026, 8, 5)


def test_prioridad_alta_con_espera_larga_es_rojo():
    episodio = EpisodioFalso(fecha_ingreso=date(2025, 9, 4), prioridad="Alta Prioridad Clínica")
    assert clasificar_riesgo(episodio, HOY_RIESGO) == "rojo"


def test_prioridad_alta_con_espera_corta_no_es_rojo():
    episodio = EpisodioFalso(
        fecha_ingreso=date(2026, 7, 20),
        fecha_ultimo_movimiento=date(2026, 8, 1),
        prioridad="Alta Prioridad Clínica",
    )
    assert clasificar_riesgo(episodio, HOY_RIESGO) == "verde"


def test_el_cronico_sin_prioridad_alta_es_ambar_aunque_lo_hayan_movido_ayer():
    """El caso que motivo el eje de espera en el ambar.

    Con el ambar mirando solo movimiento, un episodio de 397 dias de espera
    tocado hace 21 salia verde. Es justo el paciente que hay que levantar.
    """
    episodio = EpisodioFalso(
        fecha_ingreso=date(2025, 7, 4),
        fecha_ultimo_movimiento=date(2026, 7, 15),
        prioridad="Mediana Prioridad Clínica",
    )
    assert clasificar_riesgo(episodio, HOY_RIESGO) == "ambar"


def test_sin_movimiento_prolongado_es_ambar():
    episodio = EpisodioFalso(
        fecha_ingreso=date(2026, 7, 20),
        fecha_ultimo_movimiento=date(2026, 6, 1),
        prioridad="Baja Prioridad Clínica",
    )
    assert clasificar_riesgo(episodio, HOY_RIESGO) == "ambar"


def test_el_rojo_del_ges_sigue_teniendo_prioridad():
    episodio = EpisodioFalso(
        fecha_ingreso=date(2026, 7, 20),
        es_ges=True,
        plazo_ges_dias=10,
        prioridad="Baja Prioridad Clínica",
    )
    assert clasificar_riesgo(episodio, HOY_RIESGO) == "rojo"


def test_sin_prioridad_declarada_no_es_rojo_por_espera():
    """Un episodio nacido fuera de la maestra no trae prioridad."""
    episodio = EpisodioFalso(fecha_ingreso=date(2025, 9, 4), prioridad=None)
    assert clasificar_riesgo(episodio, HOY_RIESGO) == "ambar"
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_dominio.py -v -k riesgo or prioridad`
Expected: FAIL — `clasificar_riesgo` devuelve `"verde"` donde se espera `"rojo"` o `"ambar"`.

- [ ] **Step 3: Ampliar la regla**

En `app/dominio/riesgo.py`, agregar junto a las constantes existentes:

```python
#: Dias de espera a partir de los cuales el caso escala.
DIAS_ESPERA_ALERTA = 90
#: Valor de `prioridad` en la maestra que marca urgencia clinica.
PRIORIDAD_ALTA = "Alta Prioridad Clínica"
```

Agregar `prioridad: str | None` al `Protocol` `EpisodioLike`, después de `fecha_ultimo_movimiento`.

Reemplazar `clasificar_riesgo` por:

```python
def clasificar_riesgo(episodio: EpisodioLike, hoy: date) -> Riesgo:
    """Semaforo del episodio.

    Rojo si el plazo GES esta vencido o por vencer, o si es prioridad alta y
    lleva mas de DIAS_ESPERA_ALERTA esperando. Ambar si espera de mas sin ser
    prioridad alta, o si lleva mas de DIAS_SIN_MOVIMIENTO_ALERTA sin moverse.

    El ambar mira dias de espera y no solo movimiento: si mirara solo
    movimiento, un caso cronico con actividad cosmetica se escaparia por el
    hueco entre los dos colores. Sobre las 500 filas de la maestra, con el
    ambar limitado a movimiento habia 16 episodios de mas de 180 dias en
    verde; el peor esperaba hace 397 y lo habian tocado hacia 21.
    """
    ges = estado_ges(episodio, hoy)
    if ges.aplica:
        assert ges.dia_actual is not None and ges.plazo is not None
        if ges.vencido or (ges.plazo - ges.dia_actual) <= DIAS_ALERTA_GES:
            return "rojo"

    espera = dias_espera(episodio, hoy)
    es_alta = getattr(episodio, "prioridad", None) == PRIORIDAD_ALTA

    if es_alta and espera > DIAS_ESPERA_ALERTA:
        return "rojo"

    if espera > DIAS_ESPERA_ALERTA:
        return "ambar"

    sin_movimiento = (hoy - episodio.fecha_ultimo_movimiento).days
    if sin_movimiento > DIAS_SIN_MOVIMIENTO_ALERTA:
        return "ambar"

    return "verde"
```

- [ ] **Step 4: Correr el test y verificar que pasa**

Run: `uv run pytest tests/test_dominio.py -v`
Expected: PASS

- [ ] **Step 5: Verificar la distribución contra los datos reales**

```bash
uv run python -c "
import asyncio, sqlalchemy as sa
from collections import Counter
from datetime import date
from app.config import obtener_ajustes
from app.db.sesion import crear_session_factory
from app.db.modelos import Episodio
from app.dominio.riesgo import clasificar_riesgo

async def main():
    factory = crear_session_factory(obtener_ajustes().database_url)
    async with factory() as sesion:
        episodios = list(await sesion.scalars(sa.select(Episodio)))
    print(Counter(clasificar_riesgo(e, date(2026, 8, 5)) for e in episodios))

asyncio.run(main())
"
```

Expected: `Counter({'rojo': 376, 'verde': 107, 'ambar': 17})`. Si no calza, la regla no quedó como el spec.

- [ ] **Step 6: Commit**

```bash
git add app/dominio/riesgo.py tests/test_dominio.py
git commit -m "feat: sumar espera y prioridad clinica a la regla de riesgo"
```

---

## Task 7: Contrato de salida ampliado

**Files:**
- Modify: `app/api/esquemas.py`, `app/api/lectura.py`
- Modify: `app/dominio/trazabilidad.py`
- Test: `tests/test_lectura.py`

**Interfaces:**
- Produces:
  - `PacienteSalida` con `edad_rango`, `telefono`, `comuna`, `region`, `sexo`, `prevision: str | None`
  - `EpisodioSalida` con los campos clínicos, `estado_revision`, `origen_dato`, `dias_sin_movimiento`
  - `CoberturaSalida` con `fecha`, `presente`
  - `CoberturaCompleta(filas, columnas, porcentaje, inconsistencias)`
  - `ResumenEspecialidad(nombre, total, rojos)` y `ListasSalida(especialidades, items)`
  - `cobertura_fuentes` devuelve una fila por cada uno de los cinco hitos de la ruta

- [ ] **Step 1: Escribir el test que falla**

Agregar a `tests/test_lectura.py`:

```python
async def test_la_ficha_expone_los_campos_de_la_maestra(cliente, sesion):
    from tests.fabricas import crear_episodio, crear_paciente

    paciente = await crear_paciente(sesion, rut="ANON-0000123", edad_rango="70-79", sexo="2")
    await crear_episodio(sesion, paciente, diagnostico="Enfermedad de Parkinson")

    respuesta = await cliente.get(f"/pacientes/{paciente.id}")
    cuerpo = respuesta.json()

    assert respuesta.status_code == 200
    assert cuerpo["paciente"]["edad_rango"] == "70-79"
    assert cuerpo["paciente"]["sexo"] == "2"
    assert cuerpo["episodios"][0]["diagnostico"] == "Enfermedad de Parkinson"
    assert "dias_sin_movimiento" in cuerpo["episodios"][0]


async def test_la_cobertura_trae_las_cinco_filas_de_la_ruta(cliente, sesion):
    from tests.fabricas import crear_episodio, crear_paciente

    paciente = await crear_paciente(sesion, rut="ANON-0000124")
    await crear_episodio(sesion, paciente)

    cuerpo = (await cliente.get(f"/pacientes/{paciente.id}")).json()
    cobertura = cuerpo["cobertura"]

    assert [f["tipo"] for f in cobertura["filas"]] == [
        "derivacion", "priorizacion", "agendamiento", "atencion", "egreso",
    ]
    assert cobertura["porcentaje"] == 0
    assert all(f["presente"] is False for f in cobertura["filas"])


async def test_listas_agrupa_por_especialidad(cliente, sesion):
    from tests.fabricas import crear_episodio, crear_paciente

    uno = await crear_paciente(sesion, rut="ANON-0000125")
    otro = await crear_paciente(sesion, rut="ANON-0000126")
    await crear_episodio(sesion, uno, especialidad="Neurología General")
    await crear_episodio(sesion, otro, especialidad="Neurología General")

    cuerpo = (await cliente.get("/listas")).json()
    resumen = {e["nombre"]: e for e in cuerpo["especialidades"]}

    assert resumen["Neurología General"]["total"] == 2
    assert "rojos" in resumen["Neurología General"]
    assert len(cuerpo["items"]) == 2
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_lectura.py -v`
Expected: FAIL con `KeyError: 'edad_rango'` y `TypeError: list indices must be str` en `/listas`.

- [ ] **Step 3: Ampliar la cobertura del dominio**

En `app/dominio/trazabilidad.py`, agregar arriba:

```python
#: La ruta completa del paciente. La cobertura devuelve una fila por cada uno,
#: incluso los que ninguna fuente reporto: el vacio se ve como celda faltante,
#: no como ausencia de fila.
HITOS = ("derivacion", "priorizacion", "agendamiento", "atencion", "egreso")
```

Reemplazar el `return` de `cobertura_fuentes` por una comprensión sobre `HITOS` en vez de sobre `orden`, conservando el resto de la función:

```python
    return [
        CoberturaHito(
            tipo=tipo,
            fuentes=frozenset(por_tipo[tipo][0]) if tipo in por_tipo else frozenset(),
            inconsistente=len(por_tipo[tipo][1]) > 1 if tipo in por_tipo else False,
        )
        for tipo in HITOS
    ]
```

Eliminar la lista `orden` y la línea que la puebla, ya sin uso.

- [ ] **Step 4: Ampliar los esquemas**

En `app/api/esquemas.py`, reemplazar `PacienteSalida`, `EpisodioSalida` y `CoberturaSalida`, y agregar los tres esquemas nuevos:

```python
class PacienteSalida(BaseModel):
    model_config = DESDE_ORM

    id: uuid.UUID
    nombre: str
    rut: str
    edad_rango: str
    # Codigo sin traducir: el origen no trae diccionario.
    prevision: str | None
    telefono: str | None = None
    comuna: str | None = None
    region: str | None = None
    sexo: str | None = None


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
    dias_sin_movimiento: int
    riesgo: Riesgo
    ges_vencido: bool
    estado_ruta: str
    codigo_diagnostico: str | None = None
    diagnostico: str | None = None
    sospecha_diag: str | None = None
    motivo_resumen: str | None = None
    prioridad: str | None = None
    estado_revision: str | None = None
    origen_dato: str | None = None


class CoberturaSalida(BaseModel):
    tipo: str
    fuentes: list[str]
    inconsistente: bool
    fecha: date | None = None
    presente: bool = False


class CoberturaCompleta(BaseModel):
    filas: list[CoberturaSalida]
    columnas: list["FuenteSalida"]
    #: Hitos con al menos una fuente, sobre el total de la ruta.
    porcentaje: int
    inconsistencias: int


class ResumenEspecialidad(BaseModel):
    nombre: str
    total: int
    rojos: int


class ListasSalida(BaseModel):
    especialidades: list[ResumenEspecialidad]
    items: list[EpisodioSalida]
```

Cambiar `FichaPaciente.cobertura` a `CoberturaCompleta`, y mover la definición de `FuenteSalida` **arriba** de `CoberturaCompleta` para que la referencia resuelva. Ampliar `FuenteSalida`:

```python
class FuenteSalida(BaseModel):
    model_config = DESDE_ORM

    id: uuid.UUID
    slug: str
    nombre: str
    etiqueta: str
    detalle: str
    salud: str
    ultima_lectura: datetime | None
    registros_leidos: int
```

- [ ] **Step 5: Ajustar los endpoints**

En `app/api/lectura.py`, reemplazar `_a_salida` para incluir los campos nuevos:

```python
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
        dias_sin_movimiento=(dia - episodio.fecha_ultimo_movimiento).days,
        riesgo=clasificar_riesgo(episodio, dia),
        ges_vencido=estado_ges(episodio, dia).vencido,
        estado_ruta=episodio.estado_ruta,
        codigo_diagnostico=episodio.codigo_diagnostico,
        diagnostico=episodio.diagnostico,
        sospecha_diag=episodio.sospecha_diag,
        motivo_resumen=episodio.motivo_resumen,
        prioridad=episodio.prioridad,
        estado_revision=episodio.estado_revision,
        origen_dato=episodio.origen_dato,
    )
```

Reemplazar la construcción de `cobertura` en `ficha_paciente`:

```python
    fecha_por_tipo = {h.tipo: h.fecha for h in hitos}
    columnas = await repos.listar_fuentes(sesion)
    filas = [
        CoberturaSalida(
            tipo=c.tipo,
            fuentes=sorted(c.fuentes),
            inconsistente=c.inconsistente,
            fecha=fecha_por_tipo.get(c.tipo),
            presente=bool(c.fuentes),
        )
        for c in cobertura_fuentes(hitos)
    ]
    respaldadas = sum(1 for f in filas if f.presente)

    return FichaPaciente(
        paciente=PacienteSalida.model_validate(paciente, from_attributes=True),
        episodios=[_a_salida(e, dia) for e in episodios],
        cobertura=CoberturaCompleta(
            filas=filas,
            columnas=[FuenteSalida.model_validate(f, from_attributes=True) for f in columnas],
            porcentaje=round(respaldadas / len(filas) * 100),
            inconsistencias=sum(1 for f in filas if f.inconsistente),
        ),
    )
```

Reemplazar el endpoint `/listas`:

```python
@router.get("/listas", response_model=ListasSalida)
async def listas(
    especialidad: str | None = None, sesion: AsyncSession = Depends(obtener_sesion)
):
    dia = hoy()
    todos = [_a_salida(e, dia) for e in await repos.listar_episodios(sesion)]

    nombres = sorted({s.especialidad for s in todos})
    especialidades = [
        ResumenEspecialidad(
            nombre=nombre,
            total=sum(1 for s in todos if s.especialidad == nombre),
            rojos=sum(1 for s in todos if s.especialidad == nombre and s.riesgo == "rojo"),
        )
        for nombre in nombres
    ]

    items = todos if especialidad is None else [s for s in todos if s.especialidad == especialidad]
    return ListasSalida(especialidades=especialidades, items=items)
```

Actualizar los imports del módulo para incluir `CoberturaCompleta`, `ListasSalida` y `ResumenEspecialidad`.

- [ ] **Step 6: Correr toda la batería y arreglar lo que rompió**

Run: `uv run pytest -v`
Expected: PASS. Los tests que leían `/listas` como lista plana ahora leen `cuerpo["items"]`; corregirlos.

- [ ] **Step 7: Commit**

```bash
git add app/api/ app/dominio/trazabilidad.py tests/
git commit -m "feat: ampliar el contrato de lectura con los campos de la maestra"
```

---

## Task 8: Endpoints nuevos de propuestas y fuentes

**Files:**
- Modify: `app/api/lectura.py`, `app/api/esquemas.py`, `app/db/repos.py`, `app/main.py`
- Create: `app/api/fuentes.py`
- Test: `tests/test_fuentes.py`, `tests/test_lectura.py`

**Interfaces:**
- Produces:
  - `GET /propuestas?estado=` → `list[PropuestaSalida]`, resueltas primero por `resuelta_en` descendente
  - `POST /fuentes` con cuerpo `FuenteNueva(nombre, etiqueta, detalle)` → `FuenteSalida`, 409 si el slug ya existe
  - `GET /fuentes` → `list[FuenteConIncidencias]`
  - `slug_desde_nombre(nombre: str) -> str` en `app/fuentes/base.py`

- [ ] **Step 1: Escribir el test que falla**

Agregar a `tests/test_fuentes.py`:

```python
from app.fuentes.base import slug_desde_nombre


def test_el_slug_normaliza_acentos_y_espacios():
    assert slug_desde_nombre("Ficha Clínica") == "FICHA_CLINICA"
    assert slug_desde_nombre("  SIGTE  ") == "SIGTE"


async def test_crear_una_fuente(cliente):
    respuesta = await cliente.post(
        "/fuentes",
        json={"nombre": "Ficha", "etiqueta": "Ficha clínica del hospital", "detalle": "Hitos de atención"},
    )
    cuerpo = respuesta.json()

    assert respuesta.status_code == 201
    assert cuerpo["slug"] == "FICHA"
    # Nace sin lectura: no se le inventa una salud que todavia no probo.
    assert cuerpo["salud"] == "ambar"
    assert cuerpo["ultima_lectura"] is None


async def test_no_se_puede_repetir_el_slug(cliente):
    cuerpo = {"nombre": "Ficha", "etiqueta": "Ficha clínica", "detalle": ""}
    await cliente.post("/fuentes", json=cuerpo)
    respuesta = await cliente.post("/fuentes", json=cuerpo)

    assert respuesta.status_code == 409
    assert respuesta.json()["error"] == "fuente_duplicada"


async def test_las_fuentes_traen_sus_incidencias_abiertas(cliente, sesion):
    from app.db.modelos import Fuente, Incidencia

    sesion.add(Fuente(slug="SIGTE", nombre="SIGTE", etiqueta="SIGTE", detalle="", salud="ambar"))
    await sesion.flush()
    sesion.add(Incidencia(fuente="SIGTE", motivo="Fila sin rut", estado="abierta"))
    sesion.add(Incidencia(fuente="SIGTE", motivo="Ya resuelta", estado="resuelta"))
    await sesion.flush()

    cuerpo = (await cliente.get("/fuentes")).json()
    sigte = next(f for f in cuerpo if f["slug"] == "SIGTE")

    assert [i["motivo"] for i in sigte["incidencias"]] == ["Fila sin rut"]
```

Agregar a `tests/test_lectura.py`:

```python
async def test_propuestas_resueltas_en_orden_de_auditoria(cliente, sesion):
    from datetime import datetime, timezone

    from tests.fabricas import crear_episodio, crear_paciente, crear_propuesta

    paciente = await crear_paciente(sesion, rut="ANON-0000127")
    episodio = await crear_episodio(sesion, paciente)
    await crear_propuesta(
        sesion, episodio, estado="aprobada",
        resuelta_en=datetime(2026, 7, 1, tzinfo=timezone.utc), motivo="antigua",
    )
    await crear_propuesta(
        sesion, episodio, estado="rechazada",
        resuelta_en=datetime(2026, 8, 1, tzinfo=timezone.utc), motivo="reciente",
    )
    await crear_propuesta(sesion, episodio, estado="pendiente", motivo="sin resolver")

    cuerpo = (await cliente.get("/propuestas?estado=resueltas")).json()

    assert [p["motivo"] for p in cuerpo] == ["reciente", "antigua"]
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_fuentes.py tests/test_lectura.py -v`
Expected: FAIL con `ImportError: cannot import name 'slug_desde_nombre'` y 404 en `POST /fuentes`.

- [ ] **Step 3: Implementar el slug**

Agregar al final de `app/fuentes/base.py`:

```python
import re
import unicodedata


def slug_desde_nombre(nombre: str) -> str:
    """Identidad estable de una fuente, derivada de su nombre corto.

    Vive en `api` y no en `web` porque dos generadores del mismo identificador
    en dos lenguajes divergen en el primer caso con acento.
    """
    sin_acentos = "".join(
        c for c in unicodedata.normalize("NFD", nombre) if unicodedata.category(c) != "Mn"
    )
    return re.sub(r"[^A-Z0-9]+", "_", sin_acentos.strip().upper()).strip("_")
```

- [ ] **Step 4: Implementar los endpoints**

Crear `app/api/fuentes.py`:

```python
"""Alta de fuentes en el catalogo del Recolector."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.esquemas import FuenteNueva, FuenteSalida
from app.db.modelos import Fuente
from app.db.sesion import obtener_sesion
from app.fuentes.base import slug_desde_nombre

router = APIRouter(tags=["fuentes"])


@router.post("/fuentes", response_model=FuenteSalida, status_code=201)
async def crear_fuente(
    entrada: FuenteNueva, sesion: AsyncSession = Depends(obtener_sesion)
):
    """Registra una fuente nueva.

    Nace en ambar y sin lectura: no se le inventa un estado saludable que
    todavia no probo.
    """
    slug = slug_desde_nombre(entrada.nombre)
    if not slug:
        raise HTTPException(
            status_code=422,
            detail={"error": "nombre_invalido", "detalle": "El nombre no produce un slug."},
        )

    existente = await sesion.scalar(select(Fuente).where(Fuente.slug == slug))
    if existente is not None:
        raise HTTPException(
            status_code=409,
            detail={"error": "fuente_duplicada", "detalle": slug},
        )

    fuente = Fuente(
        slug=slug,
        nombre=entrada.nombre.strip(),
        etiqueta=entrada.etiqueta.strip(),
        detalle=entrada.detalle.strip() or "Conectada, sin primera lectura",
        salud="ambar",
    )
    sesion.add(fuente)
    await sesion.flush()
    return FuenteSalida.model_validate(fuente, from_attributes=True)
```

Agregar a `app/api/esquemas.py`:

```python
class FuenteNueva(BaseModel):
    nombre: str = Field(min_length=1, max_length=12)
    etiqueta: str = Field(min_length=1, max_length=80)
    detalle: str = Field(default="", max_length=200)


class FuenteConIncidencias(FuenteSalida):
    incidencias: list[IncidenciaSalida] = []
```

Agregar `Field` al import de `pydantic` y mover `IncidenciaSalida` arriba de `FuenteConIncidencias`.

En `app/api/lectura.py`, reemplazar el endpoint `/fuentes` y agregar `/propuestas`:

```python
@router.get("/fuentes", response_model=list[FuenteConIncidencias])
async def fuentes(sesion: AsyncSession = Depends(obtener_sesion)):
    catalogo = await repos.listar_fuentes(sesion)
    abiertas = await repos.listar_incidencias(sesion, estado="abierta")

    por_fuente: dict[str, list] = {}
    for incidencia in abiertas:
        por_fuente.setdefault(incidencia.fuente, []).append(
            IncidenciaSalida.model_validate(incidencia, from_attributes=True)
        )

    return [
        FuenteConIncidencias(
            **FuenteSalida.model_validate(f, from_attributes=True).model_dump(),
            incidencias=por_fuente.get(f.slug, []),
        )
        for f in catalogo
    ]


@router.get("/propuestas", response_model=list[PropuestaSalida])
async def propuestas(
    estado: str | None = None, sesion: AsyncSession = Depends(obtener_sesion)
):
    """Propuestas del catalogo. `estado=resueltas` devuelve el registro de auditoria.

    El orden de las resueltas es el de la auditoria: lo mas reciente primero.
    """
    if estado == "resueltas":
        return await repos.listar_propuestas_resueltas(sesion)
    return await repos.listar_propuestas(sesion, estado=estado)
```

Agregar a `app/db/repos.py`:

```python
async def listar_propuestas_resueltas(sesion: AsyncSession) -> list[Propuesta]:
    """Registro de auditoria: lo resuelto, lo mas reciente primero."""
    resultado = await sesion.scalars(
        sa.select(Propuesta)
        .where(Propuesta.estado != "pendiente")
        .order_by(Propuesta.resuelta_en.desc().nullslast())
    )
    return list(resultado)
```

En `app/main.py`, importar `fuentes` desde `app.api` y agregar `app.include_router(fuentes.router)`.

- [ ] **Step 5: Correr los tests y verificar que pasan**

Run: `uv run pytest tests/test_fuentes.py tests/test_lectura.py -v`
Expected: PASS

- [ ] **Step 6: Ajustar la ingesta al slug del catálogo**

En `app/ingesta/repositorio.py`, `asegurar_catalogo` ya crea las fuentes con `slug`. Verificar que `Fuente(...)` incluya `nombre`, `etiqueta` y `detalle`, que ahora son obligatorios.

Run: `uv run pytest -v && uv run ruff check .`
Expected: todo PASS.

- [ ] **Step 7: Commit**

```bash
git add app/ tests/
git commit -m "feat: agregar el alta de fuentes y el listado de propuestas resueltas"
```

---

## Task 9: `/cola` y `/metricas` sobre el contrato nuevo

**Files:**
- Modify: `app/api/lectura.py`, `app/api/esquemas.py`
- Test: `tests/test_lectura.py`

**Interfaces:**
- Produces:
  - `GET /cola?riesgo=` → `list[ItemCola]` con **todos** los episodios, ordenados rojo → ámbar → verde y, a igual riesgo, por espera descendente
  - `Metricas(en_espera, fuera_de_plazo, sin_movimiento, trazabilidad_ok, propuestas_pendientes)`

- [ ] **Step 1: Escribir el test que falla**

Agregar a `tests/test_lectura.py`:

```python
async def test_la_cola_trae_todos_los_episodios_ordenados_por_riesgo(cliente, sesion):
    from datetime import date

    from tests.fabricas import crear_episodio, crear_paciente

    tranquilo = await crear_paciente(sesion, rut="ANON-0000201")
    urgente = await crear_paciente(sesion, rut="ANON-0000202")
    await crear_episodio(
        sesion, tranquilo, fecha_ingreso=date(2026, 8, 1),
        fecha_ultimo_movimiento=date(2026, 8, 1), prioridad="Baja Prioridad Clínica",
    )
    await crear_episodio(
        sesion, urgente, fecha_ingreso=date(2025, 9, 4),
        fecha_ultimo_movimiento=date(2026, 8, 1), prioridad="Alta Prioridad Clínica",
    )

    cuerpo = (await cliente.get("/cola")).json()

    assert len(cuerpo) == 2
    assert cuerpo[0]["riesgo"] == "rojo"
    assert cuerpo[0]["episodio"]["paciente_id"] == str(urgente.id)


async def test_la_cola_filtra_por_riesgo(cliente, sesion):
    from datetime import date

    from tests.fabricas import crear_episodio, crear_paciente

    paciente = await crear_paciente(sesion, rut="ANON-0000203")
    await crear_episodio(
        sesion, paciente, fecha_ingreso=date(2025, 9, 4), prioridad="Alta Prioridad Clínica"
    )

    assert len((await cliente.get("/cola?riesgo=rojo")).json()) == 1
    assert len((await cliente.get("/cola?riesgo=verde")).json()) == 0


async def test_las_metricas_traen_trazabilidad(cliente, sesion):
    from tests.fabricas import crear_episodio, crear_paciente

    paciente = await crear_paciente(sesion, rut="ANON-0000204")
    await crear_episodio(sesion, paciente)

    cuerpo = (await cliente.get("/metricas")).json()

    assert cuerpo["en_espera"] == 1
    # Sin hitos registrados no hay nada respaldado.
    assert cuerpo["trazabilidad_ok"] == 0
    assert "flujo_mensual" not in cuerpo
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_lectura.py -v -k cola or metricas`
Expected: FAIL — la cola no viene ordenada y `trazabilidad_ok` no existe.

- [ ] **Step 3: Implementar el orden y las métricas**

En `app/api/lectura.py`, agregar arriba:

```python
#: Orden del semaforo en la cola de trabajo: primero lo que arde.
ORDEN_RIESGO = {"rojo": 0, "ambar": 1, "verde": 2}
```

Reemplazar el cuerpo del endpoint `/cola`, conservando su firma:

```python
    dia = hoy()
    salidas = [_a_salida(e, dia) for e in await repos.listar_episodios(sesion)]
    if riesgo is not None:
        salidas = [s for s in salidas if s.riesgo == riesgo]

    # A igual riesgo, primero el que lleva mas tiempo esperando.
    salidas.sort(key=lambda s: (ORDEN_RIESGO[s.riesgo], -s.dias_espera))

    propuestas_por_episodio = await repos.listar_propuestas_por_episodios(
        sesion, (s.id for s in salidas)
    )
    return [
        ItemCola(
            episodio=salida,
            riesgo=salida.riesgo,
            propuestas=[
                PropuestaSalida.model_validate(p, from_attributes=True)
                for p in propuestas_por_episodio.get(salida.id, [])
            ],
        )
        for salida in salidas
    ]
```

En `app/api/esquemas.py`, reemplazar `Metricas`:

```python
class Metricas(BaseModel):
    en_espera: int
    fuera_de_plazo: int
    sin_movimiento: int
    #: Promedio de cobertura de la ruta, en porcentaje.
    trazabilidad_ok: int
    propuestas_pendientes: int
```

Reemplazar el endpoint `/metricas`:

```python
@router.get("/metricas", response_model=Metricas)
async def metricas(sesion: AsyncSession = Depends(obtener_sesion)):
    dia = hoy()
    episodios = await repos.listar_episodios(sesion)
    pendientes = await repos.listar_propuestas(sesion, estado="pendiente")

    cubiertos = 0
    for episodio in episodios:
        hitos = await repos.listar_hitos(sesion, episodio.id)
        filas = cobertura_fuentes(hitos)
        cubiertos += sum(1 for f in filas if f.fuentes) / len(filas) * 100

    return Metricas(
        en_espera=len(episodios),
        fuera_de_plazo=sum(1 for e in episodios if estado_ges(e, dia).vencido),
        sin_movimiento=sum(1 for e in episodios if clasificar_riesgo(e, dia) == "ambar"),
        trazabilidad_ok=round(cubiertos / len(episodios)) if episodios else 0,
        propuestas_pendientes=len(pendientes),
    )
```

- [ ] **Step 4: Correr toda la batería**

Run: `uv run pytest -v && uv run ruff check .`
Expected: todo PASS.

- [ ] **Step 5: Verificar el contrato contra los datos reales**

```bash
uv run uvicorn app.main:app --port 8000 &
sleep 3
curl -s localhost:8000/metricas | head -c 300; echo
curl -s "localhost:8000/cola?riesgo=rojo" | python3 -c "import json,sys; print('rojos:', len(json.load(sys.stdin)))"
kill %1
```

Expected: `en_espera: 500`, `fuera_de_plazo: 0`, y `rojos: 376`.

- [ ] **Step 6: Commit**

```bash
git add app/api/ tests/
git commit -m "feat: ordenar la cola por riesgo y sumar trazabilidad a las metricas"
```

---

# Fase 3 — Migración de `web`

> Rutas relativas a `/Users/muruna/Documents/talacea/web`.

## Task 10: Tipos y cliente de API

**Files:**
- Modify: `src/lib/dominio/tipos.ts`
- Create: `src/lib/api/contratos.ts`, `src/lib/api/cliente.ts`, `src/lib/api/cliente.test.ts`
- Modify: `.env.example` (crear si no existe)

**Interfaces:**
- Produces:
  - Tipos `Paciente`, `Episodio`, `Cobertura`, `ItemCola`, `Metricas`, `Fuente`, `Propuesta`, `Incidencia` inferidos de zod
  - `pedir<T>(ruta: string, esquema: ZodType<T>, init?: RequestInit): Promise<T>`
  - `ErrorApi` con `status: number` y `codigo: string`

- [ ] **Step 1: Escribir el test que falla**

Crear `src/lib/api/cliente.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ErrorApi, pedir } from "./cliente";

const esquema = z.object({ nombre: z.string() });

function respuesta(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("pedir", () => {
  it("devuelve el cuerpo validado", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuesta({ nombre: "Maestra" })));

    await expect(pedir("/fuentes", esquema)).resolves.toEqual({ nombre: "Maestra" });
  });

  it("levanta ErrorApi cuando la API responde con error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(respuesta({ error: "paciente_no_encontrado" }, 404)),
    );

    await expect(pedir("/pacientes/x", esquema)).rejects.toMatchObject({
      status: 404,
      codigo: "paciente_no_encontrado",
    });
  });

  it("levanta ErrorApi cuando la respuesta no calza con el contrato", async () => {
    // Un contrato que cruza dos lenguajes sin validacion en el borde se rompe
    // en silencio: aqui se rompe fuerte y a tiempo.
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuesta({ nombre: 42 })));

    await expect(pedir("/fuentes", esquema)).rejects.toBeInstanceOf(ErrorApi);
  });

  it("levanta ErrorApi cuando la API no responde", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    await expect(pedir("/fuentes", esquema)).rejects.toMatchObject({
      status: 502,
      codigo: "api_inalcanzable",
    });
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npm test -- src/lib/api/cliente.test.ts`
Expected: FAIL con `Failed to resolve import "./cliente"`

- [ ] **Step 3: Escribir los contratos**

Crear `src/lib/api/contratos.ts`:

```ts
import { z } from "zod";

export const esquemaRiesgo = z.enum(["rojo", "ambar", "verde"]);

export const esquemaPaciente = z.object({
  id: z.string(),
  nombre: z.string(),
  /** Token anonimizado o RUT real: la API no garantiza cuál. */
  rut: z.string(),
  /** Tramo etario, no edad exacta: es lo que entrega la fuente. */
  edad_rango: z.string(),
  /** Código de previsión sin traducir. */
  prevision: z.string().nullable(),
  telefono: z.string().nullable().default(null),
  comuna: z.string().nullable().default(null),
  region: z.string().nullable().default(null),
  sexo: z.string().nullable().default(null),
});

export const esquemaEpisodio = z.object({
  id: z.string(),
  paciente_id: z.string(),
  paciente_nombre: z.string(),
  especialidad: z.string(),
  establecimiento: z.string(),
  fecha_ingreso: z.string(),
  es_ges: z.boolean(),
  plazo_ges_dias: z.number().nullable(),
  dias_espera: z.number(),
  dias_sin_movimiento: z.number(),
  riesgo: esquemaRiesgo,
  ges_vencido: z.boolean(),
  estado_ruta: z.string(),
  codigo_diagnostico: z.string().nullable().default(null),
  diagnostico: z.string().nullable().default(null),
  sospecha_diag: z.string().nullable().default(null),
  motivo_resumen: z.string().nullable().default(null),
  prioridad: z.string().nullable().default(null),
  estado_revision: z.string().nullable().default(null),
  origen_dato: z.string().nullable().default(null),
});

export const esquemaPropuesta = z.object({
  id: z.string(),
  episodio_id: z.string(),
  agente: z.string(),
  motivo: z.string(),
  accion_propuesta: z.string(),
  accion_aprobada: z.string().nullable(),
  nota: z.string().nullable(),
  estado: z.string(),
  resolutor: z.string().nullable(),
  resuelta_en: z.string().nullable(),
});

// `esquemaIncidenciaSalida`, no `esquemaIncidencia`: en `lib/api/esquemas.ts`
// ya existe un `esquemaIncidencia` que valida el *cuerpo* del PATCH. Son cosas
// distintas y compartir nombre invita a importar el equivocado.
export const esquemaIncidenciaSalida = z.object({
  id: z.string(),
  fuente: z.string(),
  episodio_id: z.string().nullable(),
  motivo: z.string(),
  estado: z.string(),
});

export const esquemaFuente = z.object({
  id: z.string(),
  slug: z.string(),
  nombre: z.string(),
  etiqueta: z.string(),
  detalle: z.string(),
  salud: esquemaRiesgo,
  /** Timestamp, no minutos: un número de minutos serializado envejece. */
  ultima_lectura: z.string().nullable(),
  registros_leidos: z.number(),
});

export const esquemaFuenteConIncidencias = esquemaFuente.extend({
  incidencias: z.array(esquemaIncidenciaSalida).default([]),
});

export const esquemaFilaCobertura = z.object({
  tipo: z.string(),
  fuentes: z.array(z.string()),
  inconsistente: z.boolean(),
  fecha: z.string().nullable().default(null),
  presente: z.boolean(),
});

export const esquemaCobertura = z.object({
  filas: z.array(esquemaFilaCobertura),
  columnas: z.array(esquemaFuente),
  porcentaje: z.number(),
  inconsistencias: z.number(),
});

export const esquemaFicha = z.object({
  paciente: esquemaPaciente,
  episodios: z.array(esquemaEpisodio),
  cobertura: esquemaCobertura,
});

export const esquemaItemCola = z.object({
  episodio: esquemaEpisodio,
  riesgo: esquemaRiesgo,
  propuestas: z.array(esquemaPropuesta),
});

export const esquemaResumenEspecialidad = z.object({
  nombre: z.string(),
  total: z.number(),
  rojos: z.number(),
});

export const esquemaListas = z.object({
  especialidades: z.array(esquemaResumenEspecialidad),
  items: z.array(esquemaEpisodio),
});

export const esquemaMetricas = z.object({
  en_espera: z.number(),
  fuera_de_plazo: z.number(),
  sin_movimiento: z.number(),
  trazabilidad_ok: z.number(),
  propuestas_pendientes: z.number(),
});

export type Riesgo = z.infer<typeof esquemaRiesgo>;
export type Paciente = z.infer<typeof esquemaPaciente>;
export type Episodio = z.infer<typeof esquemaEpisodio>;
export type Propuesta = z.infer<typeof esquemaPropuesta>;
export type Incidencia = z.infer<typeof esquemaIncidenciaSalida>;
export type Fuente = z.infer<typeof esquemaFuente>;
export type FuenteConIncidencias = z.infer<typeof esquemaFuenteConIncidencias>;
export type FilaCobertura = z.infer<typeof esquemaFilaCobertura>;
export type Cobertura = z.infer<typeof esquemaCobertura>;
export type Ficha = z.infer<typeof esquemaFicha>;
export type ItemCola = z.infer<typeof esquemaItemCola>;
export type ResumenEspecialidad = z.infer<typeof esquemaResumenEspecialidad>;
export type Listas = z.infer<typeof esquemaListas>;
export type Metricas = z.infer<typeof esquemaMetricas>;
```

- [ ] **Step 4: Escribir el cliente**

Crear `src/lib/api/cliente.ts`:

```ts
import type { ZodType } from "zod";

const BASE = process.env.API_URL ?? "http://localhost:8000";

/** Error de la API o del contrato, con el status que el handler debe devolver. */
export class ErrorApi extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorApi";
  }
}

/**
 * Llama a la API y valida la respuesta contra su contrato.
 *
 * La validación no es ceremonia: el contrato cruza TypeScript y Python, y sin
 * verificarlo en el borde una respuesta con la forma cambiada se propaga hasta
 * la pantalla como `undefined`.
 */
export async function pedir<T>(
  ruta: string,
  esquema: ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  let respuesta: Response;
  try {
    respuesta = await fetch(`${BASE}${ruta}`, {
      ...init,
      headers: { "content-type": "application/json", ...init?.headers },
      cache: "no-store",
    });
  } catch (causa) {
    throw new ErrorApi(502, "api_inalcanzable", `No se pudo llamar a ${ruta}: ${causa}`);
  }

  const cuerpo: unknown = await respuesta.json().catch(() => null);

  if (!respuesta.ok) {
    const codigo =
      typeof cuerpo === "object" && cuerpo !== null && "error" in cuerpo
        ? String((cuerpo as { error: unknown }).error)
        : "error_api";
    throw new ErrorApi(respuesta.status, codigo, `${ruta} respondió ${respuesta.status}`);
  }

  const validado = esquema.safeParse(cuerpo);
  if (!validado.success) {
    throw new ErrorApi(
      502,
      "contrato_invalido",
      `La respuesta de ${ruta} no calza con el contrato: ${validado.error.message}`,
    );
  }
  return validado.data;
}
```

- [ ] **Step 5: Correr el test y verificar que pasa**

Run: `npm test -- src/lib/api/cliente.test.ts`
Expected: PASS, 4 tests

- [ ] **Step 6: Reemplazar los tipos del dominio**

Reemplazar el contenido de `src/lib/dominio/tipos.ts` por lo que sigue. El dominio calculado se fue a `api`; aquí queda solo lo que la presentación necesita:

```ts
export type {
  Cobertura,
  Episodio,
  Ficha,
  FilaCobertura,
  Fuente,
  FuenteConIncidencias,
  Incidencia,
  ItemCola,
  Listas,
  Metricas,
  Paciente,
  Propuesta,
  ResumenEspecialidad,
  // `Riesgo` sale del contrato y no se redeclara aquí: dos definiciones del
  // mismo tipo se desincronizan en cuanto una de las dos cambie.
  Riesgo,
} from "@/lib/api/contratos";

export type TipoHito =
  | "derivacion"
  | "priorizacion"
  | "agendamiento"
  | "atencion"
  | "egreso";

export const HITOS: readonly TipoHito[] = [
  "derivacion",
  "priorizacion",
  "agendamiento",
  "atencion",
  "egreso",
];

export const ETIQUETA_HITO: Record<TipoHito, string> = {
  derivacion: "Derivación",
  priorizacion: "Priorización",
  agendamiento: "Agendamiento",
  atencion: "Atención",
  egreso: "Egreso",
};
```

- [ ] **Step 7: Documentar la variable de entorno**

Crear `.env.example`:

```
# Backend de agentes. `web` no habla con Postgres: todo pasa por esta API.
API_URL=http://localhost:8000
```

- [ ] **Step 8: Commit**

Los errores de compilación del resto de la app se resuelven en las tareas siguientes; el commit deja el cliente listo.

```bash
git add src/lib/api/ src/lib/dominio/tipos.ts .env.example
git commit -m "feat: agregar el cliente de la API con validacion de contrato"
```

---

## Task 11: Route handlers de lectura como proxy

**Files:**
- Modify: `src/app/api/cola/route.ts`, `listas/route.ts`, `metricas/route.ts`, `pacientes/route.ts`, `pacientes/[id]/route.ts`, `fuentes/route.ts`
- Create: `src/lib/api/consultas.ts`
- Modify: `src/lib/api/esquemas.ts`
- Test: `src/app/api/fuentes/fuentes.test.ts`

**Interfaces:**
- Consumes: `pedir`, `ErrorApi` y los esquemas de la Task 10.
- Produces: `obtenerCola`, `obtenerListas`, `obtenerMetricas`, `obtenerPacientes`, `obtenerFicha`, `obtenerFuentes`, `obtenerAprobaciones` en `src/lib/api/consultas.ts`; `respuestaDeError(e: unknown): Response`.

- [ ] **Step 1: Escribir el test que falla**

Reemplazar `src/app/api/fuentes/fuentes.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";

const fuente = {
  id: "f1",
  slug: "TABLA_MAESTRA",
  nombre: "Maestra",
  etiqueta: "Tabla maestra de listas de espera",
  detalle: "Archivo consolidado",
  salud: "verde",
  ultima_lectura: "2026-08-05T12:00:00Z",
  registros_leidos: 500,
  incidencias: [],
};

function respuesta(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("GET /api/fuentes", () => {
  it("devuelve el catálogo que entrega la API", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuesta([fuente])));
    const { GET } = await import("./route");

    const salida = await GET();

    expect(salida.status).toBe(200);
    expect(await salida.json()).toEqual({ fuentes: [fuente] });
  });

  it("devuelve 502 cuando la API no responde", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const { GET } = await import("./route");

    const salida = await GET();

    expect(salida.status).toBe(502);
    expect(await salida.json()).toMatchObject({ error: "api_inalcanzable" });
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npm test -- src/app/api/fuentes/fuentes.test.ts`
Expected: FAIL — el handler todavía lee del store.

- [ ] **Step 3: Escribir las consultas**

Crear `src/lib/api/consultas.ts`:

```ts
import {
  esquemaFicha,
  esquemaFuenteConIncidencias,
  esquemaItemCola,
  esquemaListas,
  esquemaMetricas,
  esquemaPropuesta,
  type Riesgo,
} from "./contratos";
import { pedir } from "./cliente";
import { z } from "zod";

export function obtenerCola(riesgo?: Riesgo) {
  const consulta = riesgo ? `?riesgo=${riesgo}` : "";
  return pedir(`/cola${consulta}`, z.array(esquemaItemCola));
}

export function obtenerListas(especialidad?: string) {
  const consulta = especialidad ? `?especialidad=${encodeURIComponent(especialidad)}` : "";
  return pedir(`/listas${consulta}`, esquemaListas);
}

export function obtenerMetricas() {
  return pedir("/metricas", esquemaMetricas);
}

export function obtenerPacientes() {
  return pedir("/cola", z.array(esquemaItemCola));
}

export function obtenerFicha(id: string) {
  return pedir(`/pacientes/${id}`, esquemaFicha);
}

export function obtenerFuentes() {
  return pedir("/fuentes", z.array(esquemaFuenteConIncidencias));
}

/** Registro de auditoría: lo resuelto, lo más reciente primero. */
export function obtenerAprobaciones() {
  return pedir("/propuestas?estado=resueltas", z.array(esquemaPropuesta));
}
```

- [ ] **Step 4: Agregar la traducción de errores**

En `src/lib/api/esquemas.ts`, reemplazar la función `error` y agregar:

```ts
import { ErrorApi } from "./cliente";

/** Respuesta de error uniforme para todos los handlers. */
export function error(mensaje: string, status: number): Response {
  return Response.json({ error: mensaje }, { status });
}

/**
 * Traduce cualquier fallo de la API a una respuesta.
 *
 * Un contrato roto no se propaga a la pantalla: sale como 502, igual que una
 * API caída, porque desde el navegador son el mismo problema.
 */
export function respuestaDeError(causa: unknown): Response {
  if (causa instanceof ErrorApi) {
    return Response.json({ error: causa.codigo, detalle: causa.message }, { status: causa.status });
  }
  return Response.json({ error: "error_inesperado" }, { status: 500 });
}
```

- [ ] **Step 5: Convertir los handlers**

Reemplazar `src/app/api/fuentes/route.ts`:

```ts
import { respuestaDeError } from "@/lib/api/esquemas";
import { obtenerFuentes } from "@/lib/api/consultas";

export async function GET(): Promise<Response> {
  try {
    return Response.json({ fuentes: await obtenerFuentes() });
  } catch (causa) {
    return respuestaDeError(causa);
  }
}
```

Reemplazar `src/app/api/metricas/route.ts`:

```ts
import { respuestaDeError } from "@/lib/api/esquemas";
import { obtenerMetricas } from "@/lib/api/consultas";

export async function GET(): Promise<Response> {
  try {
    return Response.json(await obtenerMetricas());
  } catch (causa) {
    return respuestaDeError(causa);
  }
}
```

Reemplazar `src/app/api/cola/route.ts`:

```ts
import { esquemaRiesgo } from "@/lib/api/contratos";
import { error, respuestaDeError } from "@/lib/api/esquemas";
import { obtenerCola } from "@/lib/api/consultas";

export async function GET(peticion: Request): Promise<Response> {
  const crudo = new URL(peticion.url).searchParams.get("riesgo");

  if (crudo !== null && !esquemaRiesgo.safeParse(crudo).success) {
    return error("riesgo_invalido", 400);
  }

  try {
    return Response.json(await obtenerCola(crudo ?? undefined));
  } catch (causa) {
    return respuestaDeError(causa);
  }
}
```

Reemplazar `src/app/api/listas/route.ts`:

```ts
import { respuestaDeError } from "@/lib/api/esquemas";
import { obtenerListas } from "@/lib/api/consultas";

export async function GET(peticion: Request): Promise<Response> {
  const especialidad = new URL(peticion.url).searchParams.get("especialidad") ?? undefined;

  try {
    return Response.json(await obtenerListas(especialidad));
  } catch (causa) {
    return respuestaDeError(causa);
  }
}
```

Reemplazar `src/app/api/pacientes/route.ts`:

```ts
import { respuestaDeError } from "@/lib/api/esquemas";
import { obtenerPacientes } from "@/lib/api/consultas";

export async function GET(): Promise<Response> {
  try {
    return Response.json(await obtenerPacientes());
  } catch (causa) {
    return respuestaDeError(causa);
  }
}
```

Reemplazar `src/app/api/pacientes/[id]/route.ts`:

```ts
import { respuestaDeError } from "@/lib/api/esquemas";
import { obtenerFicha } from "@/lib/api/consultas";

export async function GET(
  _peticion: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;

  try {
    return Response.json(await obtenerFicha(id));
  } catch (causa) {
    return respuestaDeError(causa);
  }
}
```

- [ ] **Step 6: Correr el test y verificar que pasa**

Run: `npm test -- src/app/api/fuentes/fuentes.test.ts`
Expected: PASS, 2 tests

- [ ] **Step 7: Commit**

```bash
git add src/lib/api/ src/app/api/
git commit -m "feat: convertir los handlers de lectura en proxy de la API"
```

---

## Task 12: Mutaciones por la API y baja del store

**Files:**
- Modify: `src/app/api/propuestas/[id]/route.ts`, `src/app/api/incidencias/[id]/route.ts`, `src/lib/api/esquemas.ts`
- Create: `src/app/api/fuentes/route.ts` (método POST)
- Delete: `src/lib/store/`, `src/lib/dominio/{riesgo,cobertura,cola,episodio}.ts` y sus tests
- Rename: `src/lib/data/seed.ts` → `src/lib/data/fixtures.ts`
- Test: `src/app/api/propuestas/propuestas.test.ts`

**Interfaces:**
- Produces: `resolverPropuesta`, `resolverIncidencia`, `agregarFuente` en `src/lib/api/mutaciones.ts`.

- [ ] **Step 1: Escribir el test que falla**

Reemplazar `src/app/api/propuestas/propuestas.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "./[id]/route";

const propuesta = {
  id: "p1",
  episodio_id: "e1",
  agente: "contralor",
  motivo: "Lleva 324 días sin agendamiento.",
  accion_propuesta: "Agendar en el primer cupo.",
  accion_aprobada: "Agendar en el primer cupo.",
  nota: null,
  estado: "aprobada",
  resolutor: "gestor",
  resuelta_en: "2026-08-05T12:00:00Z",
};

function respuesta(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function peticion(cuerpo: unknown): Request {
  return new Request("http://localhost/api/propuestas/p1", {
    method: "PATCH",
    body: JSON.stringify(cuerpo),
  });
}

const params = Promise.resolve({ id: "p1" });

afterEach(() => vi.unstubAllGlobals());

describe("PATCH /api/propuestas/[id]", () => {
  it("aprueba una propuesta pendiente", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(respuesta(propuesta)));

    const salida = await PATCH(peticion({ estado: "aprobada" }), { params });

    expect(salida.status).toBe(200);
    expect(await salida.json()).toMatchObject({ estado: "aprobada" });
  });

  it("rechaza un cuerpo inválido sin llamar a la API", async () => {
    const espia = vi.fn();
    vi.stubGlobal("fetch", espia);

    const salida = await PATCH(peticion({ estado: "quizas" }), { params });

    expect(salida.status).toBe(400);
    expect(espia).not.toHaveBeenCalled();
  });

  it("propaga el 409 de una propuesta ya resuelta", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(respuesta({ error: "propuesta_ya_resuelta" }, 409)),
    );

    const salida = await PATCH(peticion({ estado: "aprobada" }), { params });

    expect(salida.status).toBe(409);
    expect(await salida.json()).toMatchObject({ error: "propuesta_ya_resuelta" });
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npm test -- src/app/api/propuestas/propuestas.test.ts`
Expected: FAIL — el handler todavía usa `resolverPropuesta` del store.

- [ ] **Step 3: Escribir las mutaciones**

Crear `src/lib/api/mutaciones.ts`:

```ts
import { pedir } from "./cliente";
import {
  esquemaFuenteConIncidencias,
  esquemaIncidenciaSalida,
  esquemaPropuesta,
} from "./contratos";

export interface EntradaResolucion {
  estado: "aprobada" | "rechazada";
  /** Acción editada por la persona. Si falta, se aprueba la del agente. */
  accion?: string;
  nota?: string;
}

/** Quién resuelve. En un sistema real vendría de la sesión autenticada. */
const RESOLUTOR = "Gestora de lista de espera";

export function resolverPropuesta(id: string, entrada: EntradaResolucion) {
  return pedir(`/propuestas/${id}`, esquemaPropuesta, {
    method: "PATCH",
    body: JSON.stringify({ ...entrada, resolutor: RESOLUTOR }),
  });
}

export function resolverIncidencia(id: string) {
  return pedir(`/incidencias/${id}`, esquemaIncidenciaSalida, {
    method: "PATCH",
    body: JSON.stringify({ estado: "resuelta" }),
  });
}

export interface EntradaFuente {
  nombre: string;
  etiqueta: string;
  detalle?: string;
}

export function agregarFuente(entrada: EntradaFuente) {
  return pedir("/fuentes", esquemaFuenteConIncidencias, {
    method: "POST",
    body: JSON.stringify({ detalle: "", ...entrada }),
  });
}
```

- [ ] **Step 4: Convertir los handlers de mutación**

Reemplazar `src/app/api/propuestas/[id]/route.ts`:

```ts
import { error, esquemaResolucion, respuestaDeError } from "@/lib/api/esquemas";
import { resolverPropuesta } from "@/lib/api/mutaciones";

export async function PATCH(
  peticion: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const cuerpo: unknown = await peticion.json().catch(() => null);
  const validado = esquemaResolucion.safeParse(cuerpo);

  if (!validado.success) return error("cuerpo_invalido", 400);

  try {
    return Response.json(await resolverPropuesta(id, validado.data));
  } catch (causa) {
    return respuestaDeError(causa);
  }
}
```

Reemplazar `src/app/api/incidencias/[id]/route.ts`:

```ts
import { error, esquemaIncidencia, respuestaDeError } from "@/lib/api/esquemas";
import { resolverIncidencia } from "@/lib/api/mutaciones";

export async function PATCH(
  peticion: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  const cuerpo: unknown = await peticion.json().catch(() => null);

  if (!esquemaIncidencia.safeParse(cuerpo).success) return error("cuerpo_invalido", 400);

  try {
    return Response.json(await resolverIncidencia(id));
  } catch (causa) {
    return respuestaDeError(causa);
  }
}
```

Agregar el POST al final de `src/app/api/fuentes/route.ts`:

```ts
export async function POST(peticion: Request): Promise<Response> {
  const cuerpo: unknown = await peticion.json().catch(() => null);
  const validado = esquemaFuenteNueva.safeParse(cuerpo);

  if (!validado.success) return error("cuerpo_invalido", 400);

  try {
    return Response.json(await agregarFuente(validado.data), { status: 201 });
  } catch (causa) {
    return respuestaDeError(causa);
  }
}
```

Agregar sus imports: `error`, `esquemaFuenteNueva` desde `@/lib/api/esquemas` y `agregarFuente` desde `@/lib/api/mutaciones`.

- [ ] **Step 5: Correr el test y verificar que pasa**

Run: `npm test -- src/app/api/propuestas/propuestas.test.ts`
Expected: PASS, 3 tests

- [ ] **Step 6: Dar de baja el store y el dominio duplicado**

```bash
git rm -r src/lib/store
git rm src/lib/dominio/riesgo.ts src/lib/dominio/riesgo.test.ts
git rm src/lib/dominio/cobertura.ts src/lib/dominio/cobertura.test.ts
git rm src/lib/dominio/cola.ts src/lib/dominio/cola.test.ts
git rm src/lib/dominio/episodio.ts src/lib/dominio/episodio.test.ts
git mv src/lib/data/seed.ts src/lib/data/fixtures.ts
git mv src/lib/data/seed.test.ts src/lib/data/fixtures.test.ts
```

En `src/lib/data/fixtures.ts`, cambiar el comentario de cabecera a: *«Datos de ejemplo para los tests de componentes. La aplicación consume la API; esto no alimenta ninguna pantalla.»* y renombrar `crearSeed` a `crearFixtures` y `DatosSeed` a `Fixtures`, actualizando `fixtures.test.ts`.

- [ ] **Step 7: Commit**

```bash
git add -A src/
git commit -m "feat: mutar por la API y dar de baja el store en memoria"
```

---

## Task 13: Pantallas sobre el contrato nuevo

**Files:**
- Modify: todas las páginas de `src/app/` y los componentes que leían del store
- Modify: `src/lib/dominio/rut.ts` y su test
- Test: los `*.test.tsx` de `src/components/`

**Interfaces:**
- Consumes: las consultas de la Task 11 y los tipos de la Task 10.
- Produces: `formatearRut(rut: string): string`.

- [ ] **Step 1: Escribir el test que falla**

Reemplazar `src/lib/dominio/rut.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { calcularDv, formatearRut } from "./rut";

describe("calcularDv", () => {
  it("calcula el dígito verificador", () => {
    expect(calcularDv(12345678)).toBe("5");
  });
});

describe("formatearRut", () => {
  it("formatea un RUT numérico con puntos y dígito verificador", () => {
    expect(formatearRut("12345678")).toBe("12.345.678-5");
  });

  it("devuelve intacto el token anonimizado", () => {
    // La maestra entrega 'ANON-0000001': no hay dígito verificador que calcular,
    // e inventarle uno sería fabricar un RUT que no existe.
    expect(formatearRut("ANON-0000001")).toBe("ANON-0000001");
  });
});
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `npm test -- src/lib/dominio/rut.test.ts`
Expected: FAIL — `formatearRut` espera `number`.

- [ ] **Step 3: Adaptar el formateo de RUT**

Reemplazar `formatearRut` en `src/lib/dominio/rut.ts`:

```ts
/**
 * RUT en formato de presentación: 12.345.678-5
 *
 * Si el valor no es todo dígitos se devuelve tal cual: la maestra entrega
 * tokens anonimizados ('ANON-0000001') y calcularles un dígito verificador
 * sería fabricar un RUT que no existe.
 */
export function formatearRut(rut: string): string {
  if (!/^\d+$/.test(rut)) return rut;

  const numero = Number(rut);
  return `${numero.toLocaleString("es-CL")}-${calcularDv(numero)}`;
}
```

- [ ] **Step 4: Adaptar las páginas**

Cada página pasa de importar de `@/lib/store/consultas` a `@/lib/api/consultas`, y sus funciones ahora son `async`. Ejemplo para `src/app/cola/page.tsx`:

```tsx
import { obtenerCola } from "@/lib/api/consultas";

export default async function ColaPage({
  searchParams,
}: {
  searchParams: Promise<{ riesgo?: string }>;
}) {
  const { riesgo } = await searchParams;
  const items = await obtenerCola(riesgo as "rojo" | "ambar" | "verde" | undefined);
  // ...el resto del render, leyendo `item.episodio.*` en vez de `item.paciente.*`
}
```

Los campos cambian de nombre en las plantillas: `episodio.pacienteId` → `episodio.paciente_id`, `episodio.fechaIngreso` → `episodio.fecha_ingreso`, `item.diasEspera` → `item.episodio.dias_espera`, `paciente.edad` → `paciente.edad_rango`, `propuesta.accionPropuesta` → `propuesta.accion_propuesta`, y así con el resto. El nombre del paciente en la cola viene en `episodio.paciente_nombre`.

Recorrer, en este orden: `src/app/page.tsx`, `cola/page.tsx`, `listas/page.tsx`, `pacientes/page.tsx`, `pacientes/[id]/page.tsx`, `aprobaciones/page.tsx`, `reglas/page.tsx`, `reportes/page.tsx`, `agentes/contralor/page.tsx`, `agentes/recolector/page.tsx`, y `src/components/sidebar-nav.tsx`.

- [ ] **Step 5: Reemplazar los KPI sin dato**

`PendienteDeDiseno` **no sirve aquí**: su copy fijo dice que la sección «no tiene pantalla diseñada todavía», y el problema es el opuesto — la pantalla está diseñada y lo que falta es la fuente que la alimente. Usarlo diría algo falso en el dashboard.

Crear `src/components/sin-fuente.tsx`, calcado de `PendienteDeDiseno` pero con el mensaje correcto:

```tsx
export function SinFuente({
  titulo,
  descripcion,
}: {
  titulo: string;
  descripcion: string;
}) {
  return (
    <div className="max-w-xl">
      <h1 className="mb-2 text-lg font-semibold">{titulo}</h1>
      <div className="rounded-lg border border-dashed border-borde bg-superficie p-6">
        <p className="text-sm font-medium">Sin fuente que lo alimente</p>
        <p className="mt-2 text-sm opacity-70">{descripcion}</p>
        <p className="mt-3 text-xs opacity-60">
          Ninguna fuente conectada reporta este dato. Aparece en cuanto una lo haga; el
          vacío es el hallazgo, no un error.
        </p>
      </div>
    </div>
  );
}
```

En `src/app/page.tsx`, sustituir el gráfico de flujo y el KPI «Fuera de plazo»:

```tsx
import { SinFuente } from "@/components/sin-fuente";

// En lugar de <GraficoFlujo puntos={metricas.flujoMensual} />:
<SinFuente
  titulo="Flujo mensual"
  descripcion="La serie necesita hitos de agendamiento y egreso. La tabla maestra solo reporta la derivación, así que el gráfico tendría dos de sus tres líneas en cero."
/>
```

Y para el KPI «Fuera de plazo», que sale 0 porque ningún episodio de la maestra es GES, dejarlo visible con su cifra pero con la nota de que ninguna fuente reporta casos GES todavía — un cero explicado informa; un cero mudo se lee como bug.

Escribir su test en `src/components/sin-fuente.test.tsx`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SinFuente } from "./sin-fuente";

describe("SinFuente", () => {
  it("explica que falta la fuente y no el diseño", () => {
    render(<SinFuente titulo="Flujo mensual" descripcion="Necesita hitos de egreso." />);

    expect(screen.getByText("Flujo mensual")).toBeInTheDocument();
    expect(screen.getByText("Sin fuente que lo alimente")).toBeInTheDocument();
    expect(screen.getByText(/Necesita hitos de egreso/)).toBeInTheDocument();
  });
});
```

Eliminar `src/components/grafico-flujo.tsx` y `grafico-flujo.test.tsx`, que quedan sin consumidor:

```bash
git rm src/components/grafico-flujo.tsx src/components/grafico-flujo.test.tsx
```

- [ ] **Step 6: Adaptar los tests de componentes**

Los `*.test.tsx` construían sus datos con `crearSeed`. Cambiarlos a `crearFixtures` y a los nombres de campo del contrato. Correr y corregir hasta verde:

Run: `npm test`
Expected: todo PASS.

- [ ] **Step 7: Verificar tipos y lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: sin errores. Si `tsc` reclama por un campo que no existe, es una plantilla que quedó con el nombre viejo.

- [ ] **Step 8: Verificar en el navegador**

```bash
# En ../api: docker compose up -d db && uv run uvicorn app.main:app --port 8000
npm run dev
```

Abrir `http://localhost:3000` y recorrer: dashboard, `/cola`, `/listas`, una ficha de paciente, `/aprobaciones`, `/reglas`. Confirmar que la cola muestra 376 rojos y que la ficha muestra el tramo etario y el token de RUT sin inventar dígito verificador.

- [ ] **Step 9: Commit**

```bash
git add -A src/
git commit -m "feat: adaptar las pantallas al contrato de la API"
```

---

## Task 14: End to end contra la API real

**Files:**
- Modify: `playwright.config.ts`, `e2e/humo.spec.ts`
- Create: `e2e/preparar.ts`, `e2e/datos/maestra_e2e.sql`

**Interfaces:**
- Consumes: los comandos `cargar-maestra` e `ingestar-maestra` de la Task 5.

- [ ] **Step 1: Crear el subconjunto de datos**

Crear `e2e/datos/maestra_e2e.sql` copiando las **primeras 20 filas** de `../TABLA_MAESTRA_TIPO.sql`:

```bash
python3 - <<'PY'
from pathlib import Path
import re
texto = Path("../TABLA_MAESTRA_TIPO.sql").read_text(encoding="utf-8")
cabecera = texto.split("INSERT INTO")[0]
insert = "INSERT INTO" + texto.split("INSERT INTO", 1)[1].split("\n", 1)[0]
tuplas = re.findall(r"^\(.*\)[,;]\s*$", texto, re.M)[:20]
cuerpo = "\n".join(tuplas)[:-1] + ";"
Path("e2e/datos/maestra_e2e.sql").write_text(f"{cabecera}{insert}\n{cuerpo}\n", encoding="utf-8")
print("filas escritas: 20")
PY
```

Verificar que el archivo termine en `;` y no en `,`.

- [ ] **Step 2: Escribir el script de preparación**

Crear `e2e/preparar.ts`:

```ts
import { execSync } from "node:child_process";
import path from "node:path";

const API = path.resolve(__dirname, "..", "..", "api");

/**
 * Deja la base en un estado conocido antes de los e2e.
 *
 * Corre contra la API real y no contra un stub: lo único verdaderamente nuevo
 * de este cambio es que dos lenguajes hablen el mismo contrato, y un stub no
 * verifica eso.
 */
export default function preparar(): void {
  const correr = (comando: string) =>
    execSync(comando, { cwd: API, stdio: "inherit" });

  correr("docker compose up -d db");
  correr("uv run alembic upgrade head");
  correr(`uv run python -m app.cli cargar-maestra ${path.resolve(__dirname, "datos", "maestra_e2e.sql")}`);
  correr("uv run python -m app.cli ingestar-maestra");
}
```

- [ ] **Step 3: Configurar Playwright**

Reemplazar `playwright.config.ts`:

```ts
import path from "node:path";
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/preparar.ts",
  use: { baseURL: "http://localhost:3000" },
  webServer: [
    {
      // La API real: los e2e verifican el contrato entre los dos lenguajes.
      command: "uv run uvicorn app.main:app --port 8000",
      cwd: path.resolve(__dirname, "..", "api"),
      url: "http://localhost:8000/salud",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: "npm run dev",
      url: "http://localhost:3000",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
```

- [ ] **Step 4: Escribir el e2e**

Reemplazar `e2e/humo.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

test("el dashboard muestra los episodios ingestados de la maestra", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByText("En espera")).toBeVisible();
  await expect(page.getByText("20", { exact: true }).first()).toBeVisible();
});

test("la cola lista los casos priorizados por riesgo", async ({ page }) => {
  await page.goto("/cola");

  const filas = page.getByRole("row");
  await expect(filas.first()).toBeVisible();
});

test("la ficha muestra el tramo etario y el rut sin inventar dígito verificador", async ({
  page,
}) => {
  await page.goto("/pacientes");
  await page.getByRole("link").filter({ hasText: "PACIENTE PRUEBA" }).first().click();

  await expect(page.getByText(/ANON-\d{7}/)).toBeVisible();
  await expect(page.getByText(/\d{1,2}-\d{1,2}/)).toBeVisible();
});
```

Ajustar los selectores a los `role` y textos que las páginas realmente rinden; correr con `--headed` para verlo si algún selector no engancha.

- [ ] **Step 5: Correr los e2e**

Run: `npx playwright test`
Expected: 3 tests PASS.

- [ ] **Step 6: Correr toda la verificación de ambos repos**

```bash
npm test && npx tsc --noEmit && npm run lint && npx playwright test
(cd ../api && uv run pytest -v && uv run ruff check .)
```

Expected: todo verde.

- [ ] **Step 7: Commit**

```bash
git add -A e2e/ playwright.config.ts
git commit -m "test: correr los e2e contra la API real con datos de la maestra"
```

---

## Verificación final

Antes de dar el trabajo por terminado:

- [ ] `uv run pytest -v` en `api` — todo verde
- [ ] `uv run ruff check .` en `api` — sin hallazgos
- [ ] `npm test` en `web` — todo verde
- [ ] `npx tsc --noEmit` en `web` — sin errores
- [ ] `npm run lint` en `web` — sin errores
- [ ] `npx playwright test` en `web` — todo verde
- [ ] La ingesta completa deja 500 pacientes, 500 episodios, 533 hitos y 5 fuentes
- [ ] `/cola?riesgo=rojo` devuelve 376 casos y `/metricas` reporta `en_espera: 500`
- [ ] `grep -r "obtenerStore" src/` en `web` no devuelve nada

## Fuera de este plan

- Unificar el catálogo de 56 especialidades con ortografía dispar.
- Traducir los códigos de `sexo` y `prevision` a etiquetas.
- Reescribir el spec del priorizador de interconsultas sobre la API — ver la cabecera de `docs/superpowers/specs/2026-08-05-priorizacion-interconsultas-cancer-design.md`.
