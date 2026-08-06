from app.dominio.slug import slug_desde_nombre


def test_mayusculas_y_guion_bajo():
    assert slug_desde_nombre("Excel SOME") == "EXCEL_SOME"


def test_quita_acentos():
    """Dos generadores del mismo identificador divergen en el primer acento."""
    assert slug_desde_nombre("Ficha clínica") == "FICHA_CLINICA"


def test_colapsa_separadores_y_recorta_los_extremos():
    assert slug_desde_nombre("  PDF / escaneados  ") == "PDF_ESCANEADOS"


def test_conserva_digitos():
    assert slug_desde_nombre("SIGTE 2") == "SIGTE_2"


def test_un_nombre_sin_caracteres_utiles_da_cadena_vacia():
    assert slug_desde_nombre("///") == ""
