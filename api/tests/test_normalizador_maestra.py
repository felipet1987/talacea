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
