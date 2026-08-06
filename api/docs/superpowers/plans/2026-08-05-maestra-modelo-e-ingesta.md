# Tabla maestra: modelo e ingesta — Plan de implementación

> **Estado: ejecutado por completo e integrado a `main`.** La tarea 3 ya venía
> implementada de la rama `tabla-maestra-staging` (`2b6cf67`); las demás están en
> el historial, de `dedd7f9` (campos clínicos y demográficos) a `ccd9998` (el
> comando de ingesta con las 500 filas verificadas), pasando por `416e791`,
> `bc62edd`, `1b8566d`, `92be1b4`, `bcee99c` y `6912bc9`.
>
> **Dos cosas salieron distintas de lo planificado**, ambas anotadas donde
> corresponde en las tareas:
>
> - El plan afirmaba que el `.sql` trae una sola sentencia INSERT. Trae tres.
> - El diseño del cargador era irrealizable tal como estaba escrito:
>   `clave_natural` es `NOT NULL` y las sentencias del archivo no la traen, así
>   que no se puede insertar directo y poblar después. Se resolvió con una tabla
>   temporal sin restricciones que recibe el archivo tal cual y pasa a staging
>   con la clave ya calculada. La alternativa —relajar la columna a nulable— se
>   descartó porque dejaría entrar filas de staging sin hilo al dato crudo.
>
> **Lo que este plan construyó se porta, no se descarta.** El diseño de la
> migración a Next
> (`web/docs/superpowers/specs/2026-08-05-migrar-api-a-nextjs-design.md`) reescribe
> la ingesta en TypeScript sobre Drizzle en su fase 2, y toma como criterio de
> verificación que las 500 filas y el resumen impreso coincidan con los de este
> comando.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que `api` cargue las 500 filas de `TABLA_MAESTRA_TIPO.sql` a una zona de staging, las normalice a `paciente`/`episodio`/`hito` con todos los campos nuevos, y clasifique el riesgo con la regla que incorpora `prioridad` y días de espera.

**Architecture:** Cuatro capas con límites claros: staging `tabla_maestra_tipo` que espeja el archivo sin corregir nada; `FuenteTablaMaestra`, adaptador del `Protocol` `Fuente` que ya usa `FuenteArchivos`; `app/ingesta/maestra.py`, normalizador puro que recibe una fila y devuelve entidades o una fila inválida, sin tocar la sesión; y un repositorio de upsert idempotente por clave natural. El enlace entre episodio y fila cruda es `clave_maestra`, referencia lógica indexada y no FK, porque staging se trunca y recarga en cada corrida.

**Tech Stack:** Python 3.11+, FastAPI, SQLAlchemy 2 async, asyncpg, Alembic, Pydantic 2, pytest + pytest-asyncio, Postgres 16 en Docker.

**Spec:** `web/docs/superpowers/specs/2026-08-05-modelos-tabla-maestra-design.md`, enmendado por `api/docs/superpowers/specs/2026-08-05-reconciliacion-contrato-maestra.md`.

**Alcance:** aquí van modelo, riesgo e ingesta. Los endpoints sobre datos reales y la migración de `web` van en planes aparte.

**Requisito previo:** el plan del contrato (`2026-08-05-contrato-web-api.md`) se ejecuta **antes** que este. Aporta `slug`, `etiqueta` y `detalle` en `Fuente`; `fuente_id`, `fecha` nulable y `observacion` en `Hito`; `fuente_id` en `Incidencia`; y el `alias_generator` que publica el payload en camelCase. La Tarea 1 verifica que estén antes de seguir.

## Global Constraints

- **Idioma:** código, comentarios, docstrings y mensajes de commit en español neutro, registro impersonal. El código de `api` no lleva tildes en identificadores ni en docstrings, siguiendo lo que el repo ya hace (`normalizacion`, `digito verificador`).
- **Directorio de trabajo:** `api/`. Los comandos se corren desde ahí.
- **Archivo fuente:** `../TABLA_MAESTRA_TIPO.sql`, relativo a `api/`. 500 filas, 25 columnas.
- **Del `.sql` se ejecutan solo las sentencias `INSERT`.** Su `DROP TABLE` y `CREATE TABLE` se ignoran: el esquema tiene un solo dueño, que es la migración Alembic.
- **Nada se corrige en staging.** Corregir ahí borra la evidencia de que el dato venía mal.
- **`dias_en_espera` y `alerta_vencimiento` no se persisten en el modelo.** Son derivados congelados y quedan solo en staging como constancia de lo que reportó el origen.
- **`alerta_vencimiento` no se usa como verdad:** viene en `'SI'` en 464 de 500 filas y su regla no está documentada.
- **Umbrales como constantes nombradas:** `DIAS_ALERTA_GES = 5`, `DIAS_SIN_MOVIMIENTO_ALERTA = 30`, `DIAS_ESPERA_ALERTA = 90`.
- **`sexo` y `prevision` se guardan como código, sin traducir.** El `.sql` no trae diccionario.
- **La ingesta no unifica especialidades.** Las 56 variantes ortográficas se guardan tal cual.
- **Ninguna función de dominio consulta el reloj:** `hoy` siempre entra como parámetro.
- **Una fila inválida no aborta la ingesta:** genera una `Incidencia` con `fuente = 'TABLA_MAESTRA'` y el proceso sigue.
- **Todos los identificadores de fuente son slugs en mayúsculas.**
- **Comandos:** `uv run pytest` (suite), `uv run pytest tests/test_x.py -v` (un archivo), `uv run ruff check .`, `docker compose up -d` (Postgres en el puerto 5433), `uv run alembic upgrade head`.
- **Commits:** uno por tarea, en español, con prefijo convencional.

## Cifras verificadas contra el dato real

Se comprobaron sobre las 500 filas antes de escribir este plan. Los tests las fijan:

| Dato | Valor |
|---|---|
| Filas | 500, de 25 columnas |
| `prioridad` | 475 `'Alta Prioridad Clínica'`, 24 `'Mediana Prioridad Clínica'`, 1 `'Baja Prioridad Clínica'` |
| `ges` | `'N'` en las 500 |
| `estado_revision` | 467 `'PENDIENTE'`; los otros 33 se reparten en cinco valores, incluido un `'revisado'` en minúscula |
| `origen_dato` | 135 `SIGTE`, 131 `AMBULATORIO`, 119 `EGRESO_HOSPITALARIO`, 115 `UEH` |
| `prevision` nula | 98 |
| Especialidad con el sufijo del establecimiento | 494 de 500 |
| Distribución de riesgo al 2026-08-05 | 376 rojo, 17 ámbar, 107 verde |
| Verdes con más de 180 días de espera | 0 |

---

### Task 1: Modelo de datos alineado a la maestra

**Files:**
- Modify: `app/db/modelos.py`
- Modify: `tests/fabricas.py`
- Create: `alembic/versions/<hash>_maestra_campos.py` (generada)
- Test: `tests/test_modelos.py`

**Interfaces:**
- Consumes: `Base` de `app/db/base.py`; de la ejecución previa del plan del contrato, `Fuente` con `slug`, `etiqueta` y `detalle`, y `Hito` con `fuente_id: uuid.UUID` (FK a `fuente.id`), `fecha` nulable, `observacion`, y la restricción única `(episodio_id, tipo, fuente_id)`.
- Produces: `Paciente` con `edad_rango: str`, `prevision: str | None`, `telefono`, `comuna`, `region`, `sexo`; `Episodio` con los diez campos clínicos y de auditoría más `clave_maestra`.

**Esta tarea no toca `Hito` ni `Fuente`.** Sus columnas nuevas las agrega el plan del contrato, que se ejecuta antes. Ver
`docs/superpowers/specs/2026-08-05-reconciliacion-contrato-maestra.md`, puntos 1, 2 y 4.

- [ ] **Step 1: Levantar la base**

Run: `docker compose up -d && uv run alembic upgrade head`
Expected: Postgres escuchando en 5433 y el esquema en `c8b0b3642e69`.

- [ ] **Step 2: Escribir los tests que fallan**

Añadir a `tests/test_modelos.py`:

```python
from datetime import date

import pytest
import sqlalchemy as sa

from app.db.modelos import Episodio, Paciente
from tests.fabricas import crear_episodio, crear_paciente


async def test_paciente_guarda_rango_etario_y_demograficos(sesion):
    paciente = await crear_paciente(
        sesion,
        rut="ANON-0000001",
        edad_rango="70-79",
        prevision=None,
        telefono="+56 9 00000001",
        comuna="COMUNA_PACIENTE_05",
        region="REGION_SINTETICA_1",
        sexo="2",
    )
    assert paciente.edad_rango == "70-79"
    assert paciente.prevision is None
    assert paciente.sexo == "2"


async def test_episodio_guarda_los_campos_clinicos_y_de_auditoria(sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(
        sesion,
        paciente,
        codigo_diagnostico="C54.1",
        diagnostico="Tumor maligno del endometrio",
        sospecha_diag="C54.1 - TUMOR MALIGNO DEL ENDOMETRIO",
        motivo_resumen="Derivacion por sospecha.",
        prioridad="Alta Prioridad Clínica",
        estado_revision="PENDIENTE",
        origen_dato="EGRESO_HOSPITALARIO",
        usuario_creacion="AGENTE_INGESTA_02",
        fecha_creacion_registro=date(2026, 1, 26),
        usuario_ultima_modificacion="AGENTE_INGESTA_01",
        clave_maestra="ANON-0000001|2026-01-26|Ginecologia ONCOLOGICA",
    )
    assert episodio.prioridad == "Alta Prioridad Clínica"
    assert episodio.clave_maestra.startswith("ANON-0000001|")


async def test_dos_episodios_no_comparten_clave_maestra(sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente, clave_maestra="K|2026-01-26|X")

    with pytest.raises(sa.exc.IntegrityError):
        await crear_episodio(sesion, paciente, clave_maestra="K|2026-01-26|X")


async def test_el_episodio_conserva_su_hilo_al_dato_crudo(sesion):
    """`clave_maestra` es lo que sobrevive a la recarga de staging."""
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(
        sesion, paciente, clave_maestra="ANON-0000001|2026-01-26|Ginecologia"
    )
    assert episodio.clave_maestra == "ANON-0000001|2026-01-26|Ginecologia"

    # Sin clave —un episodio que no vino de la maestra— sigue siendo valido, y
    # varios NULL no colisionan contra el indice unico.
    sin_clave = await crear_episodio(sesion, paciente)
    otro_sin_clave = await crear_episodio(sesion, paciente)
    assert sin_clave.clave_maestra is None
    assert otro_sin_clave.clave_maestra is None
```

Verificar que `tests/test_modelos.py` importe `pytest` y `sqlalchemy as sa`; agregarlos si faltan. `Fuente` y `Hito` no se importan aquí: sus columnas ya vienen del plan del contrato y sus tests viven allá.

- [ ] **Step 3: Correr los tests y verificar que fallan**

Run: `uv run pytest tests/test_modelos.py -v`
Expected: FAIL — `Paciente` no acepta `edad_rango`, `Episodio` no acepta `prioridad`.

- [ ] **Step 4: Cambiar los modelos**

En `app/db/modelos.py`, reemplazar la clase `Paciente`:

