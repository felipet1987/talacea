from datetime import date

import pytest
import sqlalchemy as sa

from app.db.modelos import Episodio, Fuente, Hito, Incidencia, Paciente
from tests.fabricas import crear_episodio, crear_fuente, crear_paciente


async def test_se_puede_persistir_y_leer_un_episodio(sesion):
    paciente = Paciente(
        nombre="Rosa Millaray Coñuepan",
        rut="12.345.678-5",
        edad_rango="60-69",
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


async def test_un_hito_puede_no_tener_fecha(sesion):
    """Un hito sin fecha es un hito que aun no ocurre: es el vacio de trazabilidad."""
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    fuente = await crear_fuente(sesion)

    hito = Hito(
        episodio_id=episodio.id,
        tipo="agendamiento",
        fecha=None,
        fuente_id=fuente.id,
        observacion="Sin cupo asignado.",
    )
    sesion.add(hito)
    await sesion.flush()

    assert hito.fecha is None
    assert hito.observacion == "Sin cupo asignado."


async def test_la_fuente_tiene_slug_unico(sesion):
    """El slug es la identidad estable: renombrar no debe huerfanizar nada."""
    await crear_fuente(sesion, nombre="Excel SOME", slug="EXCEL_SOME")

    sesion.add(Fuente(nombre="Otra planilla", slug="EXCEL_SOME", etiqueta="Otra", detalle=""))
    with pytest.raises(sa.exc.IntegrityError):
        await sesion.flush()


async def test_el_hito_referencia_la_fuente_por_id(sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    fuente = await crear_fuente(sesion)

    hito = Hito(
        episodio_id=episodio.id, tipo="derivacion", fecha=date(2026, 1, 26), fuente_id=fuente.id
    )
    sesion.add(hito)
    await sesion.flush()

    assert hito.fuente_id == fuente.id


async def test_un_mismo_tipo_y_fuente_no_se_repiten_en_el_episodio(sesion):
    """Es la clave de upsert de la ingesta: re-normalizar no debe duplicar."""
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    fuente = await crear_fuente(sesion)

    sesion.add(
        Hito(episodio_id=episodio.id, tipo="derivacion", fecha=None, fuente_id=fuente.id)
    )
    await sesion.flush()

    sesion.add(
        Hito(episodio_id=episodio.id, tipo="derivacion", fecha=None, fuente_id=fuente.id)
    )
    with pytest.raises(sa.exc.IntegrityError):
        await sesion.flush()


async def test_dos_fuentes_del_mismo_tipo_conviven(sesion):
    """Es lo que permite derivar la inconsistencia comparando sus fechas."""
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    una = await crear_fuente(sesion, nombre="Excel SOME", slug="EXCEL_SOME")
    otra = await crear_fuente(sesion, nombre="HIS", slug="HIS")

    sesion.add(
        Hito(episodio_id=episodio.id, tipo="derivacion", fecha=date(2026, 1, 26), fuente_id=una.id)
    )
    sesion.add(
        Hito(episodio_id=episodio.id, tipo="derivacion", fecha=date(2026, 1, 27), fuente_id=otra.id)
    )
    await sesion.flush()


async def test_la_incidencia_referencia_la_fuente_por_id(sesion):
    fuente = Fuente(
        nombre="Excel SOME",
        slug="EXCEL_SOME",
        etiqueta="Planilla SOME",
        detalle="Carga diaria.",
    )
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


async def test_paciente_guarda_los_demograficos_de_la_maestra(sesion):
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
    # Codigo sin traducir: el archivo no trae diccionario, y una etiqueta
    # inventada en una ficha clinica es peor que un numero.
    assert paciente.sexo == "2"
    assert paciente.comuna == "COMUNA_PACIENTE_05"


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


async def test_el_episodio_sin_clave_maestra_sigue_siendo_valido(sesion):
    """Varios NULL no colisionan contra el indice unico: un episodio que no
    vino de la maestra convive con los que si."""
    paciente = await crear_paciente(sesion)
    uno = await crear_episodio(sesion, paciente)
    otro = await crear_episodio(sesion, paciente)

    assert uno.clave_maestra is None
    assert otro.clave_maestra is None
