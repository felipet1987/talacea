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
