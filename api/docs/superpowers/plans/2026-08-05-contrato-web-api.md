# Contrato entre `web/` y `api/` — plan de implementación

> **Estado: ejecutado por completo e integrado a `main`.** Las diez tareas están
> en el historial, de `1db5f6a` (el documento de contrato) a `c355427` (el
> `openapi.json` exportado y su prueba de conformidad), pasando por `7d3f6a8`,
> `9a16d9d`, `32840f9`, `58f8840`, `a16a783`, `fc4b12d` y `b5e1e50`.
>
> **El resultado sigue vigente y es la pieza que más importa conservar.** El
> diseño de la migración a Next
> (`web/docs/superpowers/specs/2026-08-05-migrar-api-a-nextjs-design.md`) decide
> mantener el contrato **idéntico** durante todo el port: `docs/openapi.json` y
> la prueba de conformidad son la red que permite afirmar que el backend nuevo
> responde lo mismo que este. Cambiar el contrato durante la migración rompe esa
> red.
>
> Enmiendas posteriores incorporadas: el addendum de reconciliación con la tabla
> maestra (ver la sección siguiente) y los dos endpoints que agregó la tarea 1
> del plan `web/docs/superpowers/plans/2026-08-05-web-consume-api.md`
> (`GET /propuestas?estado=` y `POST /fuentes`, commit `ca49ee6`).

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publicar el documento de contrato entre `web/` y `api/`, poner `api/` en
conformidad con él y dejar una prueba que impida que vuelvan a divergir en silencio.

**Architecture:** El documento normativo vive en `api/docs/contrato-web-api.md`. `api/`
se alinea con él en cuatro frentes —nomenclatura camelCase, formas de recurso, KPI y
errores— y exporta `docs/openapi.json`, que una prueba estructural de pytest verifica
contra lo que el documento declara vigente. `web/` queda fuera de alcance: su
alineación es el corte, que es trabajo aparte.

**Tech Stack:** FastAPI, Pydantic v2, SQLAlchemy async, Alembic, pytest + httpx.

## Enmiendas de la reconciliación

Este plan se escribió antes de que existiera una fuente de producción. El documento
`docs/superpowers/specs/2026-08-05-reconciliacion-contrato-maestra.md` lo enmienda en
cinco puntos, ya incorporados en las tareas correspondientes:

| Punto | Enmienda | Dónde |
|---|---|---|
| 1 | `Fuente` gana `slug` único; `Hito.fuente` pasa a `fuente_id` con FK, igual que `Incidencia`; única `(episodio_id, tipo, fuente_id)` | Task 3 |
| 1 | El JSON publica `fuenteSlug` junto a `fuenteId` | Tasks 4 y 8 |
| 5 | `PacienteSalida` publica `edadRango: string` y `prevision: string \| null`, no `edad: int` | Task 8 |
| 6 | `canonizar` devuelve el valor tal cual si no es un RUT chileno | Task 8 |
| 8 | `flujoMensual` queda definido y **fuera de vigencia**: no se implementa | Task 6 |

**Este plan se ejecuta antes** que `2026-08-05-maestra-modelo-e-ingesta.md`, que
depende de las columnas que agrega la Task 3.

## Global Constraints

- Todo el código, los comentarios y los mensajes de commit van en **español neutro**,
  registro impersonal. Términos técnicos en inglés cuando es lo natural.
- `line-length = 100` (ruff). Se corre `uv run ruff check .` antes de cada commit.
- Las funciones de dominio reciben `hoy` como parámetro: ninguna consulta el reloj.
- Los campos del JSON son **camelCase**. Python conserva snake_case.
- `null` significa ausencia y nunca se sustituye por un valor centinela.
- Toda respuesta de error tiene la forma `{"error": <slug>, "detalle": <texto>}`.
- Las pruebas corren con `uv run pytest`. La suite debe quedar verde al final de cada
  tarea.
- Fuente de verdad del diseño:
  `docs/superpowers/specs/2026-08-05-contrato-web-api-design.md`.

## Estructura de archivos

| Archivo | Responsabilidad |
|---|---|
| `docs/contrato-web-api.md` | **Crear.** El documento normativo. Entregable principal |
| `app/api/esquemas.py` | **Modificar.** Base común con camelCase; formas de recurso alineadas |
| `app/api/lectura.py` | **Modificar.** Formas de respuesta y KPI |
| `app/api/decisiones.py` | **Modificar.** `409` de incidencia ya resuelta |
| `app/api/metricas.py` | **Crear.** Cálculo de KPI y flujo mensual, fuera del router |
| `app/db/modelos.py` | **Modificar.** Columnas nuevas y nulabilidad |
| `app/db/repos.py` | **Modificar.** Filtros nuevos y carga de hitos por episodio |
| `app/dominio/rut.py` | **Modificar.** Normalización a formato canónico |
| `alembic/versions/*.py` | **Crear.** Una migración con los cambios de esquema |
| `scripts/exportar_openapi.py` | **Crear.** Exportación del `openapi.json` |
| `tests/test_conformidad.py` | **Crear.** Prueba estructural del contrato |

`app/api/metricas.py` es archivo nuevo y no una función más en `lectura.py`: el flujo
mensual acumulado son ~60 líneas de lógica con reglas propias, y mezclarlo con los
routers deja un archivo que hace dos cosas.

---

### Task 1: El documento de contrato

Es el entregable que el resto del plan hace exigible. No lleva prueba automatizada: lo
verifica la Task 9.

**Files:**
- Create: `docs/contrato-web-api.md`
- Modify: `../web/docs/superpowers/seguimiento-2026-08-05.md`

**Interfaces:**
- Produces: el documento que la Task 9 lee para construir la lista de rutas vigentes.

- [ ] **Step 1: Crear `docs/contrato-web-api.md` con el encabezado y el índice**

```markdown
# Contrato entre `web/` y `api/`

Estado: **normativo**. Este documento define la superficie HTTP que `api/` sirve y
`web/` consume. No describe lo que hoy existe: describe lo que debe existir. La
sección «Estado de cumplimiento» dice qué falta.

Cadena de autoridad: este documento manda sobre `docs/openapi.json`, que se genera
desde el código; el `openapi.json` manda sobre los tipos que `web/` derive más
adelante. Ante contradicción, gana este documento.

Diseño que lo origina: `docs/superpowers/specs/2026-08-05-contrato-web-api-design.md`.

## Índice

1. Reglas transversales
2. Recursos
3. Endpoints de lectura y decisión
4. Agentes, corridas y streaming
5. Errores
6. Invariantes de dominio
7. Estado de cumplimiento
8. Fuera de alcance
```

- [ ] **Step 2: Copiar las secciones normativas desde el spec**

Del spec `2026-08-05-contrato-web-api-design.md`, trasladar al documento, en este
orden y **sin la justificación de diseño** (el documento dice qué es la norma; el spec
dice por qué se eligió):

| Sección del spec | Sección del contrato |
|---|---|
| «Reglas transversales» | 1, íntegra |
| «Recursos» | 2, conservando las tablas de campos y quitando la columna «Razón» |
| «Endpoints de lectura y decisión» | 3, con la tabla de rutas y las definiciones de KPI |
| «Agentes, corridas y streaming» | 4, íntegra |
| «Errores» | 5, con la tabla de slugs |
| «Invariantes de dominio» | 6, íntegra |
| «Estado de cumplimiento» | 7 |
| «Fuera de alcance» | 8 |

- [ ] **Step 3: Agregar la columna de vigencia a la tabla de rutas**

Cada ruta de las secciones 3 y 4 lleva un estado. Esto es lo que hace verificable la
Task 9: la prueba exige que exista **toda ruta `vigente`** y no exige las
`planificada`.