```python
class Paciente(Base):
    __tablename__ = "paciente"

    id: Mapped[uuid.UUID] = _pk()
    nombre: Mapped[str] = mapped_column(String(200))
    # La maestra entrega un token anonimizado ('ANON-0000001'), no un numero.
    rut: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    # Tramo etario ('70-79'), que es lo que la fuente reporta. No admite
    # aritmetica: es texto, no una edad.
    edad_rango: Mapped[str] = mapped_column(String(20))
    # 98 de las 500 filas vienen sin prevision.
    prevision: Mapped[str | None] = mapped_column(String(50), nullable=True)
    telefono: Mapped[str | None] = mapped_column(String(30), nullable=True)
    comuna: Mapped[str | None] = mapped_column(String(100), nullable=True)
    region: Mapped[str | None] = mapped_column(String(100), nullable=True)
    # Codigo sin traducir: el archivo no trae diccionario y una etiqueta
    # inventada en una ficha clinica es peor que un numero.
    sexo: Mapped[str | None] = mapped_column(String(10), nullable=True)

    episodios: Mapped[list["Episodio"]] = relationship(back_populates="paciente")
```

Reemplazar la clase `Episodio`:

```python
class Episodio(Base):
    __tablename__ = "episodio"

    id: Mapped[uuid.UUID] = _pk()
    paciente_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("paciente.id"), index=True)
    especialidad: Mapped[str] = mapped_column(String(200), index=True)
    establecimiento: Mapped[str] = mapped_column(String(150))
    fecha_ingreso: Mapped[date] = mapped_column(Date)
    es_ges: Mapped[bool] = mapped_column(Boolean, default=False)
    plazo_ges_dias: Mapped[int | None] = mapped_column(Integer, nullable=True)
    fecha_ultimo_movimiento: Mapped[date] = mapped_column(Date)
    estado_ruta: Mapped[str] = mapped_column(String(50))

    codigo_diagnostico: Mapped[str | None] = mapped_column(String(20), nullable=True)
    diagnostico: Mapped[str | None] = mapped_column(Text, nullable=True)
    sospecha_diag: Mapped[str | None] = mapped_column(Text, nullable=True)
    motivo_resumen: Mapped[str | None] = mapped_column(Text, nullable=True)
    prioridad: Mapped[str | None] = mapped_column(String(50), nullable=True, index=True)
    estado_revision: Mapped[str | None] = mapped_column(String(60), nullable=True)
    origen_dato: Mapped[str | None] = mapped_column(String(50), nullable=True)
    usuario_creacion: Mapped[str | None] = mapped_column(String(60), nullable=True)
    fecha_creacion_registro: Mapped[date | None] = mapped_column(Date, nullable=True)
    usuario_ultima_modificacion: Mapped[str | None] = mapped_column(String(60), nullable=True)

    # Hilo hacia la fila cruda de staging. Es una referencia logica indexada y
    # NO una FK: staging se trunca y recarga en cada corrida, y una FK real
    # haria fallar ese TRUNCATE, acoplando el ciclo de vida de la zona de
    # aterrizaje al de los datos ya normalizados.
    clave_maestra: Mapped[str | None] = mapped_column(
        String(400), nullable=True, unique=True, index=True
    )

    paciente: Mapped[Paciente] = relationship(back_populates="episodios")
    hitos: Mapped[list["Hito"]] = relationship(back_populates="episodio")
```

**`Hito` y `Fuente` no se tocan.** Al llegar aquí ya vienen del plan del contrato con `fuente_id` como FK a `fuente.id`, `fecha` nulable, `observacion`, la restricción única `(episodio_id, tipo, fuente_id)`, y `slug`, `etiqueta` y `detalle` en `Fuente`. Verificarlo antes de seguir:

Run: `uv run python -c "from app.db.modelos import Fuente, Hito; print(sorted(c.name for c in Fuente.__table__.columns)); print(sorted(c.name for c in Hito.__table__.columns))"`
Expected: `Fuente` incluye `slug`, `etiqueta`, `detalle`; `Hito` incluye `fuente_id` y `observacion`.

Si falta alguna, el plan del contrato no se ejecutó o quedó incompleto: no seguir e informarlo, porque las tareas 6 a 9 dependen de esas columnas.

- [ ] **Step 5: Actualizar las fábricas de prueba**

En `tests/fabricas.py`, reemplazar los diccionarios por defecto de `crear_paciente` y `crear_episodio`:

```python
async def crear_paciente(sesion, **kwargs) -> Paciente:
    datos = {
        "nombre": "Rosa Millaray Coñuepan",
        "rut": "12.345.678-5",
        "edad_rango": "60-69",
        "prevision": "FONASA B",
        "telefono": None,
        "comuna": None,
        "region": None,
        "sexo": None,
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
        "prioridad": None,
        "clave_maestra": None,
    } | kwargs
    episodio = Episodio(**datos)
    sesion.add(episodio)
    await sesion.flush()
    return episodio
```

`clave_maestra` por defecto es `None` y la columna es única: en Postgres varios `NULL` no colisionan, así que dos episodios de fábrica conviven sin chocar.

- [ ] **Step 6: Generar y revisar la migración**

Run: `uv run alembic revision --autogenerate -m "campos de la tabla maestra"`
Expected: un archivo nuevo en `alembic/versions/`.

Abrirlo y verificar que contenga: `drop_column('paciente', 'edad')` y `add_column('paciente', 'edad_rango')` —es un cambio de tipo, no un rename, y la base es de prototipo—, `alter_column('paciente', 'prevision', nullable=True)`, los cuatro demográficos nuevos de `paciente`, y las diez columnas nuevas de `episodio` más `clave_maestra` con su índice único.

**No debe contener nada de `hito` ni de `fuente`.** Si aparece, es que el plan del contrato no se ejecutó antes: detenerse y revisar el orden.

Si `edad_rango` se genera como `nullable=False` sin `server_default`, la migración falla con filas existentes. Agregarle `server_default=""` y una línea que lo quite después:

```python
    op.add_column("paciente", sa.Column("edad_rango", sa.String(length=20), nullable=False, server_default=""))
    op.alter_column("paciente", "edad_rango", server_default=None)
```

- [ ] **Step 7: Aplicar la migración y correr los tests**

Run: `uv run alembic upgrade head && uv run pytest tests/test_modelos.py -v`
Expected: PASS. Los tres tests nuevos de esta tarea pasan, y los que el plan del contrato dejó en ese archivo siguen pasando.

- [ ] **Step 8: Correr la suite y arreglar lo que rompa**

Run: `uv run pytest`
Expected: fallan los que usan `paciente.edad` o construyen `PacienteSalida`. Arreglarlos ahora:

- `app/api/esquemas.py`: en `PacienteSalida`, cambiar `edad: int` por `edad_rango: str` y `prevision: str` por `prevision: str | None`. Los nombres Python siguen en snake_case; el `alias_generator` que instaló el plan del contrato los publica como `edadRango` y `prevision`.
- `app/agentes/recolector.py`: la herramienta `registrar_paciente` declara `{"nombre": str, "rut": str, "edad": int, "prevision": str}` y construye `Paciente(edad=...)`. Cambiar el parámetro a `"edad_rango": str` y el constructor a `edad_rango=args["edad_rango"]`, y actualizar el texto de la herramienta a «Registra un paciente normalizado. El rango etario es texto, como '60-69'.»
- Cualquier test que afirme `edad` pasa a afirmar `edad_rango`.

Run: `uv run pytest && uv run ruff check .`
Expected: PASS ambos.

- [ ] **Step 9: Commit**

```bash
git add app/db/modelos.py app/api/esquemas.py app/agentes/recolector.py tests/ alembic/versions/
git commit -m "feat: alinear el modelo a los campos de la tabla maestra"
```

---

### Task 2: Regla de riesgo con prioridad y días de espera

**Files:**
- Modify: `app/dominio/riesgo.py`
- Test: `tests/test_dominio.py`

**Interfaces:**
- Consumes: `Episodio.prioridad` (Tarea 1).
- Produces: `DIAS_ESPERA_ALERTA = 90`, `PRIORIDAD_ALTA = "Alta Prioridad Clínica"`, `EpisodioLike` con `prioridad: str | None`, y `clasificar_riesgo(episodio, hoy) -> Riesgo` con la regla nueva.

- [ ] **Step 1: Escribir los tests que fallan**

En `tests/test_dominio.py`, reemplazar la dataclass `EpisodioFalso` y el ayudante `episodio` por:

```python
@dataclass
class EpisodioFalso:
    fecha_ingreso: date
    es_ges: bool
    plazo_ges_dias: int | None
    fecha_ultimo_movimiento: date
    prioridad: str | None = None


def episodio(*, dias_en_lista: int, ges: bool = False, plazo: int | None = None,
             dias_sin_movimiento: int = 0, prioridad: str | None = None) -> EpisodioFalso:
    return EpisodioFalso(
        fecha_ingreso=date.fromordinal(HOY.toordinal() - dias_en_lista),
        es_ges=ges,
        plazo_ges_dias=plazo,
        fecha_ultimo_movimiento=date.fromordinal(HOY.toordinal() - dias_sin_movimiento),
        prioridad=prioridad,
    )
```

Y añadir al final del archivo:

```python
ALTA = "Alta Prioridad Clínica"
MEDIANA = "Mediana Prioridad Clínica"
BAJA = "Baja Prioridad Clínica"


def test_prioridad_alta_con_espera_larga_es_rojo():
    assert clasificar_riesgo(episodio(dias_en_lista=191, prioridad=ALTA), HOY) == "rojo"


def test_prioridad_alta_dentro_del_umbral_de_espera_no_es_rojo_por_prioridad():
    # 90 dias exactos todavia no cruzan el umbral: la comparacion es estricta.
    assert clasificar_riesgo(episodio(dias_en_lista=90, prioridad=ALTA), HOY) == "verde"


def test_prioridad_mediana_con_espera_larga_es_ambar_aunque_la_hayan_tocado_ayer():
    # El caso que motivo el umbral por espera: sin el, un cronico con actividad
    # cosmetica salia verde. Se verifico contra las 500 filas — 16 episodios de
    # mas de 180 dias se escapaban asi, el peor esperando hace 397.
    caso = episodio(dias_en_lista=397, dias_sin_movimiento=21, prioridad=MEDIANA)
    assert clasificar_riesgo(caso, HOY) == "ambar"


def test_prioridad_baja_con_espera_larga_tambien_es_ambar():
    assert clasificar_riesgo(episodio(dias_en_lista=200, prioridad=BAJA), HOY) == "ambar"


def test_sin_prioridad_la_espera_larga_sigue_dando_ambar():
    assert clasificar_riesgo(episodio(dias_en_lista=200), HOY) == "ambar"


def test_sin_movimiento_prolongado_es_ambar():
    assert clasificar_riesgo(episodio(dias_en_lista=10, dias_sin_movimiento=31), HOY) == "ambar"


def test_ges_por_vencer_es_rojo_y_le_gana_al_ambar():
    caso = episodio(dias_en_lista=200, ges=True, plazo=202, prioridad=MEDIANA)
    assert clasificar_riesgo(caso, HOY) == "rojo"


def test_caso_reciente_y_con_movimiento_es_verde():
    assert clasificar_riesgo(episodio(dias_en_lista=30, dias_sin_movimiento=5), HOY) == "verde"
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `uv run pytest tests/test_dominio.py -v`
Expected: FAIL — `test_prioridad_alta_con_espera_larga_es_rojo` da `"ambar"`, porque hoy la prioridad no participa.

- [ ] **Step 3: Implementar**

En `app/dominio/riesgo.py`, agregar la constante y el valor junto a las que ya existen:

```python
#: Dias de espera a partir de los cuales el caso se marca, con o sin GES.
DIAS_ESPERA_ALERTA = 90
#: Valor de `prioridad` que la maestra usa para el caso clinicamente urgente.
PRIORIDAD_ALTA = "Alta Prioridad Clínica"
```

Agregar el campo al protocolo:

```python
class EpisodioLike(Protocol):
    fecha_ingreso: date
    es_ges: bool
    plazo_ges_dias: int | None
    fecha_ultimo_movimiento: date
    prioridad: str | None
