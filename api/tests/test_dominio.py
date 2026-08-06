import pytest
from dataclasses import dataclass
from datetime import date

from app.dominio.riesgo import clasificar_riesgo, dias_espera, estado_ges
from app.dominio.rut import canonizar, validar_rut
from app.dominio.trazabilidad import cobertura_fuentes

HOY = date(2026, 8, 5)


@dataclass
class EpisodioFalso:
    fecha_ingreso: date
    es_ges: bool
    plazo_ges_dias: int | None
    fecha_ultimo_movimiento: date
    prioridad: str | None = None


@dataclass
class HitoFalso:
    tipo: str
    fecha: date | None
    fuente_slug: str
    observacion: str | None = None


def episodio(*, dias_en_lista: int, ges: bool = False, plazo: int | None = None,
             dias_sin_movimiento: int = 0, prioridad: str | None = None) -> EpisodioFalso:
    return EpisodioFalso(
        fecha_ingreso=date.fromordinal(HOY.toordinal() - dias_en_lista),
        es_ges=ges,
        plazo_ges_dias=plazo,
        fecha_ultimo_movimiento=date.fromordinal(HOY.toordinal() - dias_sin_movimiento),
        prioridad=prioridad,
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
    # La espera se mantiene bajo `DIAS_ESPERA_ALERTA` a proposito: lo que este
    # caso fija es el borde de los treinta dias sin movimiento, no el otro.
    assert clasificar_riesgo(
        episodio(dias_en_lista=60, dias_sin_movimiento=30), HOY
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
    """La K minuscula es lo que llega en las planillas de SOME."""
    assert canonizar("20.347.878-k") == "20347878-K"


def test_canonizar_rechaza_un_digito_verificador_que_no_calza():
    with pytest.raises(ValueError):
        canonizar("12.345.678-9")


def test_canonizar_devuelve_tal_cual_un_token_anonimizado():
    """La maestra entrega 'ANON-0000001': no hay digito verificador que validar,
    y una excepcion aqui haria fallar la ingesta de las 500 filas."""
    assert canonizar("ANON-0000001") == "ANON-0000001"


def test_canonizar_no_deja_pasar_un_identificador_vacio():
    with pytest.raises(ValueError):
        canonizar("   ")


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
    # cosmetica salia verde. Sobre las 500 filas, 16 episodios de mas de 180
    # dias se escapaban asi, el peor esperando hace 397.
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