```markdown
| Ruta | Respuesta | Estado |
|---|---|---|
| `GET /metricas` | `Metricas` | vigente |
| `GET /cola?riesgo=` | `ItemCola[]` | vigente |
| `GET /listas?especialidad=` | `Listas` | vigente |
| `GET /pacientes` | `Episodio[]` | vigente |
| `GET /pacientes/{id}` | `Ficha` | vigente |
| `GET /fuentes` | `Fuente[]` | vigente |
| `GET /incidencias?estado=&fuenteId=` | `Incidencia[]` | vigente |
| `PATCH /propuestas/{id}` | `Propuesta` | vigente |
| `PATCH /incidencias/{id}` | `Incidencia` | vigente |
| `POST /agentes/{agente}/corridas` | `Corrida` | vigente |
| `GET /corridas` | `Corrida[]` | vigente |
| `GET /corridas/{id}` | `Corrida` | vigente |
| `GET /corridas/{id}/eventos` | SSE | vigente |
| `POST /corridas/{id}/continuar` | `Corrida` | planificada |
```

Sin esta columna la prueba de conformidad exigiría rutas que aún no existen, quedaría
roja desde el primer día y se terminaría desactivando. `POST /corridas/{id}/continuar`
es hoy la única en esa situación: el resto de las rutas de corridas se implementó en
`app/api/corridas.py` y entra en la verificación.

- [ ] **Step 4: Enlazar desde `web/`**

En `web/docs/superpowers/seguimiento-2026-08-05.md`, agregar al final:

```markdown
## Contrato con el backend

La forma de estas pantallas y de sus route handlers está sujeta al contrato normativo
en `../../../api/docs/contrato-web-api.md`. Varios puntos anotados arriba —el total
por especialidad que incluye egresados, la ficha que descarta episodios— quedan
resueltos allí, y `web/` está fuera de norma hasta el corte.
```

- [ ] **Step 5: Commit**

```bash
git add docs/contrato-web-api.md
git commit -m "docs: publicar el contrato normativo entre web y api"
```

El archivo de `web/` se commitea en su propio repositorio:

```bash
cd ../web && git add docs/superpowers/seguimiento-2026-08-05.md
git commit -m "docs: apuntar al contrato normativo con el backend"
```

---

### Task 2: camelCase en toda la salida

**Files:**
- Modify: `app/api/esquemas.py`
- Test: `tests/test_conformidad.py` (crear)

**Interfaces:**
- Produces: `Salida`, clase base de la que heredan todos los esquemas de respuesta.
  Aplica `alias_generator=to_camel`, `populate_by_name=True` y `from_attributes=True`.

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/test_conformidad.py`:

```python
"""Verifica que la salida cumpla las reglas transversales del contrato."""

from tests.fabricas import crear_episodio, crear_paciente


async def test_los_campos_de_salida_son_camel_case(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente)

    respuesta = await cliente.get(f"/pacientes/{paciente.id}")

    episodio = respuesta.json()["episodios"][0]
    assert "fechaIngreso" in episodio
    assert "fecha_ingreso" not in episodio
```

- [ ] **Step 2: Ejecutar el test para verificar que falla**

Run: `uv run pytest tests/test_conformidad.py -v`
Expected: FAIL con `KeyError` o `assert 'fechaIngreso' in {...}`.

- [ ] **Step 3: Agregar la clase base en `app/api/esquemas.py`**

Reemplazar la constante `DESDE_ORM` por una clase base y hacer que **todos** los
modelos del archivo hereden de ella:

```python
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class Salida(BaseModel):
    """Base de todo esquema de la API.

    `alias_generator` publica camelCase sin renombrar nada en Python.
    `populate_by_name` permite construir los modelos con los nombres snake_case
    del ORM, que es como los arma el router. `from_attributes` es lo que permite
    validar objetos ORM directamente.
    """

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )
```

Cambiar cada `class X(BaseModel)` por `class X(Salida)` y borrar las líneas
`model_config = DESDE_ORM`. Incluye los esquemas de entrada `ResolucionPropuesta` y
`ResolucionIncidencia`: con `populate_by_name` aceptan ambas formas, así que el cuerpo
puede llegar en camelCase.

**`CorridaSalida` también.** Vive en `app/api/corridas.py` con su propio
`model_config = {"from_attributes": True}` y no en `esquemas.py`. Moverla a
`app/api/esquemas.py`, hacerla heredar de `Salida` y completarla con los dos campos
que el contrato exige y hoy no publica:

```python
class CorridaSalida(Salida):
    id: uuid.UUID
    agente: NombreAgente
    estado: str
    session_id: str | None
    iniciada_en: datetime
    terminada_en: datetime | None
    costo_usd: float | None
    error: str | None
```

`NombreAgente` se define en la Task 8; hasta entonces dejar `agente: str` y cerrarlo
allí. Actualizar el import en `app/api/corridas.py`.

- [ ] **Step 4: Ejecutar la suite completa**

Run: `uv run pytest -v`
Expected: PASS el test nuevo. Los tests existentes de `tests/test_lectura.py` y
`tests/test_decisiones.py` que leen claves snake_case del JSON **fallarán**; hay que
actualizar esas claves a camelCase en el mismo commit (por ejemplo
`cuerpo["paciente_nombre"]` pasa a `cuerpo["pacienteNombre"]`).

- [ ] **Step 5: Ejecutar la suite hasta verde**

Run: `uv run pytest && uv run ruff check .`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/api/esquemas.py tests/
git commit -m "feat: publicar la salida de la API en camelCase"
```

---

### Task 3: Migración del esquema

**Files:**
- Modify: `app/db/modelos.py`
- Create: `alembic/versions/<hash>_alinear_con_el_contrato.py` (generado)
- Modify: `tests/fabricas.py`

**Interfaces:**
- Produces: `Hito.fecha` nulable, `Hito.observacion`, `Fuente.etiqueta`,
  `Fuente.detalle`, `Incidencia.fuente_id` como FK a `fuente.id`.

- [ ] **Step 1: Escribir el test que falla**

Agregar a `tests/test_modelos.py`:

```python
from app.db.modelos import Fuente, Hito, Incidencia


async def test_un_hito_puede_no_tener_fecha(sesion):
    """Un hito sin fecha es un hito que aun no ocurre: es el vacio de trazabilidad."""
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)

    hito = Hito(
        episodio_id=episodio.id,
        tipo="agendamiento",
        fecha=None,
        fuente="Excel SOME",
        observacion="Sin cupo asignado.",
    )
    sesion.add(hito)
    await sesion.flush()

    assert hito.fecha is None
    assert hito.observacion == "Sin cupo asignado."


async def test_la_incidencia_referencia_la_fuente_por_id(sesion):
    fuente = Fuente(nombre="Excel SOME", etiqueta="Planilla SOME", detalle="Carga diaria.")
    sesion.add(fuente)
    await sesion.flush()

    incidencia = Incidencia(
        fuente_id=fuente.id,
        episodio_id=None,
        motivo="RUT invalido en la fila 42.",
    )
    sesion.add(incidencia)
    await sesion.flush()

    assert incidencia.fuente_id == fuente.id
    assert incidencia.episodio_id is None
```

Los imports de `crear_paciente` y `crear_episodio` salen de `tests.fabricas`.

- [ ] **Step 2: Ejecutar el test para verificar que falla**

Run: `uv run pytest tests/test_modelos.py -v`
Expected: FAIL — `TypeError` por `observacion` inexistente y `fuente_id` inexistente.

- [ ] **Step 3: Modificar `app/db/modelos.py`**

En `Hito`:

```python
    # `null` = el hito todavia no ocurre. Es lo que hace visible un vacio de
    # trazabilidad: un hito ausente y un hito pendiente no son lo mismo.
    fecha: Mapped[date | None] = mapped_column(Date, nullable=True)
    observacion: Mapped[str | None] = mapped_column(Text, nullable=True)
```

En `Fuente`, después de `nombre`:

```python
    #: Identidad estable, derivada del nombre una sola vez con
    #: `slug_desde_nombre`. Es lo que se publica y lo que se lee en la matriz de
    #: trazabilidad: un UUID no le dice nada a quien mira una respuesta.
    slug: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    #: Nombre largo, para leerlo fuera de una tabla.
    etiqueta: Mapped[str] = mapped_column(String(150), default="")
    detalle: Mapped[str] = mapped_column(Text, default="")
```

En `Incidencia`, reemplazar `fuente: Mapped[str]` por:

```python
    fuente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("fuente.id"), index=True)
```

En `Hito`, la misma referencia y la restricción única que la ingesta de la maestra usa
como clave de upsert:

```python
class Hito(Base):
    __tablename__ = "hito"
    __table_args__ = (
        UniqueConstraint(
            "episodio_id", "tipo", "fuente_id", name="uq_hito_episodio_tipo_fuente"
        ),
    )
    ...
    fuente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("fuente.id"), index=True)

    fuente: Mapped["Fuente"] = relationship(lazy="selectin")

    @property
    def fuente_slug(self) -> str:
        """`selectin` porque el dominio lee esto fuera de la sesion."""
        return self.fuente.slug
```

Agregar `UniqueConstraint` al import de `sqlalchemy`, y crear `app/dominio/slug.py`
con `slug_desde_nombre(nombre) -> str` —mayúsculas, sin acentos, guion bajo por
separador—, que es el traslado de `idDesdeNombre` desde `web`: dos generadores del
mismo identificador en dos lenguajes divergen en el primer nombre con acento.

Referenciar la fuente por id en `Hito` —y no solo en `Incidencia`— resuelve el punto 1
de `docs/superpowers/specs/2026-08-05-reconciliacion-contrato-maestra.md`. Además,
`cobertura_fuentes` pasa a agrupar por `fuente_slug` y deja de contar las fechas nulas
como inconsistencia.

- [ ] **Step 4: Actualizar las fábricas**

En `tests/fabricas.py`, `crear_incidencia` pasa a exigir una fuente, y se agrega una
fábrica de fuente. El RUT por defecto pasa al formato canónico del contrato, **sin
puntos**:

```python
async def crear_fuente(sesion, **kwargs) -> Fuente:
    datos = {
        "nombre": "Excel SOME",
        "etiqueta": "Planilla de SOME",
        "detalle": "Carga diaria del equipo de admision.",
        "salud": "verde",
    } | kwargs
    # El slug se deriva del nombre si quien llama no lo fija, para que las
    # pruebas no tengan que repetir la regla en cada caso.
    datos.setdefault("slug", slug_desde_nombre(datos["nombre"]))
    fuente = Fuente(**datos)
    sesion.add(fuente)
    await sesion.flush()
    return fuente


async def crear_incidencia(sesion, fuente: Fuente, **kwargs) -> Incidencia:
    datos = {
        "fuente_id": fuente.id,
        "motivo": "RUT con digito verificador invalido en la fila 42.",
        "estado": "abierta",
    } | kwargs
    incidencia = Incidencia(**datos)
    sesion.add(incidencia)
    await sesion.flush()
    return incidencia
```

Y en `crear_paciente`, `"rut": "12345678-5"`.

Actualizar las llamadas a `crear_incidencia` en `tests/test_lectura.py` y
`tests/test_decisiones.py` para que reciban la fuente, y la aserción del RUT en
`test_listar_pacientes`.

- [ ] **Step 5: Ejecutar los tests**

Run: `uv run pytest -v`
Expected: PASS.

- [ ] **Step 6: Generar la migración**

```bash
uv run alembic revision --autogenerate -m "alinear con el contrato"
```

Revisar el archivo generado en `alembic/versions/`: `autogenerate` **no** infiere la
conversión de `incidencia.fuente` (texto) a `fuente_id` (FK). Reemplazar el
`drop_column`/`add_column` que produzca por una migración de datos que preserve las
filas existentes:

```python
def upgrade() -> None:
    op.add_column("incidencia", sa.Column("fuente_id", sa.UUID(), nullable=True))
    op.execute(
        "UPDATE incidencia SET fuente_id = fuente.id "
        "FROM fuente WHERE fuente.nombre = incidencia.fuente"
    )
    op.alter_column("incidencia", "fuente_id", nullable=False)
    op.create_index("ix_incidencia_fuente_id", "incidencia", ["fuente_id"])
    op.create_foreign_key(None, "incidencia", "fuente", ["fuente_id"], ["id"])
    op.drop_column("incidencia", "fuente")
```

- [ ] **Step 7: Aplicar y verificar la migración**

```bash
uv run alembic upgrade head
uv run alembic downgrade -1
uv run alembic upgrade head
```

Expected: las tres corren sin error. El ciclo de ida y vuelta es lo que prueba que el
`downgrade` está escrito.

- [ ] **Step 8: Commit**

```bash
git add app/db/modelos.py alembic/versions/ tests/
git commit -m "feat: alinear el esquema con el contrato"
```

---

### Task 4: Forma del episodio y de la cobertura

**Files:**
- Modify: `app/api/esquemas.py`, `app/api/lectura.py`, `app/db/repos.py`
- Test: `tests/test_lectura.py`

**Interfaces:**
- Consumes: `Salida` (Task 2).
- Produces: `EpisodioSalida` con `paciente: PacienteSalida`, `fecha_ultimo_movimiento`,
  `cerrado: bool`, `ges: EstadoGesSalida`. `CoberturaSalida` con `fecha` y
  `observacion`. `repos.listar_hitos_por_episodios(sesion, ids) -> dict[UUID, list[Hito]]`.

- [ ] **Step 1: Escribir los tests que fallan**

En `tests/test_lectura.py`:

```python
async def test_el_episodio_publica_el_paciente_anidado_y_el_estado_ges(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(
        sesion, paciente, es_ges=True, plazo_ges_dias=60, fecha_ingreso=date(2026, 7, 1)
    )

    cuerpo = (await cliente.get("/pacientes")).json()

    episodio = cuerpo[0]
    assert episodio["paciente"]["nombre"] == paciente.nombre
    assert episodio["paciente"]["rut"] == "12345678-5"
    assert episodio["ges"]["aplica"] is True
    assert episodio["ges"]["plazo"] == 60
    assert episodio["cerrado"] is False
    assert "fechaUltimoMovimiento" in episodio


async def test_el_estado_ges_es_nulo_cuando_no_aplica(cliente, sesion):
    """`null`, no `0`: el dia 0 es un dia valido dentro de un plazo."""
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente, es_ges=False, plazo_ges_dias=None)

    cuerpo = (await cliente.get("/pacientes")).json()

    assert cuerpo[0]["ges"] == {
        "aplica": False,
        "diaActual": None,
        "plazo": None,
        "vencido": False,
    }


async def test_un_episodio_egresado_viene_marcado_como_cerrado(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente, estado_ruta="egresado")

    cuerpo = (await cliente.get("/pacientes")).json()

    assert cuerpo[0]["cerrado"] is True
```

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_lectura.py -v`
Expected: FAIL con `KeyError: 'paciente'`.

- [ ] **Step 3: Reescribir los esquemas en `app/api/esquemas.py`**

```python
class EstadoGesSalida(Salida):
    aplica: bool
    #: `null` cuando el episodio no es GES. Nunca `0`: el dia 0 es valido.
    dia_actual: int | None
    plazo: int | None
    vencido: bool


class EpisodioSalida(Salida):
    id: uuid.UUID
    paciente: PacienteSalida
    especialidad: str
    establecimiento: str
    fecha_ingreso: date
    fecha_ultimo_movimiento: date
    es_ges: bool
    plazo_ges_dias: int | None
    dias_espera: int
    dias_sin_movimiento: int
    riesgo: Riesgo
    ges: EstadoGesSalida
    estado_ruta: str
    #: Derivado de `estado_ruta`: un episodio egresado ya no espera.
    cerrado: bool