```

Y reemplazar `clasificar_riesgo`:

```python
def clasificar_riesgo(episodio: EpisodioLike, hoy: date) -> Riesgo:
    """Semaforo del episodio.

    Rojo si el plazo GES esta vencido o por vencer, o si el caso es de alta
    prioridad clinica y lleva mas de `DIAS_ESPERA_ALERTA` esperando. Ambar si
    espero mas que ese umbral sin ser de alta prioridad, o si lleva mas de
    `DIAS_SIN_MOVIMIENTO_ALERTA` sin movimiento. Verde en el resto.

    El ambar mira dias de espera y no solo movimiento: mirando solo movimiento,
    un caso cronico con actividad cosmetica se escapa por el hueco entre ambos
    colores. Sobre las 500 filas de la maestra, 16 episodios de mas de 180 dias
    de espera salian verdes — el peor esperaba hace 397 dias y se veia verde
    porque lo habian tocado hacia 21.

    El rojo tiene prioridad sobre el ambar.
    """
    ges = estado_ges(episodio, hoy)
    if ges.aplica:
        assert ges.dia_actual is not None and ges.plazo is not None
        if ges.vencido or (ges.plazo - ges.dia_actual) <= DIAS_ALERTA_GES:
            return "rojo"

    espera = dias_espera(episodio, hoy)
    if espera > DIAS_ESPERA_ALERTA:
        if episodio.prioridad == PRIORIDAD_ALTA:
            return "rojo"
        return "ambar"

    if (hoy - episodio.fecha_ultimo_movimiento).days > DIAS_SIN_MOVIMIENTO_ALERTA:
        return "ambar"

    return "verde"
```

- [ ] **Step 4: Correr los tests**

Run: `uv run pytest tests/test_dominio.py -v`
Expected: PASS.

- [ ] **Step 5: Correr la suite**

Run: `uv run pytest`
Expected: PASS. Si algún test de `test_lectura.py` afirmaba un riesgo que la regla nueva cambia, ajustar la afirmación al resultado correcto según la regla, no la regla al test.

- [ ] **Step 6: Commit**

```bash
git add app/dominio/riesgo.py tests/test_dominio.py
git commit -m "feat: incorporar prioridad y dias de espera a la regla de riesgo"
```

---

### Task 3: Staging de la tabla maestra — YA IMPLEMENTADA

> **No ejecutar.** Esta tarea ya está en `main`: el modelo `TablaMaestraTipo`, la
> migración `6d9a3613ccd4_staging_de_la_tabla_maestra.py` y `tests/test_staging.py`
> entraron en el commit `2b6cf67`. Se conserva el texto como referencia de lo que se
> construyó y del porqué de cada decisión.
>
> Dos diferencias respecto de lo que este plan proponía, ambas a favor de lo
> implementado:
>
> 1. **`clave_natural` es `NOT NULL`**, no nulable. El cargador es el único escritor
>    de staging y siempre la puebla, así que permitir el nulo solo habría dejado
>    entrar filas sin hilo al dato crudo. La Tarea 5 se ajustó a esto.
> 2. Los tests quedaron en dos casos —fila laxa y unicidad de la clave— en vez de los
>    tres que el plan pedía. El tercero afirmaba el conteo de columnas, que se rompe
>    con cada columna nueva sin señalar nada útil.

**Files:**
- Modify: `app/db/modelos.py`
- Create: `alembic/versions/<hash>_staging_maestra.py` (generada)
- Test: `tests/test_staging.py`

**Interfaces:**
- Consumes: `Base`.
- Produces: el modelo `TablaMaestraTipo` con `row_id` autoincremental, las 25 columnas del `.sql` con sus tipos laxos, y `clave_natural` con índice único.

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/test_staging.py`:

```python
from datetime import date

import pytest
import sqlalchemy as sa

from app.db.modelos import TablaMaestraTipo


async def test_staging_acepta_una_fila_con_nulos(sesion):
    """Staging no corrige nada: una fila con huecos entra tal cual."""
    fila = TablaMaestraTipo(
        rut_paciente="ANON-0000001",
        nombre_paciente="PACIENTE PRUEBA 0001",
        prioridad="Alta Prioridad Clínica",
        ges="N",
        especialidad_destino="Ginecología ONCOLÓGICA ESTABLECIMIENTO_SINTETICO_1",
        estado_revision="PENDIENTE",
        fecha_ingreso_lista=date(2026, 1, 26),
        fecha_ultima_actualizacion=date(2026, 7, 21),
        dias_en_espera=191,
        alerta_vencimiento="SI",
        establecimiento_origen="ESTABLECIMIENTO_SINTETICO_1",
        sexo=2,
        edad_rango="0-9",
        prevision=None,
        origen_dato="EGRESO_HOSPITALARIO",
        clave_natural="ANON-0000001|2026-01-26|Ginecología ONCOLÓGICA ESTABLECIMIENTO_SINTETICO_1",
    )
    sesion.add(fila)
    await sesion.flush()

    assert fila.row_id is not None
    assert fila.prevision is None
    assert fila.codigo_diagnostico is None


async def test_la_clave_natural_no_se_repite(sesion):
    for _ in range(2):
        sesion.add(TablaMaestraTipo(rut_paciente="ANON-1", clave_natural="K"))
    with pytest.raises(sa.exc.IntegrityError):
        await sesion.flush()


async def test_las_columnas_derivadas_quedan_en_staging(sesion):
    """`dias_en_espera` y `alerta_vencimiento` viven aqui y solo aqui: son
    constancia de lo que reporto el origen, no verdad del dominio."""
    columnas = {c.name for c in TablaMaestraTipo.__table__.columns}
    assert {"dias_en_espera", "alerta_vencimiento"} <= columnas
    assert len(columnas) == 27  # 25 del archivo + row_id + clave_natural
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_staging.py -v`
Expected: FAIL — `TablaMaestraTipo` no existe.

- [ ] **Step 3: Implementar el modelo**

Añadir al final de `app/db/modelos.py`:

```python
class TablaMaestraTipo(Base):
    """Zona de aterrizaje de `TABLA_MAESTRA_TIPO.sql`.

    Espeja el archivo con tipos laxos y sin corregir nada: corregir aqui borra
    la evidencia de que el dato venia mal. Existe para dos cosas — reproducir
    la normalizacion sin volver al archivo, y responder "de donde salio este
    dato". Ninguna pantalla la consulta.
    """

    __tablename__ = "tabla_maestra_tipo"

    row_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)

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
    # Derivadas del origen: se guardan como constancia y no se propagan al
    # modelo. `dias_en_espera` es la resta contra la fecha de generacion del
    # archivo; guardarla congelada garantiza que manana diga 191 y la pantalla
    # diga 192.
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

    # La que referencia `episodio.clave_maestra`, y NO el `row_id`: la carga
    # trunca y recarga, el SERIAL se reasigna en cada corrida, y una referencia
    # contra el dejaria a cada episodio apuntando a la fila equivocada desde la
    # segunda carga. Usa `especialidad_destino` cruda porque la clave no puede
    # depender de un recorte que este mismo diseno anticipa que va a cambiar.
    clave_natural: Mapped[str] = mapped_column(Text, unique=True, index=True)
```

- [ ] **Step 4: Migrar y correr los tests**

Run: `uv run alembic revision --autogenerate -m "staging de la tabla maestra" && uv run alembic upgrade head && uv run pytest tests/test_staging.py -v`
Expected: PASS, 3 tests.

- [ ] **Step 5: Commit**

```bash
git add app/db/modelos.py alembic/versions/ tests/test_staging.py
git commit -m "feat: agregar la zona de staging de la tabla maestra"
```

---

### Task 4: Cargador del archivo a staging

**Files:**
- Create: `app/ingesta/__init__.py`
- Create: `app/ingesta/cargar.py`
- Test: `tests/test_cargar_maestra.py`

**Interfaces:**
- Consumes: `TablaMaestraTipo` (Tarea 3).
- Produces: `sentencias_insert(sql: str) -> list[str]` y `async def cargar_maestra(sesion, ruta: Path) -> int`, que devuelve la cantidad de filas cargadas.

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/test_cargar_maestra.py`:

```python
from pathlib import Path

import sqlalchemy as sa

from app.db.modelos import TablaMaestraTipo
from app.ingesta.cargar import cargar_maestra, sentencias_insert

ARCHIVO = Path(__file__).resolve().parents[2] / "TABLA_MAESTRA_TIPO.sql"

SQL_MINIMO = """\
DROP TABLE IF EXISTS tabla_maestra_tipo;

CREATE TABLE tabla_maestra_tipo (
    row_id SERIAL PRIMARY KEY,
    rut_paciente TEXT
);

INSERT INTO tabla_maestra_tipo (rut_paciente, fecha_ingreso_lista, especialidad_destino) VALUES
('ANON-0000001', '2026-01-26', 'Ginecologia X'),
('ANON-0000002', '2025-09-04', 'Neurologia Y');
"""


def test_se_ignoran_drop_y_create():
    """El esquema tiene un solo dueno, que es la migracion Alembic."""
    sentencias = sentencias_insert(SQL_MINIMO)
    assert len(sentencias) == 1
    assert sentencias[0].startswith("INSERT INTO")
    assert "CREATE TABLE" not in sentencias[0]
    assert "DROP TABLE" not in sentencias[0]


def test_el_archivo_real_trae_sus_tres_bloques_de_insert():
    """El `.sql` reparte las 500 filas en tres sentencias, no en una."""
    assert len(sentencias_insert(ARCHIVO.read_text(encoding="utf-8"))) == 3


async def test_cargar_puebla_las_filas_y_la_clave_natural(sesion, tmp_path):
    archivo = tmp_path / "mini.sql"
    archivo.write_text(SQL_MINIMO, encoding="utf-8")

    assert await cargar_maestra(sesion, archivo) == 2

    filas = list(await sesion.scalars(sa.select(TablaMaestraTipo).order_by(TablaMaestraTipo.row_id)))
    assert [f.rut_paciente for f in filas] == ["ANON-0000001", "ANON-0000002"]
    assert filas[0].clave_natural == "ANON-0000001|2026-01-26|Ginecologia X"


