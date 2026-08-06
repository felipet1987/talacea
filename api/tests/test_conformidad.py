"""Pruebas de que la API respeta lo que el contrato declara.

El documento manda; el `openapi.json` es su verificacion mecanica. Sin estas
pruebas, la divergencia entre ambos vuelve en silencio, que es exactamente lo
que este contrato existe para evitar.
"""

import json
import re
from pathlib import Path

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

    faltantes = {(metodo, ruta.split("/{")[0]) for metodo, ruta in rutas_vigentes()} - reales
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

    generado = json.loads(json.dumps(crear_app().openapi(), ensure_ascii=False, sort_keys=True))
    assert generado == esquema(), "correr `uv run python scripts/exportar_openapi.py`"


async def test_un_riesgo_invalido_devuelve_400_con_la_forma_del_contrato(cliente):
    """FastAPI responde 422 para query invalida; el contrato pide 400."""
    respuesta = await cliente.get("/cola?riesgo=morado")

    assert respuesta.status_code == 400
    cuerpo = respuesta.json()
    assert cuerpo["error"] == "parametro_invalido"
    assert "detalle" in cuerpo
