from datetime import date

from app.db.modelos import Hito
from tests.fabricas import crear_episodio, crear_fuente, crear_paciente, crear_propuesta


async def test_en_espera_excluye_los_egresados(cliente, sesion):
    """Un episodio egresado salio de la lista: no sigue esperando."""
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente)
    await crear_episodio(sesion, paciente, estado_ruta="egresado")

    cuerpo = (await cliente.get("/metricas")).json()

    assert cuerpo["enEspera"] == 1


async def test_fuera_de_plazo_cuenta_los_ges_vencidos(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(
        sesion, paciente, es_ges=True, plazo_ges_dias=30, fecha_ingreso=date(2025, 1, 1)
    )
    await crear_episodio(sesion, paciente, es_ges=False)

    cuerpo = (await cliente.get("/metricas")).json()

    assert cuerpo["fueraDePlazo"] == 1


async def test_sin_movimiento_cuenta_tambien_los_rojos(cliente, sesion):
    """El KPI mide estancamiento, no color: un caso rojo y estancado cuenta.

    Con la regla anterior —contar solo los clasificados ambar— este episodio
    desaparecia del recuento justo cuando mas importa.
    """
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


async def test_trazabilidad_es_el_promedio_de_cobertura_y_no_un_conteo(cliente, sesion):
    """Dos de los cinco hitos esperados respaldados dan 40%."""
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    fuente = await crear_fuente(sesion)

    for tipo in ("derivacion", "priorizacion"):
        sesion.add(
            Hito(
                episodio_id=episodio.id,
                tipo=tipo,
                fecha=date(2026, 1, 1),
                fuente_id=fuente.id,
            )
        )
    await sesion.flush()

    cuerpo = (await cliente.get("/metricas")).json()

    assert cuerpo["trazabilidadOk"] == 40


async def test_un_episodio_sin_hitos_no_aporta_trazabilidad(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente)

    assert (await cliente.get("/metricas")).json()["trazabilidadOk"] == 0


async def test_sin_episodios_las_metricas_son_cero_y_no_dividen_por_cero(cliente):
    cuerpo = (await cliente.get("/metricas")).json()

    assert cuerpo["enEspera"] == 0
    assert cuerpo["trazabilidadOk"] == 0


async def test_las_propuestas_pendientes_se_cuentan_aparte(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    await crear_propuesta(sesion, episodio)
    await crear_propuesta(sesion, episodio, estado="aprobada")

    assert (await cliente.get("/metricas")).json()["propuestasPendientes"] == 1


async def test_el_flujo_mensual_no_esta_vigente(cliente):
    """Definido en el contrato, no implementado: la maestra no reporta
    agendamiento ni egreso, y tres series con dos en cero se leen como error."""
    assert "flujoMensual" not in (await cliente.get("/metricas")).json()