async def test_cargar_dos_veces_no_acumula(sesion, tmp_path):
    """Staging es un espejo del archivo, no un acumulado."""
    archivo = tmp_path / "mini.sql"
    archivo.write_text(SQL_MINIMO, encoding="utf-8")

    await cargar_maestra(sesion, archivo)
    await cargar_maestra(sesion, archivo)

    total = await sesion.scalar(sa.select(sa.func.count()).select_from(TablaMaestraTipo))
    assert total == 2
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_cargar_maestra.py -v`
Expected: FAIL — no existe `app.ingesta.cargar`.

- [ ] **Step 3: Implementar**

Crear `app/ingesta/__init__.py` vacío y `app/ingesta/cargar.py`:

```python
"""Carga del archivo de la tabla maestra a la zona de staging.

Del `.sql` se ejecutan solo las sentencias INSERT: su DROP y su CREATE se
ignoran, para que el esquema tenga un solo dueno, que es la migracion Alembic.
"""

from pathlib import Path

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.modelos import TablaMaestraTipo

# La clave natural se arma aqui, en el cargador, y no como columna generada:
# convertir una fecha a texto depende de `DateStyle` y Postgres rechaza
# expresiones no inmutables en columnas generadas. `to_char` explicito hace el
# resultado independiente de la configuracion de la sesion.
_SQL_CLAVE_NATURAL = sa.text(
    """
    UPDATE tabla_maestra_tipo
       SET clave_natural = rut_paciente
                        || '|' || to_char(fecha_ingreso_lista, 'YYYY-MM-DD')
                        || '|' || especialidad_destino
    """
)


def sentencias_insert(sql: str) -> list[str]:
    """Sentencias INSERT del archivo, sin su DROP ni su CREATE."""
    sentencias = []
    for bruta in sql.split(";"):
        limpia = bruta.strip()
        if limpia.upper().startswith("INSERT INTO"):
            sentencias.append(limpia)
    return sentencias


async def cargar_maestra(sesion: AsyncSession, ruta: Path) -> int:
    """Trunca staging y recarga el archivo. Devuelve las filas cargadas.

    Trunca y recarga en la misma transaccion: staging es un espejo del archivo,
    no un acumulado.
    """
    sql = Path(ruta).read_text(encoding="utf-8")

    await sesion.execute(sa.delete(TablaMaestraTipo))

    conexion = await sesion.connection()
    for sentencia in sentencias_insert(sql):
        # `exec_driver_sql` y no `text()`: el contenido del archivo trae dos
        # puntos dentro de los valores, que `text()` interpretaria como
        # parametros de enlace.
        await conexion.exec_driver_sql(sentencia)

    await sesion.execute(_SQL_CLAVE_NATURAL)

    total = await sesion.scalar(sa.select(sa.func.count()).select_from(TablaMaestraTipo))
    return int(total or 0)
```

- [ ] **Step 4: Correr los tests**

Run: `uv run pytest tests/test_cargar_maestra.py -v`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add app/ingesta/ tests/test_cargar_maestra.py
git commit -m "feat: cargar el archivo de la maestra a staging"
```

---

### Task 5: Normalizador puro

**Files:**
- Create: `app/ingesta/maestra.py`
- Test: `tests/test_normalizador_maestra.py`

**Interfaces:**
- Consumes: nada de la base; opera sobre dataclasses.
- Produces: `FilaMaestra` (dataclass de entrada), `PacienteNormalizado`, `EpisodioNormalizado`, `HitoNormalizado`, `Normalizado`, `FilaInvalida`, `recortar_especialidad(destino, establecimiento) -> str` y `normalizar(fila) -> Normalizado | FilaInvalida`.

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/test_normalizador_maestra.py`:

```python
from datetime import date

from app.ingesta.maestra import (
    FilaInvalida,
    FilaMaestra,
    Normalizado,
    normalizar,
    recortar_especialidad,
)


def fila(**kwargs) -> FilaMaestra:
    datos = {
        "clave_natural": "ANON-0000001|2026-01-26|Ginecología ONCOLÓGICA ESTABLECIMIENTO_SINTETICO_1",
        "rut_paciente": "ANON-0000001",
        "nombre_paciente": "PACIENTE PRUEBA 0001",
        "telefono_contacto": "+56 9 00000001",
        "codigo_diagnostico": "C54.1",
        "diagnostico": "Tumor maligno del endometrio",
        "sospecha_diag": "C54.1 - TUMOR MALIGNO DEL ENDOMETRIO",
        "motivo_resumen": "Derivacion por sospecha de Tumor maligno del endometrio (C54.1).",
        "prioridad": "Alta Prioridad Clínica",
        "ges": "N",
        "especialidad_destino": "Ginecología ONCOLÓGICA ESTABLECIMIENTO_SINTETICO_1",
        "estado_revision": "PENDIENTE",
        "fecha_ingreso_lista": date(2026, 1, 26),
        "fecha_ultima_actualizacion": date(2026, 7, 21),
        "establecimiento_origen": "ESTABLECIMIENTO_SINTETICO_1",
        "comuna_paciente": "COMUNA_PACIENTE_05",
        "region": "REGION_SINTETICA_1",
        "sexo": 2,
        "edad_rango": "0-9",
        "prevision": None,
        "origen_dato": "EGRESO_HOSPITALARIO",
        "usuario_creacion": "AGENTE_INGESTA_02",
        "fecha_creacion_registro": date(2026, 1, 26),
        "usuario_ultima_modificacion": "AGENTE_INGESTA_01",
    } | kwargs
    return FilaMaestra(**datos)


def test_fila_completa_produce_paciente_episodio_e_hito_de_derivacion():
    resultado = normalizar(fila())
    assert isinstance(resultado, Normalizado)

    assert resultado.paciente.rut == "ANON-0000001"
    assert resultado.paciente.edad_rango == "0-9"
    assert resultado.paciente.sexo == "2"

    assert resultado.episodio.especialidad == "Ginecología ONCOLÓGICA"
    assert resultado.episodio.establecimiento == "ESTABLECIMIENTO_SINTETICO_1"
    assert resultado.episodio.es_ges is False
    assert resultado.episodio.plazo_ges_dias is None
    assert resultado.episodio.estado_ruta == "derivacion"
    assert resultado.episodio.clave_maestra == fila().clave_natural

    assert [h.tipo for h in resultado.hitos] == ["derivacion"]
    assert resultado.hitos[0].fecha == date(2026, 1, 26)
    assert resultado.hitos[0].fuente == "EGRESO_HOSPITALARIO"


def test_prevision_nula_no_invalida_la_fila():
    resultado = normalizar(fila(prevision=None))
    assert isinstance(resultado, Normalizado)
    assert resultado.paciente.prevision is None


def test_prevision_presente_se_guarda_como_codigo_sin_traducir():
    resultado = normalizar(fila(prevision=1))
    assert resultado.paciente.prevision == "1"


def test_estado_revision_pendiente_no_produce_hito_de_priorizacion():
    resultado = normalizar(fila(estado_revision="PENDIENTE"))
    assert [h.tipo for h in resultado.hitos] == ["derivacion"]


def test_estado_revision_distinto_de_pendiente_produce_priorizacion():
    resultado = normalizar(fila(estado_revision="REVISADO SECUNDARIA - PERTINENTE"))
    assert [h.tipo for h in resultado.hitos] == ["derivacion", "priorizacion"]
    assert resultado.hitos[1].fecha == date(2026, 7, 21)
    assert resultado.episodio.estado_ruta == "priorizacion"


def test_el_estado_revision_en_minuscula_tambien_cuenta_como_revisado():
    # El archivo real trae un 'revisado' suelto entre 467 'PENDIENTE'.
    resultado = normalizar(fila(estado_revision="revisado"))
    assert [h.tipo for h in resultado.hitos] == ["derivacion", "priorizacion"]


def test_no_se_inventan_agendamiento_atencion_ni_egreso():
    """Lo que no tiene respaldo queda ausente: el vacio es el hallazgo."""
    tipos = {h.tipo for h in normalizar(fila(estado_revision="revisado")).hitos}
    assert tipos & {"agendamiento", "atencion", "egreso"} == set()


def test_ges_con_s_marca_el_episodio():
    assert normalizar(fila(ges="S")).episodio.es_ges is True


def test_rut_vacio_produce_fila_invalida():
    resultado = normalizar(fila(rut_paciente=""))
    assert isinstance(resultado, FilaInvalida)
    assert "rut" in resultado.motivo.lower()


def test_fecha_de_ingreso_nula_produce_fila_invalida():
    resultado = normalizar(fila(fecha_ingreso_lista=None))
    assert isinstance(resultado, FilaInvalida)
    assert "ingreso" in resultado.motivo.lower()


def test_actualizacion_anterior_al_ingreso_produce_fila_invalida():
    resultado = normalizar(
        fila(fecha_ingreso_lista=date(2026, 7, 1), fecha_ultima_actualizacion=date(2026, 6, 1))
    )
    assert isinstance(resultado, FilaInvalida)
    assert resultado.clave_natural == fila().clave_natural


def test_actualizacion_nula_toma_la_fecha_de_ingreso():
    resultado = normalizar(fila(fecha_ultima_actualizacion=None))
    assert isinstance(resultado, Normalizado)
    assert resultado.episodio.fecha_ultimo_movimiento == date(2026, 1, 26)


class TestRecortarEspecialidad:
    def test_recorta_el_sufijo_cuando_coincide(self):
        recortada = recortar_especialidad(
            "Ginecología ONCOLÓGICA ESTABLECIMIENTO_SINTETICO_1",
            "ESTABLECIMIENTO_SINTETICO_1",
        )
        assert recortada == "Ginecología ONCOLÓGICA"

    def test_deja_la_especialidad_intacta_cuando_no_coincide(self):
        # 6 de las 500 filas caen aqui.
        recortada = recortar_especialidad("Medicina Interna", "ESTABLECIMIENTO_SINTETICO_2")
        assert recortada == "Medicina Interna"

    def test_no_unifica_variantes_ortograficas(self):
        """Desde el dato no se puede saber si son la misma prestacion."""
        a = recortar_especialidad("Traumatología General EST_1", "EST_1")
        b = recortar_especialidad("Traumatologia general Minsal EST_1", "EST_1")
        assert a == "Traumatología General"
        assert b == "Traumatologia general Minsal"
        assert a != b

    def test_recorta_espacios_dobles_del_archivo(self):
        # El archivo trae 'Cirugía General  ESTABLECIMIENTO_SINTETICO_1'.
        recortada = recortar_especialidad(
            "Cirugía General  ESTABLECIMIENTO_SINTETICO_1", "ESTABLECIMIENTO_SINTETICO_1"
        )
        assert recortada == "Cirugía General"
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `uv run pytest tests/test_normalizador_maestra.py -v`
Expected: FAIL — no existe `app.ingesta.maestra`.

- [ ] **Step 3: Implementar**

Crear `app/ingesta/maestra.py`:

```python
"""Normalizacion de una fila de la tabla maestra al modelo del dominio.

Funcion pura sobre dataclasses: recibe datos, devuelve entidades, no toca la
sesion. El upsert vive en el repositorio, aparte.
"""

from dataclasses import dataclass, field
from datetime import date

#: Valor de `estado_revision` que significa que nadie la ha revisado todavia.
SIN_REVISAR = "PENDIENTE"


@dataclass(frozen=True)
class FilaMaestra:
    """Una fila de staging, con los tipos ya convertidos por el driver."""

    #: NOT NULL en staging: el cargador es su unico escritor y siempre la puebla.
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


@dataclass(frozen=True)
class PacienteNormalizado:
    rut: str
    nombre: str
    edad_rango: str
    prevision: str | None
    telefono: str | None
    comuna: str | None
    region: str | None
    sexo: str | None


@dataclass(frozen=True)
class EpisodioNormalizado:
    clave_maestra: str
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


@dataclass(frozen=True)
class HitoNormalizado:
    tipo: str
    fecha: date
    fuente: str
    observacion: str | None = None


@dataclass(frozen=True)
class Normalizado:
    paciente: PacienteNormalizado
    episodio: EpisodioNormalizado
    hitos: list[HitoNormalizado] = field(default_factory=list)


@dataclass(frozen=True)
class FilaInvalida:
    """Una fila que no se puede normalizar. Genera incidencia, no excepcion."""

    clave_natural: str
    motivo: str


def recortar_especialidad(destino: str | None, establecimiento: str | None) -> str:
    """Quita del final de la especialidad el nombre del establecimiento.

    `especialidad_destino` trae el establecimiento pegado al final. El sufijo se
    recorta solo cuando coincide con `establecimiento_origen`: funciona en 494
    de las 500 filas y las otras 6 se guardan integras.

    Las variantes ortograficas no se unifican. Desde el dato no se puede saber
    si 'Traumatología General' y 'Traumatologia general Minsal' son la misma
    prestacion o servicios distintos; unificarlas exige un catalogo y es un
    problema aparte.
    """
    texto = (destino or "").strip()
    sufijo = (establecimiento or "").strip()

    if sufijo and texto.endswith(sufijo):
        texto = texto[: -len(sufijo)]

    return texto.strip()


def _texto(valor: object | None) -> str | None:
    """Codigo tal cual, sin traducir. El archivo no trae diccionario."""
    return None if valor is None else str(valor)


def normalizar(fila: FilaMaestra) -> Normalizado | FilaInvalida:
    """Convierte una fila de staging en entidades del dominio.

    Devuelve `FilaInvalida` en vez de levantar excepcion: una carga que se cae
    entera por una fila mala esconde las otras 499.
    """
    rut = (fila.rut_paciente or "").strip()
    if not rut:
        return FilaInvalida(fila.clave_natural, "La fila no trae rut de paciente.")

    if fila.fecha_ingreso_lista is None:
        return FilaInvalida(fila.clave_natural, "La fila no trae fecha de ingreso a la lista.")

    # `clave_natural` no se valida: la columna es NOT NULL y el cargador es su
    # unico escritor, asi que una fila de staging siempre la trae.

    # Sin fecha de actualizacion, el ultimo movimiento conocido es el ingreso.
    ultimo_movimiento = fila.fecha_ultima_actualizacion or fila.fecha_ingreso_lista
    if ultimo_movimiento < fila.fecha_ingreso_lista:
        return FilaInvalida(
            fila.clave_natural,
            "La fecha de ultima actualizacion es anterior a la de ingreso a la lista.",
        )

    revisada = (fila.estado_revision or SIN_REVISAR).strip().upper() != SIN_REVISAR
    fuente = fila.origen_dato or "SIN_ORIGEN"

    hitos = [
        HitoNormalizado(
            tipo="derivacion",
            fecha=fila.fecha_ingreso_lista,
            fuente=fuente,
            observacion="Fecha tomada de fecha_ingreso_lista",
        )
    ]
    if revisada:
        hitos.append(
            HitoNormalizado(
                tipo="priorizacion",
                fecha=ultimo_movimiento,
                fuente=fuente,
                observacion=f"estado_revision: {fila.estado_revision}",
            )
        )

    # Agendamiento, atencion y egreso quedan ausentes: la maestra no los
    # reporta y el vacio de trazabilidad es el hallazgo, no un defecto a
    # rellenar con una fecha inventada.

    paciente = PacienteNormalizado(
        rut=rut,
        nombre=(fila.nombre_paciente or "").strip() or rut,
        edad_rango=(fila.edad_rango or "").strip(),
        prevision=_texto(fila.prevision),
        telefono=fila.telefono_contacto,
        comuna=fila.comuna_paciente,
        region=fila.region,
        sexo=_texto(fila.sexo),
    )

    episodio = EpisodioNormalizado(
        clave_maestra=fila.clave_natural,
        especialidad=recortar_especialidad(
            fila.especialidad_destino, fila.establecimiento_origen
        ),
        establecimiento=(fila.establecimiento_origen or "").strip(),
        fecha_ingreso=fila.fecha_ingreso_lista,
        fecha_ultimo_movimiento=ultimo_movimiento,
        es_ges=(fila.ges or "").strip().upper() == "S",
        # La maestra no reporta plazo GES: no se inventa uno.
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
    )

    return Normalizado(paciente=paciente, episodio=episodio, hitos=hitos)
```

- [ ] **Step 4: Correr los tests**

Run: `uv run pytest tests/test_normalizador_maestra.py -v`
Expected: PASS, 15 tests.

- [ ] **Step 5: Commit**

```bash
git add app/ingesta/maestra.py tests/test_normalizador_maestra.py
git commit -m "feat: normalizar filas de la maestra al modelo del dominio"
```

---

### Task 6: Repositorio de upsert idempotente

**Files:**
- Create: `app/db/repos_ingesta.py`
- Test: `tests/test_repos_ingesta.py`

**Interfaces:**
- Consumes: `PacienteNormalizado`, `EpisodioNormalizado`, `HitoNormalizado` (Tarea 5); modelos de la Tarea 1.
- Produces: `async def upsert_paciente(sesion, datos) -> Paciente`, `async def upsert_episodio(sesion, datos, paciente_id) -> Episodio`, `async def upsert_hito(sesion, datos, episodio_id, fuente_id) -> Hito`.

`upsert_hito` recibe el `fuente_id` ya resuelto y no el slug: el normalizador es puro y no consulta la base, así que la traducción slug → id la hace quien tiene el mapa del catálogo, que es la ingesta de la Tarea 8. Ver el punto 1 de `docs/superpowers/specs/2026-08-05-reconciliacion-contrato-maestra.md`.

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/test_repos_ingesta.py`:

```python
from datetime import date

import sqlalchemy as sa

from app.db.modelos import Episodio, Fuente, Hito, Paciente
from app.db.repos_ingesta import upsert_episodio, upsert_hito, upsert_paciente
from app.ingesta.maestra import EpisodioNormalizado, HitoNormalizado, PacienteNormalizado


def paciente_normalizado(**kwargs) -> PacienteNormalizado:
    datos = {
        "rut": "ANON-0000001",
        "nombre": "PACIENTE PRUEBA 0001",
        "edad_rango": "70-79",
        "prevision": None,
        "telefono": "+56 9 00000001",
        "comuna": "COMUNA_PACIENTE_05",
        "region": "REGION_SINTETICA_1",
        "sexo": "2",
    } | kwargs
    return PacienteNormalizado(**datos)


def episodio_normalizado(**kwargs) -> EpisodioNormalizado:
    datos = {
        "clave_maestra": "ANON-0000001|2026-01-26|Ginecologia",
        "especialidad": "Ginecologia ONCOLOGICA",
        "establecimiento": "ESTABLECIMIENTO_SINTETICO_1",
        "fecha_ingreso": date(2026, 1, 26),
        "fecha_ultimo_movimiento": date(2026, 7, 21),
        "es_ges": False,
        "plazo_ges_dias": None,
        "estado_ruta": "derivacion",
        "codigo_diagnostico": "C54.1",
        "diagnostico": "Tumor maligno del endometrio",
        "sospecha_diag": None,
        "motivo_resumen": None,
        "prioridad": "Alta Prioridad Clínica",
        "estado_revision": "PENDIENTE",
        "origen_dato": "EGRESO_HOSPITALARIO",
        "usuario_creacion": "AGENTE_INGESTA_02",
        "fecha_creacion_registro": date(2026, 1, 26),
        "usuario_ultima_modificacion": "AGENTE_INGESTA_01",
    } | kwargs
    return EpisodioNormalizado(**datos)


async def contar(sesion, modelo) -> int:
    return int(await sesion.scalar(sa.select(sa.func.count()).select_from(modelo)) or 0)


async def test_upsert_paciente_no_duplica_por_rut(sesion):
    await upsert_paciente(sesion, paciente_normalizado())
    await upsert_paciente(sesion, paciente_normalizado())
    assert await contar(sesion, Paciente) == 1


async def test_upsert_paciente_actualiza_los_datos_cambiados(sesion):
    await upsert_paciente(sesion, paciente_normalizado(comuna="COMUNA_PACIENTE_05"))
    paciente = await upsert_paciente(sesion, paciente_normalizado(comuna="COMUNA_PACIENTE_09"))
    assert paciente.comuna == "COMUNA_PACIENTE_09"


async def test_upsert_episodio_no_duplica_por_clave_maestra(sesion):
    paciente = await upsert_paciente(sesion, paciente_normalizado())
    await upsert_episodio(sesion, episodio_normalizado(), paciente.id)
    await upsert_episodio(sesion, episodio_normalizado(), paciente.id)
    assert await contar(sesion, Episodio) == 1


async def test_upsert_episodio_actualiza_el_movimiento(sesion):
    paciente = await upsert_paciente(sesion, paciente_normalizado())
    await upsert_episodio(sesion, episodio_normalizado(), paciente.id)
    episodio = await upsert_episodio(
        sesion,
        episodio_normalizado(fecha_ultimo_movimiento=date(2026, 8, 1), estado_ruta="priorizacion"),
        paciente.id,
    )
    assert episodio.fecha_ultimo_movimiento == date(2026, 8, 1)
    assert episodio.estado_ruta == "priorizacion"


async def crear_fuente(sesion, slug: str) -> Fuente:
    fuente = Fuente(slug=slug, nombre=slug, etiqueta=slug, detalle="")
    sesion.add(fuente)
    await sesion.flush()
    return fuente


async def test_upsert_hito_no_duplica_por_tipo_y_fuente(sesion):
    paciente = await upsert_paciente(sesion, paciente_normalizado())
    episodio = await upsert_episodio(sesion, episodio_normalizado(), paciente.id)
    sigte = await crear_fuente(sesion, "SIGTE")
    hito = HitoNormalizado(tipo="derivacion", fecha=date(2026, 1, 26), fuente="SIGTE")

    await upsert_hito(sesion, hito, episodio.id, sigte.id)
    await upsert_hito(sesion, hito, episodio.id, sigte.id)
    assert await contar(sesion, Hito) == 1


async def test_dos_fuentes_del_mismo_tipo_son_dos_hitos(sesion):
    """Es lo que permite derivar la inconsistencia comparando fechas."""
    paciente = await upsert_paciente(sesion, paciente_normalizado())
    episodio = await upsert_episodio(sesion, episodio_normalizado(), paciente.id)
    sigte = await crear_fuente(sesion, "SIGTE")
    ueh = await crear_fuente(sesion, "UEH")

    await upsert_hito(
        sesion, HitoNormalizado("derivacion", date(2026, 1, 26), "SIGTE"), episodio.id, sigte.id
    )
    await upsert_hito(
        sesion, HitoNormalizado("derivacion", date(2026, 1, 27), "UEH"), episodio.id, ueh.id
    )
    assert await contar(sesion, Hito) == 2