class CoberturaSalida(Salida):
    tipo: str
    #: `null` = el hito todavia no ocurre.
    fecha: date | None
    fuentes: list[str]
    inconsistente: bool
    observacion: str | None
```

- [ ] **Step 4: Actualizar `_a_salida` en `app/api/lectura.py`**

```python
#: Estado de ruta que saca al episodio de la lista de espera.
ESTADO_CERRADO = "egresado"


def _a_salida(episodio: Episodio, dia: date) -> EpisodioSalida:
    ges = estado_ges(episodio, dia)
    return EpisodioSalida(
        id=episodio.id,
        paciente=PacienteSalida.model_validate(episodio.paciente),
        especialidad=episodio.especialidad,
        establecimiento=episodio.establecimiento,
        fecha_ingreso=episodio.fecha_ingreso,
        fecha_ultimo_movimiento=episodio.fecha_ultimo_movimiento,
        es_ges=episodio.es_ges,
        plazo_ges_dias=episodio.plazo_ges_dias,
        dias_espera=dias_espera(episodio, dia),
        dias_sin_movimiento=(dia - episodio.fecha_ultimo_movimiento).days,
        riesgo=clasificar_riesgo(episodio, dia),
        ges=EstadoGesSalida(
            aplica=ges.aplica,
            dia_actual=ges.dia_actual,
            plazo=ges.plazo,
            vencido=ges.vencido,
        ),
        estado_ruta=episodio.estado_ruta,
        cerrado=episodio.estado_ruta == ESTADO_CERRADO,
    )
```

- [ ] **Step 5: Extender `cobertura_fuentes` para arrastrar fecha y observación**

En `app/dominio/trazabilidad.py`, `HitoLike` gana `fecha: date | None` y
`observacion: str | None`, y `CoberturaHito` los publica:

```python
@dataclass(frozen=True)
class CoberturaHito:
    tipo: str
    fecha: date | None
    fuentes: frozenset[str]
    inconsistente: bool
    observacion: str | None
```

Dentro de `cobertura_fuentes`, al agregar por tipo, quedarse con la **primera fecha no
nula** encontrada y con la primera observación no nula. La inconsistencia sigue
calculándose sobre el conjunto de fechas no nulas: un hito que una fuente fecha y otra
no, no es una contradicción, es cobertura parcial.

- [ ] **Step 6: Agregar `listar_hitos_por_episodios` en `app/db/repos.py`**

```python
async def listar_hitos_por_episodios(
    sesion: AsyncSession, episodio_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, list[Hito]]:
    """Hitos de varios episodios en una sola consulta.

    Misma razon que `listar_propuestas_por_episodios`: la ficha de un paciente
    con N episodios haria N consultas.
    """
    ids = list(episodio_ids)
    agrupados: dict[uuid.UUID, list[Hito]] = defaultdict(list)
    if not ids:
        return agrupados

    resultado = await sesion.scalars(
        sa.select(Hito).where(Hito.episodio_id.in_(ids)).order_by(Hito.fecha)
    )
    for hito in resultado:
        agrupados[hito.episodio_id].append(hito)
    return agrupados
```

- [ ] **Step 7: Ejecutar los tests**

Run: `uv run pytest && uv run ruff check .`
Expected: PASS. Actualizar las aserciones de los tests existentes que leían
`pacienteNombre` o `gesVencido`.

- [ ] **Step 8: Commit**

```bash
git add app/ tests/
git commit -m "feat: alinear la forma del episodio y de la cobertura con el contrato"
```

---

### Task 5: Formas de los endpoints de lectura

**Files:**
- Modify: `app/api/esquemas.py`, `app/api/lectura.py`, `app/db/repos.py`
- Test: `tests/test_lectura.py`

**Interfaces:**
- Consumes: `EpisodioSalida`, `CoberturaSalida` (Task 4).
- Produces: `ItemCola{episodio, propuestas}`, `ResumenEspecialidad`, `Listas`,
  `EpisodioFicha`, `Ficha`.

- [ ] **Step 1: Escribir los tests que fallan**

```python
async def test_la_cola_solo_trae_episodios_con_propuesta_pendiente(cliente, sesion):
    paciente = await crear_paciente(sesion)
    con_propuesta = await crear_episodio(sesion, paciente)
    await crear_episodio(sesion, paciente, especialidad="Cardiologia")
    await crear_propuesta(sesion, con_propuesta)

    cuerpo = (await cliente.get("/cola")).json()

    assert len(cuerpo) == 1
    assert cuerpo[0]["episodio"]["id"] == str(con_propuesta.id)
    assert len(cuerpo[0]["propuestas"]) == 1