```


- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `uv run pytest tests/test_repos_ingesta.py -v`
Expected: FAIL — no existe `app.db.repos_ingesta`.

- [ ] **Step 3: Implementar**

Crear `app/db/repos_ingesta.py`:

```python
"""Escritura idempotente de las entidades que produce la normalizacion.

Upsert por clave natural: correr la ingesta dos veces no duplica nada, que es
lo que permite re-normalizar cuando el mapeo cambie.
"""

import uuid

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.modelos import Episodio, Hito, Paciente
from app.ingesta.maestra import EpisodioNormalizado, HitoNormalizado, PacienteNormalizado


async def upsert_paciente(sesion: AsyncSession, datos: PacienteNormalizado) -> Paciente:
    """Crea o actualiza un paciente identificado por su rut."""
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


async def upsert_episodio(
    sesion: AsyncSession, datos: EpisodioNormalizado, paciente_id: uuid.UUID
) -> Episodio:
    """Crea o actualiza un episodio identificado por su clave maestra.

    La clave es la del staging y no incluye la especialidad recortada: si
    dependiera de un campo derivado, cambiar el recorte del sufijo haria que el
    upsert dejara de reconocer los episodios existentes y los duplicara.
    """
    episodio = await sesion.scalar(
        sa.select(Episodio).where(Episodio.clave_maestra == datos.clave_maestra)
    )

    if episodio is None:
        episodio = Episodio(clave_maestra=datos.clave_maestra)
        sesion.add(episodio)

    episodio.paciente_id = paciente_id
    episodio.especialidad = datos.especialidad
    episodio.establecimiento = datos.establecimiento
    episodio.fecha_ingreso = datos.fecha_ingreso
    episodio.fecha_ultimo_movimiento = datos.fecha_ultimo_movimiento
    episodio.es_ges = datos.es_ges
    episodio.plazo_ges_dias = datos.plazo_ges_dias
    episodio.estado_ruta = datos.estado_ruta
    episodio.codigo_diagnostico = datos.codigo_diagnostico
    episodio.diagnostico = datos.diagnostico
    episodio.sospecha_diag = datos.sospecha_diag
    episodio.motivo_resumen = datos.motivo_resumen
    episodio.prioridad = datos.prioridad
    episodio.estado_revision = datos.estado_revision
    episodio.origen_dato = datos.origen_dato
    episodio.usuario_creacion = datos.usuario_creacion
    episodio.fecha_creacion_registro = datos.fecha_creacion_registro
    episodio.usuario_ultima_modificacion = datos.usuario_ultima_modificacion

    await sesion.flush()
    return episodio


async def upsert_hito(
    sesion: AsyncSession,
    datos: HitoNormalizado,
    episodio_id: uuid.UUID,
    fuente_id: uuid.UUID,
) -> Hito:
    """Crea o actualiza un hito identificado por episodio, tipo y fuente.

    Dos fuentes que reportan el mismo tipo son dos hitos, no uno: esa es la
    forma que permite derivar la inconsistencia comparando sus fechas.

    La fuente entra como id y no como slug: `datos.fuente` trae el slug que
    produjo el normalizador, y la traduccion la hace la ingesta, que es quien
    tiene el mapa del catalogo.
    """
    hito = await sesion.scalar(
        sa.select(Hito).where(
            Hito.episodio_id == episodio_id,
            Hito.tipo == datos.tipo,
            Hito.fuente_id == fuente_id,
        )
    )

    if hito is None:
        hito = Hito(episodio_id=episodio_id, tipo=datos.tipo, fuente_id=fuente_id)
        sesion.add(hito)

    hito.fecha = datos.fecha
    hito.observacion = datos.observacion

    await sesion.flush()
    return hito
```

- [ ] **Step 4: Correr los tests**

Run: `uv run pytest tests/test_repos_ingesta.py -v`
Expected: PASS, 6 tests.

- [ ] **Step 5: Commit**

```bash
git add app/db/repos_ingesta.py tests/test_repos_ingesta.py
git commit -m "feat: escribir las entidades de la ingesta con upsert idempotente"
```

---

### Task 7: Adaptador `FuenteTablaMaestra`

**Files:**
- Create: `app/fuentes/maestra.py`
- Test: `tests/test_fuente_maestra.py`

**Interfaces:**
- Consumes: `RegistroCrudo`, `SaludFuente` de `app/fuentes/base.py`; `TablaMaestraTipo` (Tarea 3); `FilaMaestra` (Tarea 5).
- Produces: `FuenteTablaMaestra(sesion)` con `nombre`, `slug = "TABLA_MAESTRA"`, `leer()`, `salud()` y `leer_filas()`.

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/test_fuente_maestra.py`:

```python
import json
from datetime import date

from app.db.modelos import TablaMaestraTipo
from app.fuentes.maestra import FuenteTablaMaestra
from app.ingesta.maestra import FilaMaestra


async def sembrar(sesion, cantidad: int = 2) -> None:
    for i in range(1, cantidad + 1):
        sesion.add(
            TablaMaestraTipo(
                rut_paciente=f"ANON-000000{i}",
                nombre_paciente=f"PACIENTE PRUEBA {i}",
                fecha_ingreso_lista=date(2026, 1, 26),
                especialidad_destino="Ginecologia X",
                origen_dato="SIGTE",
                clave_natural=f"ANON-000000{i}|2026-01-26|Ginecologia X",
            )
        )
    await sesion.flush()


async def test_leer_filas_devuelve_dataclasses_del_normalizador(sesion):
    await sembrar(sesion)
    fuente = FuenteTablaMaestra(sesion)

    filas = [f async for f in fuente.leer_filas()]
    assert len(filas) == 2
    assert all(isinstance(f, FilaMaestra) for f in filas)
    assert filas[0].rut_paciente == "ANON-0000001"
    assert filas[0].clave_natural.startswith("ANON-0000001|")


async def test_leer_cumple_el_protocolo_con_registros_crudos(sesion):
    """Los agentes consumen el `Protocol` y no se enteran del cambio de fuente."""
    await sembrar(sesion)
    fuente = FuenteTablaMaestra(sesion)

    registros = [r async for r in fuente.leer()]
    assert len(registros) == 2
    assert registros[0].fuente == "TABLA_MAESTRA"
    assert json.loads(registros[0].contenido)["rut_paciente"] == "ANON-0000001"


async def test_salud_es_ambar_antes_de_la_primera_lectura(sesion):
    salud = FuenteTablaMaestra(sesion).salud()
    assert salud.salud == "ambar"
    assert salud.registros_leidos == 0


async def test_salud_es_verde_tras_leer_filas(sesion):
    await sembrar(sesion)
    fuente = FuenteTablaMaestra(sesion)
    _ = [f async for f in fuente.leer_filas()]

    salud = fuente.salud()
    assert salud.salud == "verde"
    assert salud.registros_leidos == 2


async def test_salud_es_roja_si_staging_esta_vacia(sesion):
    """Staging vacia despues de leer significa que la carga no ocurrio."""
    fuente = FuenteTablaMaestra(sesion)
    _ = [f async for f in fuente.leer_filas()]
    assert fuente.salud().salud == "rojo"
```

- [ ] **Step 2: Correr el test y verificar que falla**

Run: `uv run pytest tests/test_fuente_maestra.py -v`
Expected: FAIL — no existe `app.fuentes.maestra`.

- [ ] **Step 3: Implementar**

Crear `app/fuentes/maestra.py`:

```python
"""Adaptador de fuente sobre la zona de staging de la tabla maestra.

Implementa el mismo `Protocol` que `FuenteArchivos` —`leer()` y `salud()`— de
modo que los agentes no se enteran de que apareció una fuente nueva. La ingesta
determinista usa `leer_filas()`, que entrega las filas ya tipadas en vez de
texto.
"""

import json
from collections.abc import AsyncIterator
from dataclasses import asdict

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.modelos import TablaMaestraTipo
from app.fuentes.base import RegistroCrudo, SaludFuente
from app.ingesta.maestra import FilaMaestra

#: Slug del conducto por el que viajan los datos. No es el respaldo de los
#: hitos: eso lo son los sistemas de `origen_dato`.
SLUG = "TABLA_MAESTRA"

_CAMPOS = [c for c in FilaMaestra.__dataclass_fields__]


class FuenteTablaMaestra:
    """Lee las filas cargadas en `tabla_maestra_tipo`."""

    def __init__(self, sesion: AsyncSession, nombre: str = "Tabla maestra") -> None:
        self.sesion = sesion
        self.nombre = nombre
        self.slug = SLUG
        self._leidos = 0
        self._hubo_lectura = False

    async def leer_filas(self) -> AsyncIterator[FilaMaestra]:
        """Filas de staging tipadas, en el orden en que se cargaron."""
        self._leidos = 0
        self._hubo_lectura = True

        resultado = await self.sesion.stream_scalars(
            sa.select(TablaMaestraTipo).order_by(TablaMaestraTipo.row_id)
        )
        async for fila in resultado:
            self._leidos += 1
            yield FilaMaestra(**{campo: getattr(fila, campo) for campo in _CAMPOS})

    async def leer(self) -> AsyncIterator[RegistroCrudo]:
        """Contrato del `Protocol`: la fila serializada como texto."""
        async for fila in self.leer_filas():
            yield RegistroCrudo(
                fuente=SLUG,
                ruta=f"tabla_maestra_tipo/{fila.clave_natural}",
                contenido=json.dumps(asdict(fila), default=str, ensure_ascii=False),
            )

    def salud(self) -> SaludFuente:
        """Ambar antes de la primera lectura; rojo si leyo y no habia nada.

        Ambar es la misma convencion que se usa para una fuente recien
        conectada: nadie ha leido de ella todavia.
        """
        if not self._hubo_lectura:
            estado = "ambar"
        elif self._leidos == 0:
            estado = "rojo"
        else:
            estado = "verde"

        return SaludFuente(nombre=self.nombre, salud=estado, registros_leidos=self._leidos)
```

- [ ] **Step 4: Correr los tests**

Run: `uv run pytest tests/test_fuente_maestra.py -v`
Expected: PASS, 5 tests.

Si `stream_scalars` falla por estar dentro de la transacción del fixture, reemplazarlo por `await self.sesion.scalars(...)` e iterar el resultado con un `for` normal dentro del generador asíncrono.

- [ ] **Step 5: Commit**

```bash
git add app/fuentes/maestra.py tests/test_fuente_maestra.py
git commit -m "feat: leer la maestra a traves del protocolo de fuentes"
```

---

### Task 8: Ingesta completa con catálogo de fuentes e incidencias

**Files:**
- Create: `app/ingesta/ejecutar.py`
- Test: `tests/test_ingesta.py`

**Interfaces:**
- Consumes: todo lo anterior.
- Produces: `CATALOGO_FUENTES: list[tuple[str, str, str, str]]`, `async def registrar_catalogo_fuentes(sesion) -> dict[str, uuid.UUID]` y `async def ingestar(sesion) -> ResumenIngesta`, con `ResumenIngesta(filas, normalizadas, invalidas, pacientes, episodios, hitos)`.

`registrar_catalogo_fuentes` devuelve el mapa `slug -> id`: la ingesta lo resuelve una vez y lo reusa para las 500 filas, en vez de consultar la fuente por cada hito.

- [ ] **Step 1: Escribir los tests que fallan**

Crear `tests/test_ingesta.py`:

```python
from datetime import date

import sqlalchemy as sa

from app.db.modelos import Episodio, Fuente, Hito, Incidencia, Paciente, TablaMaestraTipo
from app.ingesta.ejecutar import ingestar, registrar_catalogo_fuentes


async def sembrar_staging(sesion, filas: list[dict]) -> None:
    for datos in filas:
        base = {
            "rut_paciente": "ANON-0000001",
            "nombre_paciente": "PACIENTE PRUEBA 0001",
            "prioridad": "Alta Prioridad Clínica",
            "ges": "N",
            "especialidad_destino": "Ginecologia X ESTABLECIMIENTO_SINTETICO_1",
            "estado_revision": "PENDIENTE",
            "fecha_ingreso_lista": date(2026, 1, 26),
            "fecha_ultima_actualizacion": date(2026, 7, 21),
            "establecimiento_origen": "ESTABLECIMIENTO_SINTETICO_1",
            "edad_rango": "70-79",
            "origen_dato": "SIGTE",
            "clave_natural": "ANON-0000001|2026-01-26|Ginecologia X ESTABLECIMIENTO_SINTETICO_1",
        } | datos
        sesion.add(TablaMaestraTipo(**base))
    await sesion.flush()


async def contar(sesion, modelo) -> int:
    return int(await sesion.scalar(sa.select(sa.func.count()).select_from(modelo)) or 0)


async def test_el_catalogo_registra_el_conducto_y_los_cuatro_respaldos(sesion):
    id_de = await registrar_catalogo_fuentes(sesion)

    fuentes = {f.slug: f for f in await sesion.scalars(sa.select(Fuente))}
    # El mapa que devuelve es lo que la ingesta usa para el `fuente_id` del hito.
    assert id_de == {slug: f.id for slug, f in fuentes.items()}
    assert set(fuentes) == {
        "TABLA_MAESTRA",
        "SIGTE",
        "AMBULATORIO",
        "EGRESO_HOSPITALARIO",
        "UEH",
    }
    # Las de respaldo nacen en ambar y sin lectura: nadie ha leido de ellas.
    assert fuentes["SIGTE"].salud == "ambar"
    assert fuentes["SIGTE"].ultima_lectura is None
    assert "TABLA_MAESTRA" in fuentes["SIGTE"].detalle


async def test_registrar_el_catalogo_dos_veces_no_duplica(sesion):
    await registrar_catalogo_fuentes(sesion)
    await registrar_catalogo_fuentes(sesion)
    assert await contar(sesion, Fuente) == 5


async def test_la_ingesta_normaliza_las_filas_validas(sesion):
    await sembrar_staging(sesion, [{}])
    resumen = await ingestar(sesion)

    assert resumen.filas == 1
    assert resumen.normalizadas == 1
    assert resumen.invalidas == 0
    assert await contar(sesion, Paciente) == 1
    assert await contar(sesion, Episodio) == 1
    assert await contar(sesion, Hito) == 1


async def test_el_hito_se_atribuye_al_sistema_de_origen_no_al_conducto(sesion):
    """Un hito lo respalda el sistema que lo reporto, no el archivo por el que viajo."""
    await sembrar_staging(sesion, [{"origen_dato": "UEH"}])
    await ingestar(sesion)

    hito = await sesion.scalar(sa.select(Hito))
    ueh = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == "UEH"))
    conducto = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == "TABLA_MAESTRA"))
    assert hito.fuente_id == ueh.id
    assert hito.fuente_id != conducto.id


async def test_un_origen_fuera_del_catalogo_levanta_incidencia_sin_inventar_fuente(sesion):
    await sembrar_staging(sesion, [{"origen_dato": "SISTEMA_DESCONOCIDO"}])
    resumen = await ingestar(sesion)

    # El episodio entra igual; lo que queda sin respaldo es el hito.
    assert resumen.episodios == 1
    assert await contar(sesion, Hito) == 0
    assert await contar(sesion, Fuente) == 5

    incidencia = await sesion.scalar(sa.select(Incidencia))
    assert "SISTEMA_DESCONOCIDO" in incidencia.motivo


async def test_una_fila_invalida_genera_incidencia_y_no_detiene_el_proceso(sesion):
    await sembrar_staging(
        sesion,
        [
            {"rut_paciente": "", "clave_natural": "K-MALA"},
            {"rut_paciente": "ANON-0000002", "clave_natural": "K-BUENA"},
        ],
    )
    resumen = await ingestar(sesion)

    assert resumen.filas == 2
    assert resumen.normalizadas == 1
    assert resumen.invalidas == 1
    assert await contar(sesion, Paciente) == 1

    conducto = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == "TABLA_MAESTRA"))
    incidencia = await sesion.scalar(sa.select(Incidencia))
    assert incidencia.fuente_id == conducto.id
    assert incidencia.estado == "abierta"
    assert "K-MALA" in incidencia.motivo


async def test_la_ingesta_es_idempotente(sesion):
    await sembrar_staging(sesion, [{}])

    await ingestar(sesion)
    await ingestar(sesion)

    assert await contar(sesion, Paciente) == 1
    assert await contar(sesion, Episodio) == 1
    assert await contar(sesion, Hito) == 1
    assert await contar(sesion, Incidencia) == 0


async def test_el_episodio_sigue_enlazado_tras_recargar_staging(sesion):
    """El enlace es la clave natural, no el row_id: el SERIAL se reasigna."""
    await sembrar_staging(sesion, [{}])
    await ingestar(sesion)

    episodio = await sesion.scalar(sa.select(Episodio))
    clave = episodio.clave_maestra
    id_original = episodio.id

    # Se simula la recarga: se borran las filas y se vuelven a insertar, con lo
    # que los row_id quedan distintos de los de la primera corrida.
    await sesion.execute(sa.delete(TablaMaestraTipo))
    await sembrar_staging(sesion, [{}])
    await ingestar(sesion)

    assert await contar(sesion, Episodio) == 1
    reencontrado = await sesion.scalar(sa.select(Episodio))
    assert reencontrado.id == id_original
    assert reencontrado.clave_maestra == clave


async def test_la_fuente_conducto_queda_verde_con_su_ultima_lectura(sesion):
    await sembrar_staging(sesion, [{}])
    await ingestar(sesion)

    conducto = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == "TABLA_MAESTRA"))
    assert conducto.salud == "verde"
    assert conducto.registros_leidos == 1
    assert conducto.ultima_lectura is not None
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `uv run pytest tests/test_ingesta.py -v`
Expected: FAIL — no existe `app.ingesta.ejecutar`.

- [ ] **Step 3: Implementar**

Crear `app/ingesta/ejecutar.py`:

```python
"""Ingesta completa: staging -> normalizacion -> modelo del dominio."""

import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.modelos import Fuente, Incidencia
from app.db.repos_ingesta import upsert_episodio, upsert_hito, upsert_paciente
from app.fuentes.maestra import SLUG as SLUG_CONDUCTO
from app.fuentes.maestra import FuenteTablaMaestra
from app.ingesta.maestra import FilaInvalida, normalizar

_DETALLE_RESPALDO = (
    "Los datos llegan a traves de TABLA_MAESTRA; esta fuente no se lee directo."
)

#: El catalogo distingue dos papeles. `TABLA_MAESTRA` es el conducto: la que el
#: adaptador lee, la que reporta salud y ultima lectura, y a la que se atribuyen
#: las incidencias de ingesta. Las otras cuatro son el respaldo: los valores de
#: `origen_dato`, a las que se atribuye cada hito, porque un hito lo respalda el
#: sistema que lo reporto y no el archivo por el que viajo.
CATALOGO_FUENTES: list[tuple[str, str, str, str]] = [
    (
        "TABLA_MAESTRA",
        "Tabla maestra",
        "Tabla maestra de listas de espera",
        "Archivo cargado a la zona de staging y normalizado por la ingesta.",
    ),
    ("SIGTE", "SIGTE", "SIGTE / RNLE", _DETALLE_RESPALDO),
    ("AMBULATORIO", "Ambulatorio", "Registro ambulatorio", _DETALLE_RESPALDO),
    (
        "EGRESO_HOSPITALARIO",
        "Egreso hospitalario",
        "Egreso hospitalario",
        _DETALLE_RESPALDO,
    ),
    ("UEH", "UEH", "Unidad de emergencia hospitalaria", _DETALLE_RESPALDO),
]


@dataclass(frozen=True)
class ResumenIngesta:
    filas: int
    normalizadas: int
    invalidas: int
    pacientes: int
    episodios: int
    hitos: int


async def registrar_catalogo_fuentes(sesion: AsyncSession) -> dict[str, uuid.UUID]:
    """Deja el catalogo de fuentes en su estado inicial, sin duplicar.

    Devuelve el mapa `slug -> id`, que la ingesta usa para escribir el
    `fuente_id` de cada hito sin volver a consultar la base por fila.
    """
    existentes = {
        f.slug: f for f in await sesion.scalars(sa.select(Fuente))
    }

    for slug, nombre, etiqueta, detalle in CATALOGO_FUENTES:
        fuente = existentes.get(slug)
        if fuente is None:
            # Las de respaldo nacen en ambar y sin lectura, que es la verdad:
            # nadie ha leido de ellas todavia.
            sesion.add(
                Fuente(
                    slug=slug,
                    nombre=nombre,
                    etiqueta=etiqueta,
                    detalle=detalle,
                    salud="ambar",
                    ultima_lectura=None,
                    registros_leidos=0,
                )
            )
        else:
            fuente.nombre = nombre
            fuente.etiqueta = etiqueta
            fuente.detalle = detalle

    # El flush asigna el id de las recien creadas antes de armar el mapa.
    await sesion.flush()

    return {
        f.slug: f.id for f in await sesion.scalars(sa.select(Fuente))
    }


async def ingestar(sesion: AsyncSession) -> ResumenIngesta:
    """Normaliza lo que hay en staging y lo persiste.

    Una fila invalida no aborta el proceso: genera una incidencia atribuida al
    conducto y la ingesta sigue. Una carga que se cae entera por una fila mala
    esconde las otras 499.
    """
    id_de = await registrar_catalogo_fuentes(sesion)

    fuente = FuenteTablaMaestra(sesion)
    filas = normalizadas = invalidas = pacientes = episodios = hitos = 0

    async for fila in fuente.leer_filas():
        filas += 1
        resultado = normalizar(fila)

        if isinstance(resultado, FilaInvalida):
            invalidas += 1
            sesion.add(
                Incidencia(
                    fuente_id=id_de[SLUG_CONDUCTO],
                    motivo=f"Fila {resultado.clave_natural}: {resultado.motivo}",
                    estado="abierta",
                )
            )
            continue

        normalizadas += 1
        paciente = await upsert_paciente(sesion, resultado.paciente)
        pacientes += 1
        episodio = await upsert_episodio(sesion, resultado.episodio, paciente.id)
        episodios += 1
        for hito in resultado.hitos:
            fuente_id = id_de.get(hito.fuente)
            if fuente_id is None:
                # `origen_dato` trajo un sistema que no esta en el catalogo: se
                # levanta incidencia en vez de inventar una fuente al vuelo.
                sesion.add(
                    Incidencia(
                        fuente_id=id_de[SLUG_CONDUCTO],
                        motivo=(
                            f"Fila {fila.clave_natural}: origen_dato desconocido "
                            f"'{hito.fuente}'; el hito {hito.tipo} queda sin respaldo."
                        ),
                        estado="abierta",
                    )
                )
                continue
            await upsert_hito(sesion, hito, episodio.id, fuente_id)
            hitos += 1

    salud = fuente.salud()
    conducto = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == SLUG_CONDUCTO))
    if conducto is not None:
        conducto.salud = salud.salud
        conducto.registros_leidos = salud.registros_leidos
        conducto.ultima_lectura = datetime.now(UTC)

    await sesion.flush()

    return ResumenIngesta(
        filas=filas,
        normalizadas=normalizadas,
        invalidas=invalidas,
        pacientes=pacientes,
        episodios=episodios,
        hitos=hitos,
    )
```

- [ ] **Step 4: Correr los tests**

Run: `uv run pytest tests/test_ingesta.py -v`
Expected: PASS, 8 tests.

- [ ] **Step 5: Correr la suite completa**

Run: `uv run pytest && uv run ruff check .`
Expected: PASS ambos.

- [ ] **Step 6: Commit**

```bash
git add app/ingesta/ejecutar.py tests/test_ingesta.py
git commit -m "feat: ingestar la maestra con catalogo de fuentes e incidencias"
```

---

### Task 9: Comando de consola y verificación sobre las 500 filas

**Files:**
- Create: `app/ingesta/comando.py`
- Modify: `pyproject.toml`
- Test: `tests/test_maestra_completa.py`

**Interfaces:**
- Consumes: `cargar_maestra` (Tarea 4), `ingestar` (Tarea 8), `clasificar_riesgo` (Tarea 2).
- Produces: el script de consola `cargar-maestra`, que corre carga e ingesta contra la base de la aplicación.

- [ ] **Step 1: Escribir el test que falla**

Crear `tests/test_maestra_completa.py`:

```python
"""Verificacion de la ingesta contra el archivo real completo.

Las cifras estan medidas sobre `TABLA_MAESTRA_TIPO.sql` y son las que el diseno
declara. Si alguna cambia, cambio el dato o cambio una regla: hay que mirar cual.
"""

from collections import Counter
from datetime import date
from pathlib import Path

import sqlalchemy as sa

from app.db.modelos import Episodio, Fuente, Hito, Incidencia, Paciente
from app.dominio.riesgo import clasificar_riesgo
from app.ingesta.cargar import cargar_maestra
from app.ingesta.ejecutar import ingestar

ARCHIVO = Path(__file__).resolve().parents[2] / "TABLA_MAESTRA_TIPO.sql"
#: Fecha de generacion del archivo. La distribucion de riesgo se mide contra ella.
HOY = date(2026, 8, 5)


async def test_el_archivo_completo_se_carga_y_normaliza(sesion):
    assert await cargar_maestra(sesion, ARCHIVO) == 500

    resumen = await ingestar(sesion)
    assert resumen.filas == 500
    assert resumen.invalidas == 0
    assert resumen.normalizadas == 500

    # 500 filas con rut distinto: un paciente por fila.
    assert int(await sesion.scalar(sa.select(sa.func.count()).select_from(Paciente))) == 500
    assert int(await sesion.scalar(sa.select(sa.func.count()).select_from(Episodio))) == 500
    assert int(await sesion.scalar(sa.select(sa.func.count()).select_from(Incidencia))) == 0


async def test_la_distribucion_de_riesgo_es_la_declarada(sesion):
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    episodios = list(await sesion.scalars(sa.select(Episodio)))
    conteo = Counter(clasificar_riesgo(e, HOY) for e in episodios)

    assert conteo["rojo"] == 376
    assert conteo["ambar"] == 17
    assert conteo["verde"] == 107


async def test_ningun_episodio_de_mas_de_180_dias_queda_verde(sesion):
    """Es el hueco que motivo el umbral por dias de espera."""
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    episodios = list(await sesion.scalars(sa.select(Episodio)))
    escapados = [
        e
        for e in episodios
        if clasificar_riesgo(e, HOY) == "verde" and (HOY - e.fecha_ingreso).days > 180
    ]
    assert escapados == []


async def test_solo_hay_hitos_de_derivacion_y_priorizacion(sesion):
    """La maestra no reporta agendamiento, atencion ni egreso."""
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    tipos = Counter(h.tipo for h in await sesion.scalars(sa.select(Hito)))
    assert set(tipos) == {"derivacion", "priorizacion"}
    assert tipos["derivacion"] == 500
    # 467 de las 500 filas estan en PENDIENTE y no producen priorizacion.
    assert tipos["priorizacion"] == 33


async def test_los_hitos_se_reparten_entre_los_cuatro_sistemas_de_respaldo(sesion):
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    # Se resuelve el id a slug para leer el reparto: la columna guarda el id.
    slug_de = {f.id: f.slug for f in await sesion.scalars(sa.select(Fuente))}
    fuentes = Counter(slug_de[h.fuente_id] for h in await sesion.scalars(sa.select(Hito)))

    assert set(fuentes) == {"SIGTE", "AMBULATORIO", "EGRESO_HOSPITALARIO", "UEH"}
    # Ningun hito se atribuye al conducto.
    assert "TABLA_MAESTRA" not in fuentes


async def test_las_previsiones_nulas_llegan_nulas(sesion):
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    sin_prevision = int(
        await sesion.scalar(
            sa.select(sa.func.count()).select_from(Paciente).where(Paciente.prevision.is_(None))
        )
    )
    assert sin_prevision == 98


async def test_ningun_episodio_es_ges(sesion):
    """`ges` viene en 'N' en las 500 filas; `plazo_ges_dias` no tiene origen."""
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    episodios = list(await sesion.scalars(sa.select(Episodio)))
    assert all(e.es_ges is False for e in episodios)
    assert all(e.plazo_ges_dias is None for e in episodios)


async def test_correr_todo_dos_veces_no_duplica(sesion):
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)
    await cargar_maestra(sesion, ARCHIVO)
    await ingestar(sesion)

    assert int(await sesion.scalar(sa.select(sa.func.count()).select_from(Episodio))) == 500
    assert int(await sesion.scalar(sa.select(sa.func.count()).select_from(Paciente))) == 500
```

- [ ] **Step 2: Correr el test y verificar el estado**

Run: `uv run pytest tests/test_maestra_completa.py -v`
Expected: las ocho pruebas deberían pasar con lo construido en las tareas 1 a 8. Si alguna cifra no cuadra, el problema está en el mapeo, no en el test: revisar el recorte de especialidad, el criterio de `estado_revision` o el umbral de espera antes de tocar la cifra esperada.

- [ ] **Step 3: Agregar el comando de consola**

Crear `app/ingesta/comando.py`:

```python
"""Comando `cargar-maestra`: carga el archivo y normaliza, en una transaccion."""

import argparse
import asyncio
from pathlib import Path

from app.db.sesion import session_factory_de_la_app
from app.ingesta.cargar import cargar_maestra
from app.ingesta.ejecutar import ingestar

RUTA_POR_DEFECTO = Path(__file__).resolve().parents[2].parent / "TABLA_MAESTRA_TIPO.sql"


async def _correr(ruta: Path) -> None:
    async with session_factory_de_la_app()() as sesion:
        async with sesion.begin():
            filas = await cargar_maestra(sesion, ruta)
            resumen = await ingestar(sesion)

    print(f"Staging: {filas} filas cargadas desde {ruta}")
    print(
        f"Ingesta: {resumen.normalizadas} normalizadas, {resumen.invalidas} invalidas, "
        f"{resumen.episodios} episodios, {resumen.hitos} hitos"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Carga la tabla maestra y la normaliza.")
    parser.add_argument("ruta", nargs="?", type=Path, default=RUTA_POR_DEFECTO)
    argumentos = parser.parse_args()

    if not argumentos.ruta.is_file():
        raise SystemExit(f"No se encuentra el archivo: {argumentos.ruta}")

    asyncio.run(_correr(argumentos.ruta))


if __name__ == "__main__":
    main()
```

**No se registra en `[project.scripts]`.** El proyecto no declara `build-system`, así
que no es instalable y esa sección no produce ningún comando. Se corre como módulo:

```bash
uv run python -m app.ingesta.comando
```

- [ ] **Step 4: Correr el comando contra la base real**

Run: `docker compose up -d && uv run alembic upgrade head && uv run python -m app.ingesta.comando`
Expected: imprime `Staging: 500 filas cargadas` y `Ingesta: 500 normalizadas, 0 invalidas, 500 episodios, 533 hitos`.

Los 533 hitos son 500 de derivación más 33 de priorización.

- [ ] **Step 5: Correr la suite completa**

Run: `uv run pytest && uv run ruff check .`
Expected: PASS ambos.

- [ ] **Step 6: Commit**

```bash
git add app/ingesta/comando.py pyproject.toml tests/test_maestra_completa.py
git commit -m "feat: agregar el comando cargar-maestra y verificar las 500 filas"
```

---

## Qué queda para los planes siguientes

- **Plan 2 (`api`):** los ocho cambios de la tabla «Contrato de API» del spec — `PacienteSalida` extendida, `/listas` agrupado por especialidad, `GET /propuestas?estado=`, `POST /fuentes`, `FuenteSalida` con slug e incidencias anidadas, cobertura extendida, `/cola` con todos los episodios, `/metricas` con `trazabilidad_ok`, y `EpisodioSalida` con los campos clínicos.
- **Plan 3 (`web`):** `src/lib/api/cliente.ts` con validación zod, route handlers como proxy, eliminación del store en memoria y de `dominio/riesgo.ts`, `cobertura.ts`, `cola.ts` y `episodio.ts`, `edadRango` en las pantallas, `PendienteDeDiseno` donde el dato se aplana, el seed como fábrica de fixtures, y los e2e contra `api` real con Docker.

## Notas de riesgo

- **El cargador aterriza en una tabla temporal.** `clave_natural` quedó `NOT NULL` al implementarse la Tarea 3, y las sentencias del archivo no la traen: no se puede insertar directo y poblar después. Las filas pasan por una tabla temporal sin restricciones y de ahí a staging con la clave ya calculada.
- **`idDesdeNombre` se traslada a `api`** según el spec. Este plan genera los slugs desde el catálogo literal de `CATALOGO_FUENTES`, que basta para la ingesta; la función generadora la necesita `POST /fuentes`, en el plan de endpoints.
- **Este plan depende de columnas que agrega el plan del contrato.** Si ese plan cambia de forma —por ejemplo, si `hito.fuente` se queda como slug en vez de pasar a `fuente_id`—, hay que revisar las tareas 6, 8 y 9 antes de ejecutarlas.
- **Un `origen_dato` fuera del catálogo deja el hito sin escribir** y levanta incidencia. En las 500 filas actuales no ocurre —los cuatro valores están catalogados—, pero una carga futura con un sistema nuevo perdería trazabilidad en silencio si no se mira ese contador.
- **La regla de riesgo nueva cambia el color de episodios que ya existían** en la base de desarrollo. Los tests de `test_lectura.py` que afirmen un riesgo pueden requerir ajuste en la Tarea 2.
- **Las cifras de la Tarea 9 dependen de la fecha 2026-08-05.** El test la fija explícitamente y no consulta el reloj, así que no se degrada con el tiempo.