async def test_una_propuesta_ya_resuelta_saca_al_episodio_de_la_cola(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    await crear_propuesta(sesion, episodio, estado="aprobada")

    assert (await cliente.get("/cola")).json() == []


async def test_listas_separa_en_espera_de_cerrados(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente, especialidad="Traumatologia")
    await crear_episodio(
        sesion, paciente, especialidad="Traumatologia", estado_ruta="egresado"
    )

    cuerpo = (await cliente.get("/listas")).json()

    resumen = cuerpo["especialidades"][0]
    assert resumen["nombre"] == "Traumatologia"
    assert resumen["enEspera"] == 1
    assert resumen["cerrados"] == 1
    assert len(cuerpo["items"]) == 2


async def test_la_ficha_da_cobertura_por_episodio(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente, especialidad="Traumatologia")
    await crear_episodio(sesion, paciente, especialidad="Cardiologia")

    cuerpo = (await cliente.get(f"/pacientes/{paciente.id}")).json()

    assert len(cuerpo["episodios"]) == 2
    assert "cobertura" in cuerpo["episodios"][0]
    assert "propuestas" in cuerpo["episodios"][0]
    assert "cobertura" not in cuerpo


async def test_las_incidencias_se_filtran_por_fuente(cliente, sesion):
    una = await crear_fuente(sesion, nombre="Excel SOME")
    otra = await crear_fuente(sesion, nombre="SIGTE")
    await crear_incidencia(sesion, una)
    await crear_incidencia(sesion, otra)

    cuerpo = (await cliente.get(f"/incidencias?fuenteId={una.id}")).json()

    assert len(cuerpo) == 1
    assert cuerpo[0]["fuenteId"] == str(una.id)
```

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_lectura.py -v`
Expected: FAIL.

- [ ] **Step 3: Definir los esquemas nuevos en `app/api/esquemas.py`**

```python
class ItemCola(Salida):
    episodio: EpisodioSalida
    propuestas: list[PropuestaSalida]


class ResumenEspecialidad(Salida):
    nombre: str
    #: Excluye los egresados. La cifra que el tablero llama «en espera».
    en_espera: int
    cerrados: int
    rojos: int


class Listas(Salida):
    especialidades: list[ResumenEspecialidad]
    items: list[EpisodioSalida]


class EpisodioFicha(EpisodioSalida):
    cobertura: list[CoberturaSalida]
    propuestas: list[PropuestaSalida]


class Ficha(Salida):
    paciente: PacienteSalida
    episodios: list[EpisodioFicha]
```

`ItemCola` pierde el campo `riesgo`: vive en `episodio.riesgo` y repetirlo permite que
las dos copias se contradigan.

- [ ] **Step 4: Reescribir los routers en `app/api/lectura.py`**

`/cola` filtra por propuesta pendiente:

```python
@router.get("/cola", response_model=list[ItemCola])
async def cola(
    riesgo: Riesgo | None = Query(default=None),
    sesion: AsyncSession = Depends(obtener_sesion),
):
    """Cola de trabajo: solo lo que espera resolucion humana."""
    dia = hoy()
    salidas = [_a_salida(e, dia) for e in await repos.listar_episodios(sesion)]
    if riesgo is not None:
        salidas = [s for s in salidas if s.riesgo == riesgo]

    pendientes = await repos.listar_propuestas_por_episodios(
        sesion, (s.id for s in salidas), estado="pendiente"
    )
    return [
        ItemCola(
            episodio=salida,
            propuestas=[PropuestaSalida.model_validate(p) for p in pendientes[salida.id]],
        )
        for salida in salidas
        if pendientes.get(salida.id)
    ]
```

`listar_propuestas_por_episodios` gana el parámetro `estado: str | None = None`, que
aplica `where(Propuesta.estado == estado)` cuando no es `None`.

`/listas` arma el resumen:

```python
@router.get("/listas", response_model=Listas)
async def listas(
    especialidad: str | None = None, sesion: AsyncSession = Depends(obtener_sesion)
):
    dia = hoy()
    todas = [_a_salida(e, dia) for e in await repos.listar_episodios(sesion)]

    especialidades = [
        ResumenEspecialidad(
            nombre=nombre,
            en_espera=sum(1 for s in grupo if not s.cerrado),
            cerrados=sum(1 for s in grupo if s.cerrado),
            rojos=sum(1 for s in grupo if s.riesgo == "rojo"),
        )
        for nombre, grupo in _por_especialidad(todas)
    ]

    items = [s for s in todas if especialidad is None or s.especialidad == especialidad]
    return Listas(especialidades=especialidades, items=items)


def _por_especialidad(
    salidas: list[EpisodioSalida],
) -> list[tuple[str, list[EpisodioSalida]]]:
    """Agrupa por especialidad, en orden alfabetico."""
    grupos: dict[str, list[EpisodioSalida]] = defaultdict(list)
    for salida in salidas:
        grupos[salida.especialidad].append(salida)
    return sorted(grupos.items())
```

El resumen se calcula sobre **todas** las especialidades, no sobre el filtro: el índice
lateral debe seguir mostrando el resto aunque haya una seleccionada.

`_por_especialidad` necesita `from collections import defaultdict` al inicio de
`app/api/lectura.py`.

`/pacientes` devuelve episodios; la ficha, cobertura por episodio:

```python
@router.get("/pacientes", response_model=list[EpisodioSalida])
async def listar_pacientes(sesion: AsyncSession = Depends(obtener_sesion)):
    dia = hoy()
    return [_a_salida(e, dia) for e in await repos.listar_episodios(sesion)]


@router.get("/pacientes/{paciente_id}", response_model=Ficha)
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
    ids = [e.id for e in episodios]
    hitos = await repos.listar_hitos_por_episodios(sesion, ids)
    propuestas = await repos.listar_propuestas_por_episodios(sesion, ids)

    return Ficha(
        paciente=PacienteSalida.model_validate(paciente),
        episodios=[
            EpisodioFicha(
                **_a_salida(e, dia).model_dump(),
                cobertura=[
                    CoberturaSalida(
                        tipo=c.tipo,
                        fecha=c.fecha,
                        fuentes=sorted(c.fuentes),
                        inconsistente=c.inconsistente,
                        observacion=c.observacion,
                    )
                    for c in cobertura_fuentes(hitos[e.id])
                ],
                propuestas=[PropuestaSalida.model_validate(p) for p in propuestas[e.id]],
            )
            for e in episodios
        ],
    )
```

`/incidencias` gana el filtro por fuente: `listar_incidencias` acepta
`fuente_id: uuid.UUID | None = None` y aplica `where(Incidencia.fuente_id == fuente_id)`.

- [ ] **Step 5: Ejecutar los tests**

Run: `uv run pytest && uv run ruff check .`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add app/ tests/
git commit -m "feat: alinear las formas de los endpoints de lectura con el contrato"
```

---

### Task 6: Métricas

**Files:**
- Create: `app/api/metricas.py`
- Modify: `app/api/esquemas.py`, `app/api/lectura.py`
- Test: `tests/test_metricas.py` (crear)

**Interfaces:**
- Consumes: `EpisodioSalida` (Task 4).
- Produces: `calcular_metricas(salidas, hitos_por_episodio, hoy) -> Metricas`.

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/test_metricas.py`:

```python
from datetime import date

from tests.fabricas import crear_episodio, crear_paciente


async def test_en_espera_excluye_los_egresados(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente)
    await crear_episodio(sesion, paciente, estado_ruta="egresado")

    cuerpo = (await cliente.get("/metricas")).json()

    assert cuerpo["enEspera"] == 1


async def test_sin_movimiento_cuenta_tambien_los_rojos(cliente, sesion):
    """El KPI mide estancamiento, no color: un caso rojo y estancado cuenta."""
    paciente = await crear_paciente(sesion)
    # GES vencido (rojo) y ademas 200 dias sin movimiento.
    await crear_episodio(
        sesion,
        paciente,
        es_ges=True,
        plazo_ges_dias=30,
        fecha_ingreso=date(2025, 1, 1),
        fecha_ultimo_movimiento=date(2025, 1, 1),
    )

    cuerpo = (await cliente.get("/metricas")).json()

    assert cuerpo["sinMovimiento"] == 1
```

**Enmienda del punto 8 de la reconciliación:** `flujoMensual` queda **definido en el
documento de contrato y fuera de vigencia**. No se implementa aquí, y su fila en la
tabla de rutas de la Task 1 lleva ese estado, de modo que la prueba de conformidad de
la Task 10 no lo exija.

La razón es de dato, no de diseño: la tabla maestra no reporta agendamiento ni egreso,
así que el gráfico saldría con dos de sus tres series en cero, y eso se lee como error
y no como el hallazgo que es. La forma queda acordada para cuando exista una fuente
que reporte esos hitos.

Los dos tests que siguen —y el campo `flujo_mensual` de `Metricas` junto con la clase
`PuntoFlujo`— **no se escriben en esta tarea**. Se conservan como la especificación
ejecutable de lo que habrá que cumplir cuando entre en vigencia:

```python
# NO IMPLEMENTAR TODAVIA — ver la enmienda de arriba.
async def test_el_flujo_mensual_trae_doce_puntos(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente)

    cuerpo = (await cliente.get("/metricas")).json()

    assert len(cuerpo["flujoMensual"]) == 12
    punto = cuerpo["flujoMensual"][0]
    assert set(punto) == {
        "mes",
        "ingresos",
        "agendamientos",
        "egresos",
        "ingresosAcumulados",
        "agendadosAcumulados",
        "egresosAcumulados",
    }
    assert len(punto["mes"]) == 7  # YYYY-MM


async def test_los_acumulados_no_decrecen(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente)

    puntos = (await cliente.get("/metricas")).json()["flujoMensual"]

    acumulados = [p["ingresosAcumulados"] for p in puntos]
    assert acumulados == sorted(acumulados)
```

Fin del bloque no implementado. Los tests que **sí** se escriben en esta tarea son los
de `enEspera`, `fueraDePlazo`, `sinMovimiento` y `trazabilidadOk`.

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_metricas.py -v`
Expected: FAIL con `KeyError: 'trazabilidadOk'`.

- [ ] **Step 3: Definir los esquemas**

`PuntoFlujo` no se define todavía: sale de `Metricas` junto con el resto de la
enmienda del punto 8. Se conserva aquí su forma acordada.

```python
# NO IMPLEMENTAR TODAVIA.
class PuntoFlujo(Salida):
    #: `YYYY-MM`. El nombre del mes es presentacion y lo pone el cliente.
    mes: str
    ingresos: int
    agendamientos: int
    egresos: int
    #: Acumulados desde el origen del dataset, no desde el inicio de la ventana:
    #: la carga anterior a los doce meses tambien forma parte de la cola.
    ingresos_acumulados: int
    agendados_acumulados: int
    egresos_acumulados: int


class Metricas(Salida):
    en_espera: int
    fuera_de_plazo: int
    sin_movimiento: int
    #: Porcentaje promedio de cobertura de fuentes, redondeado.
    trazabilidad_ok: int
    propuestas_pendientes: int
```

- [ ] **Step 4: Implementar `app/api/metricas.py`**

```python
"""Calculo de los indicadores del tablero.

Vive fuera del router porque el flujo acumulado tiene reglas propias que no son
las de un endpoint: fronteras anidadas, ventana movil y acumulados que arrancan
antes de la ventana.
"""

import uuid
from collections import defaultdict
from dataclasses import dataclass
from datetime import date

from app.api.esquemas import EpisodioSalida, Metricas, PuntoFlujo
from app.db.modelos import Hito
from app.dominio.riesgo import DIAS_SIN_MOVIMIENTO_ALERTA
from app.dominio.trazabilidad import cobertura_fuentes

#: Meses que abarca la ventana del flujo, incluido el mes actual.
MESES_VENTANA = 12
#: Hitos que marcan las tres fronteras del diagrama de flujo acumulado.
HITOS_ESPERADOS = ("derivacion", "priorizacion", "agendamiento", "atencion", "egreso")


@dataclass(frozen=True)
class FechasDeEstado:
    """Fecha en que un episodio alcanzo cada frontera del flujo.

    El diagrama acumulado exige fronteras anidadas: nadie egresa sin haber
    estado agendado, ni queda agendado antes de ingresar. El dataset real no
    siempre lo cumple, asi que el agendamiento se ajusta al rango valido. Sin
    ese ajuste alguna banda tendria grosor negativo.
    """

    ingreso: date
    agendamiento: date | None
    egreso: date | None


def fechas_de_estado(episodio: EpisodioSalida, hitos: list[Hito]) -> FechasDeEstado:
    def fecha_de(tipo: str) -> date | None:
        return next((h.fecha for h in hitos if h.tipo == tipo and h.fecha is not None), None)

    ingreso = episodio.fecha_ingreso
    egreso = fecha_de("egreso")
    agendamiento = fecha_de("agendamiento")

    # Un egreso sin agendamiento previo lo implica.
    if egreso is not None and (agendamiento is None or agendamiento > egreso):
        agendamiento = egreso
    if agendamiento is not None and agendamiento < ingreso:
        agendamiento = ingreso

    return FechasDeEstado(ingreso=ingreso, agendamiento=agendamiento, egreso=egreso)


def _clave(momento: date) -> str:
    return momento.strftime("%Y-%m")


def _meses_de_la_ventana(hoy: date) -> list[str]:
    claves = []
    for atras in range(MESES_VENTANA - 1, -1, -1):
        # El dia se fija en 1 antes de restar meses: sobre un dia 29-31 el mes
        # destino desborda al siguiente y la serie repite y saltea meses.
        ano, mes = divmod((hoy.year * 12 + hoy.month - 1) - atras, 12)
        claves.append(f"{ano:04d}-{mes + 1:02d}")
    return claves


def calcular_metricas(
    salidas: list[EpisodioSalida],
    hitos_por_episodio: dict[uuid.UUID, list[Hito]],
    propuestas_pendientes: int,
    hoy: date,
) -> Metricas:
    fechas = [fechas_de_estado(s, hitos_por_episodio.get(s.id, [])) for s in salidas]
    meses = _meses_de_la_ventana(hoy)
    inicio = meses[0]

    por_mes: dict[str, dict[str, int]] = defaultdict(
        lambda: {"ingresos": 0, "agendamientos": 0, "egresos": 0}
    )
    previos = {"ingresos": 0, "agendamientos": 0, "egresos": 0}

    for f in fechas:
        for nombre, momento in (
            ("ingresos", f.ingreso),
            ("agendamientos", f.agendamiento),
            ("egresos", f.egreso),
        ):
            if momento is None:
                continue
            clave = _clave(momento)
            if clave < inicio:
                previos[nombre] += 1
            elif clave in meses:
                por_mes[clave][nombre] += 1

    flujo = []
    acumulados = dict(previos)
    for clave in meses:
        del_mes = por_mes[clave]
        for nombre in acumulados:
            acumulados[nombre] += del_mes[nombre]
        flujo.append(
            PuntoFlujo(
                mes=clave,
                ingresos=del_mes["ingresos"],
                agendamientos=del_mes["agendamientos"],
                egresos=del_mes["egresos"],
                ingresos_acumulados=acumulados["ingresos"],
                agendados_acumulados=acumulados["agendamientos"],
                egresos_acumulados=acumulados["egresos"],
            )
        )

    coberturas = [
        _porcentaje_cobertura(hitos_por_episodio.get(s.id, [])) for s in salidas
    ]
    promedio = sum(coberturas) / len(coberturas) if coberturas else 0.0

    return Metricas(
        en_espera=sum(1 for s in salidas if not s.cerrado),
        fuera_de_plazo=sum(1 for s in salidas if s.ges.vencido),
        # Cuenta todo episodio estancado, sea rojo o ambar: el KPI mide
        # estancamiento, que es independiente del semaforo.
        sin_movimiento=sum(
            1 for s in salidas if s.dias_sin_movimiento > DIAS_SIN_MOVIMIENTO_ALERTA
        ),
        trazabilidad_ok=round(promedio),
        propuestas_pendientes=propuestas_pendientes,
        flujo_mensual=flujo,
    )


def _porcentaje_cobertura(hitos: list[Hito]) -> float:
    """Proporcion de hitos esperados respaldados por al menos una fuente."""
    respaldados = {c.tipo for c in cobertura_fuentes(hitos) if c.fuentes}
    return 100.0 * len(respaldados) / len(HITOS_ESPERADOS)
```

- [ ] **Step 5: Conectar el router**

En `app/api/lectura.py`, reemplazar el cuerpo de `metricas` por:

```python
@router.get("/metricas", response_model=Metricas)
async def metricas(sesion: AsyncSession = Depends(obtener_sesion)):
    dia = hoy()
    episodios = await repos.listar_episodios(sesion)
    salidas = [_a_salida(e, dia) for e in episodios]
    hitos = await repos.listar_hitos_por_episodios(sesion, (e.id for e in episodios))
    pendientes = await repos.listar_propuestas(sesion, estado="pendiente")

    return calcular_metricas(salidas, hitos, len(pendientes), dia)
```

- [ ] **Step 6: Ejecutar los tests**

Run: `uv run pytest && uv run ruff check .`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add app/api/metricas.py app/api/esquemas.py app/api/lectura.py tests/test_metricas.py
git commit -m "feat: calcular los indicadores del tablero segun el contrato"
```

---

### Task 7: Errores

**Files:**
- Modify: `app/main.py`, `app/api/decisiones.py`
- Test: `tests/test_decisiones.py`, `tests/test_conformidad.py`

**Interfaces:**
- Produces: `400 parametro_invalido` para validación de query y path;
  `409 incidencia_ya_resuelta`.

- [ ] **Step 1: Escribir los tests que fallan**

En `tests/test_conformidad.py`:

```python
async def test_un_riesgo_invalido_devuelve_400_con_la_forma_del_contrato(cliente):
    respuesta = await cliente.get("/cola?riesgo=morado")

    assert respuesta.status_code == 400
    cuerpo = respuesta.json()
    assert cuerpo["error"] == "parametro_invalido"
    assert "detalle" in cuerpo
```

En `tests/test_decisiones.py`:

```python
async def test_resolver_dos_veces_una_incidencia_devuelve_409(cliente, sesion):
    fuente = await crear_fuente(sesion)
    incidencia = await crear_incidencia(sesion, fuente, estado="resuelta")

    respuesta = await cliente.patch(
        f"/incidencias/{incidencia.id}", json={"estado": "resuelta"}
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["error"] == "incidencia_ya_resuelta"
```

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_conformidad.py tests/test_decisiones.py -v`
Expected: FAIL — hoy devuelven `422 error_de_validacion` y `200`.

- [ ] **Step 3: Cambiar el handler en `app/main.py`**

```python
    @app.exception_handler(RequestValidationError)
    async def manejar_validacion(_: Request, exc: RequestValidationError) -> JSONResponse:
        """Traduce los 422 de Pydantic al `400 parametro_invalido` del contrato.

        FastAPI responde 422 para query, path y body invalidos. El contrato
        distingue: un parametro mal formado es un 400 del cliente.
        """
        return JSONResponse(
            status_code=400,
            content={
                "error": "parametro_invalido",
                "detalle": jsonable_encoder(exc.errors()),
            },
        )
```

- [ ] **Step 4: Agregar el 409 en `app/api/decisiones.py`**

Antes de mutar la incidencia:

```python
    if incidencia.estado != "abierta":
        raise HTTPException(
            status_code=409,
            detail={
                "error": "incidencia_ya_resuelta",
                "detalle": f"estado actual: {incidencia.estado}",
            },
        )
```

- [ ] **Step 5: Ejecutar los tests**

Run: `uv run pytest && uv run ruff check .`
Expected: PASS. Los tests existentes que esperaban `422` pasan a esperar `400`.

- [ ] **Step 6: Commit**

```bash
git add app/main.py app/api/decisiones.py tests/
git commit -m "feat: alinear los codigos de error con el contrato"
```

---

### Task 8: RUT canónico y formas de propuesta, fuente e incidencia

**Files:**
- Modify: `app/dominio/rut.py`, `app/api/esquemas.py`, `app/api/lectura.py`
- Test: `tests/test_dominio.py`, `tests/test_lectura.py`

**Interfaces:**
**Enmiendas de la reconciliación en esta tarea.** `canonizar` **no levanta
`ValueError`** ante un valor no numérico: la tabla maestra entrega tokens
anonimizados (`'ANON-0000001'`), que no tienen dígito verificador que validar, y una
excepción ahí haría fallar la ingesta de las 500 filas. Sí conserva el error cuando el
valor *parece* un RUT chileno y su dígito no calza, que es el caso que el contrato
quería volver detectable (punto 6).

`PacienteSalida` publica `edad_rango: str` —`edadRango` en el JSON— y
`prevision: str | None`, en vez de `edad: int` y `prevision: str`: la fuente real
entrega tramo etario y 98 previsiones nulas de 500 (punto 5). La migración de esas dos
columnas la hace el plan de la maestra, que corre después; aquí solo cambia el esquema
de salida y su test.

`IncidenciaSalida` y la forma agregada del hito publican `fuente_slug` junto a
`fuente_id`: el id da la referencia, el slug es lo que se lee (punto 1).

Agregar estos dos casos a los tests de `canonizar`:

```python
def test_canonizar_devuelve_tal_cual_un_token_anonimizado():
    """La maestra entrega 'ANON-0000001': no hay digito verificador que validar."""
    assert canonizar("ANON-0000001") == "ANON-0000001"


def test_canonizar_sigue_rechazando_un_rut_chileno_mal_capturado():
    with pytest.raises(ValueError):
        canonizar("12.345.678-9")
```

- Produces: `canonizar(rut: str) -> str`, que devuelve `"12345678-9"` y levanta
  `ValueError` si el dígito verificador no calza. `FuenteSalida` con `etiqueta`,
  `detalle` y `salud: Riesgo`. `IncidenciaSalida` con `fuente_id`.

- [ ] **Step 1: Escribir los tests que fallan**

En `tests/test_dominio.py`:

```python
import pytest

from app.dominio.rut import canonizar


@pytest.mark.parametrize(
    "entrada",
    [
        "12.345.678-5",  # con puntos y guion
        "12345678-5",  # ya canonico
        "123456785",  # sin separadores
        "  12.345.678-5  ",  # con espacios alrededor
    ],
)
def test_canonizar_normaliza_cualquier_forma_de_escribir_el_rut(entrada):
    assert canonizar(entrada) == "12345678-5"


def test_canonizar_pone_el_digito_verificador_k_en_mayuscula():
    assert canonizar("20.347.878-k") == "20347878-K"


def test_canonizar_rechaza_un_digito_verificador_que_no_calza():
    with pytest.raises(ValueError):
        canonizar("12.345.678-9")
```

En `tests/test_lectura.py`:

```python
async def test_la_fuente_publica_etiqueta_detalle_y_salud(cliente, sesion):
    await crear_fuente(sesion)

    cuerpo = (await cliente.get("/fuentes")).json()

    assert cuerpo[0]["etiqueta"] == "Planilla de SOME"
    assert cuerpo[0]["detalle"].startswith("Carga diaria")
    assert cuerpo[0]["salud"] in {"rojo", "ambar", "verde"}
```

El RUT `20.347.878-k` es un caso real: el dígito verificador `K` aparece en minúscula
en las planillas de SOME y el contrato fija la mayúscula.

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_dominio.py tests/test_lectura.py -v`
Expected: FAIL con `ImportError: cannot import name 'canonizar'`.

- [ ] **Step 3: Implementar `canonizar` en `app/dominio/rut.py`**

```python
def canonizar(rut: str) -> str:
    """Lleva un RUT a la forma canonica del contrato: `12345678-9`.

    Acepta cualquier forma de escritura de las fuentes —con puntos, sin guion,
    con la K en minuscula— y valida el digito verificador. Un RUT que no calza
    no se normaliza en silencio: levanta `ValueError` para que el llamador
    levante incidencia en vez de guardar un identificador que no existe.
    """
    limpio = rut.strip().replace(".", "").replace("-", "").upper()
    if len(limpio) < 2 or not limpio[:-1].isdigit():
        raise ValueError(f"RUT mal formado: {rut!r}")

    numero, verificador = limpio[:-1], limpio[-1]
    if verificador != calcular_dv(int(numero)):
        raise ValueError(f"digito verificador invalido: {rut!r}")

    return f"{numero}-{verificador}"
```

Si `app/dominio/rut.py` no expone todavía una función que calcule el dígito, agregarla
con el nombre `calcular_dv(numero: int) -> str` y hacer que la validación existente la
use, en vez de duplicar el módulo 11.

- [ ] **Step 4: Cerrar las uniones y completar los esquemas**

En `app/api/esquemas.py`:

```python
NombreAgente = Literal["contralor", "recolector"]
EstadoPropuesta = Literal["pendiente", "aprobada", "rechazada"]
EstadoIncidencia = Literal["abierta", "resuelta"]


class PropuestaSalida(Salida):
    id: uuid.UUID
    episodio_id: uuid.UUID
    agente: NombreAgente
    motivo: str
    accion_propuesta: str
    accion_aprobada: str | None
    nota: str | None
    estado: EstadoPropuesta
    resolutor: str | None
    resuelta_en: datetime | None


class FuenteSalida(Salida):
    id: uuid.UUID
    nombre: str
    etiqueta: str
    detalle: str
    salud: Riesgo
    ultima_lectura: datetime | None
    registros_leidos: int


class IncidenciaSalida(Salida):
    id: uuid.UUID
    fuente_id: uuid.UUID
    episodio_id: uuid.UUID | None
    motivo: str
    estado: EstadoIncidencia
```

- [ ] **Step 5: Normalizar el RUT al persistir**

En la herramienta `registrar_paciente` de `app/agentes/recolector.py`, pasar el RUT por
`canonizar` antes de construir el `Paciente`, y dejar que el `ValueError` se traduzca
en el error de herramienta que ya levanta incidencia. La validación no puede quedar
solo en el borde HTTP: el Recolector escribe sin pasar por él.

- [ ] **Step 6: Ejecutar los tests**

Run: `uv run pytest && uv run ruff check .`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add app/ tests/
git commit -m "feat: canonizar el RUT y cerrar las formas de propuesta, fuente e incidencia"
```

---

### Task 9: Exportación del `openapi.json`

**Files:**
- Create: `scripts/exportar_openapi.py`
- Modify: `pyproject.toml`
- Create: `docs/openapi.json` (generado)

**Interfaces:**
- Produces: `docs/openapi.json`, versionado, que la Task 9 verifica.

- [ ] **Step 1: Escribir el script**

```python
"""Exporta el esquema OpenAPI a docs/openapi.json.

El archivo se versiona: es el contrato mecanico que la prueba de conformidad
verifica contra docs/contrato-web-api.md, y mas adelante la fuente de los tipos
de web/.
"""

import json
from pathlib import Path

from app.main import crear_app

DESTINO = Path(__file__).resolve().parent.parent / "docs" / "openapi.json"


def main() -> None:
    esquema = crear_app().openapi()
    # `sort_keys` y el salto final mantienen el diff estable entre corridas:
    # sin eso, cada exportacion reordena claves y el archivo parece cambiado.
    DESTINO.write_text(json.dumps(esquema, indent=2, ensure_ascii=False, sort_keys=True) + "\n")
    print(f"escrito: {DESTINO}")


if __name__ == "__main__":
    main()
```

- [ ] **Step 2: Registrar el comando en `pyproject.toml`**

```toml
[project.scripts]
exportar-openapi = "scripts.exportar_openapi:main"
```

Agregar también un `scripts/__init__.py` vacío para que el paquete sea importable.

- [ ] **Step 3: Generar el archivo**

Run: `uv run python -m scripts.exportar_openapi`
Expected: imprime la ruta y crea `docs/openapi.json`.

- [ ] **Step 4: Verificar que el archivo tiene las rutas vigentes**

Run: `uv run python -c "import json; d=json.load(open('docs/openapi.json')); print(sorted(d['paths']))"`
Expected: aparecen `/agentes/{agente}/corridas`, `/cola`, `/corridas`,
`/corridas/{corrida_id}`, `/corridas/{corrida_id}/eventos`, `/fuentes`,
`/incidencias`, `/incidencias/{incidencia_id}`, `/listas`, `/metricas`, `/pacientes`,
`/pacientes/{paciente_id}`, `/propuestas/{propuesta_id}`, `/salud`.

`GET /corridas/{id}/eventos` devuelve `EventSourceResponse` y no declara
`response_model`: en el `openapi.json` aparece sin schema de respuesta. La prueba de
conformidad verifica que la **ruta** exista, no su forma; el contrato de los eventos
SSE se verifica con las pruebas de `app/corridas/traduccion.py`, no con el esquema.

- [ ] **Step 5: Commit**

```bash
git add scripts/ docs/openapi.json pyproject.toml
git commit -m "chore: exportar y versionar el esquema OpenAPI"
```

---

### Task 10: Prueba de conformidad

**Files:**
- Modify: `tests/test_conformidad.py`

**Interfaces:**
- Consumes: `docs/openapi.json` (Task 9), `docs/contrato-web-api.md` (Task 1).

- [ ] **Step 1: Escribir los tests que fallan**

Agregar a `tests/test_conformidad.py`:

```python
import json
import re
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
CONTRATO = RAIZ / "docs" / "contrato-web-api.md"
ESQUEMA = RAIZ / "docs" / "openapi.json"

#: `GET /cola?riesgo=` en la primera celda, `vigente` en la ultima.
FILA = re.compile(r"^\|\s*`(GET|POST|PATCH) ([^`?]+)[^`]*`.*\|\s*(vigente|planificada)\s*\|")
#: Un campo con guion bajo interior: `fecha_ingreso` si, `_id` no.
SNAKE = re.compile(r"^[a-z]+(_[a-z]+)+$")


def rutas_vigentes() -> set[tuple[str, str]]:
    """Metodo y ruta de cada fila marcada `vigente` en el contrato."""
    encontradas = set()
    for linea in CONTRATO.read_text().splitlines():
        fila = FILA.match(linea.strip())
        if fila and fila.group(3) == "vigente":
            encontradas.add((fila.group(1).lower(), fila.group(2).strip()))
    return encontradas


def esquema() -> dict:
    return json.loads(ESQUEMA.read_text())


def test_el_contrato_declara_rutas_vigentes():
    """Red de seguridad: si el parseo se rompe, el resto pasaria en vacio."""
    assert len(rutas_vigentes()) >= 9


def test_toda_ruta_vigente_existe_en_el_esquema():
    paths = esquema()["paths"]
    # El contrato nombra `{id}`; FastAPI, `{paciente_id}`. Se compara el prefijo
    # estable, que es lo que identifica al recurso.
    reales = {
        (metodo, ruta.split("/{")[0])
        for ruta, operaciones in paths.items()
        for metodo in operaciones
    }

    faltantes = {
        (metodo, ruta.split("/{")[0])
        for metodo, ruta in rutas_vigentes()
    } - reales
    assert faltantes == set(), f"rutas del contrato ausentes en la API: {faltantes}"


def test_ningun_campo_publicado_esta_en_snake_case():
    """Un solo test que reporta todos los esquemas infractores a la vez.

    No se usa `parametrize` sobre los esquemas: obligaria a leer el JSON en
    tiempo de importacion, y la coleccion de pytest reventaria cuando el
    archivo todavia no existe.
    """
    infractores = {}
    for nombre, definicion in esquema()["components"]["schemas"].items():
        en_snake = [campo for campo in definicion.get("properties", {}) if SNAKE.match(campo)]
        if en_snake:
            infractores[nombre] = en_snake

    assert infractores == {}, f"esquemas con campos en snake_case: {infractores}"


def test_el_esquema_exportado_esta_al_dia():
    """El archivo versionado debe coincidir con lo que la app genera hoy."""
    from app.main import crear_app

    generado = json.loads(
        json.dumps(crear_app().openapi(), ensure_ascii=False, sort_keys=True)
    )
    assert generado == esquema(), "correr `uv run python -m scripts.exportar_openapi`"
```

- [ ] **Step 2: Ejecutar los tests para verificar que fallan**

Run: `uv run pytest tests/test_conformidad.py -v`
Expected: FAIL si alguna ruta vigente falta o si quedó algún campo snake_case.

- [ ] **Step 3: Corregir lo que la prueba encuentre**

Los fallos esperables y su arreglo:

- un campo snake_case: falta heredar de `Salida` en ese esquema;
- una ruta vigente ausente: la ruta no se implementó o el contrato la marcó mal;
- `test_el_esquema_exportado_esta_al_dia` en rojo: correr
  `uv run python -m scripts.exportar_openapi` y commitear el resultado.

- [ ] **Step 4: Ejecutar la suite completa**

Run: `uv run pytest && uv run ruff check .`
Expected: PASS.

- [ ] **Step 5: Actualizar el estado de cumplimiento del contrato**

En `docs/contrato-web-api.md`, sección 7, mover a «cumplido» todo lo que este plan
resolvió en `api/` y dejar declarado lo que sigue pendiente:

```markdown
Cumple `api/`: nomenclatura camelCase, formas de recurso, KPI, codigos de error,
esquema exportado y verificado.

Falta:

- **`api/`**: `POST /corridas/{id}/continuar`, marcada `planificada`.
- **`web/`**: todo. Sigue sirviendo su store en memoria con las formas anteriores.
  El corte es trabajo aparte.
```

- [ ] **Step 6: Commit**

```bash
git add tests/test_conformidad.py docs/
git commit -m "test: verificar la conformidad de la API con el contrato"
```

---

## Verificación final

- [ ] `uv run pytest` — toda la suite verde.
- [ ] `uv run ruff check .` — sin hallazgos.
- [ ] `uv run alembic upgrade head` sobre una base limpia.
- [ ] `uv run python -m scripts.exportar_openapi` no produce diff en git.
