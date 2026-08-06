from datetime import date

from tests.fabricas import (
    crear_episodio,
    crear_fuente,
    crear_incidencia,
    crear_paciente,
    crear_propuesta,
)


async def test_listar_pacientes(cliente, sesion):
    """`/pacientes` devuelve episodios con su paciente anidado, no pacientes
    sueltos: la pantalla lista casos en espera, y un paciente sin episodio no
    es un caso."""
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente)

    respuesta = await cliente.get("/pacientes")

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert len(cuerpo) == 1
    assert cuerpo[0]["paciente"]["rut"] == "12345678-5"


async def test_ficha_de_paciente_inexistente_devuelve_404(cliente):
    respuesta = await cliente.get("/pacientes/00000000-0000-0000-0000-000000000000")

    assert respuesta.status_code == 404
    assert respuesta.json()["error"] == "paciente_no_encontrado"


async def test_ficha_incluye_episodios_y_cobertura(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente)

    respuesta = await cliente.get(f"/pacientes/{paciente.id}")

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert cuerpo["paciente"]["nombre"] == paciente.nombre
    assert len(cuerpo["episodios"]) == 1
    assert cuerpo["episodios"][0]["riesgo"] in {"rojo", "ambar", "verde"}


async def test_cola_filtra_por_riesgo(cliente, sesion):
    paciente = await crear_paciente(sesion)
    # GES vencido: rojo.
    rojo = await crear_episodio(
        sesion,
        paciente,
        es_ges=True,
        plazo_ges_dias=60,
        fecha_ingreso=date(2025, 1, 1),
    )
    # Sin GES y con movimiento reciente: verde.
    verde = await crear_episodio(
        sesion,
        paciente,
        fecha_ingreso=date(2026, 7, 1),
        fecha_ultimo_movimiento=date(2026, 8, 4),
    )
    # La cola es de trabajo: sin propuesta pendiente no aparece ninguno de los
    # dos, y el filtro por riesgo no tendria sobre que operar.
    await crear_propuesta(sesion, rojo)
    await crear_propuesta(sesion, verde)

    todos = await cliente.get("/cola")
    rojos = await cliente.get("/cola", params={"riesgo": "rojo"})

    assert len(todos.json()) == 2
    assert len(rojos.json()) == 1
    assert rojos.json()[0]["episodio"]["id"] == str(rojo.id)


async def test_ficha_con_uuid_mal_formado_devuelve_error_uniforme(cliente):
    """Mismo trato que un parametro de query invalido, pero en el path."""
    respuesta = await cliente.get("/pacientes/no-es-un-uuid")

    assert respuesta.status_code == 400
    cuerpo = respuesta.json()
    assert cuerpo["error"] == "parametro_invalido"
    assert "detalle" in cuerpo


async def test_cola_trae_solo_las_propuestas_de_cada_episodio(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio_1 = await crear_episodio(sesion, paciente, especialidad="Urologia")
    episodio_2 = await crear_episodio(sesion, paciente, especialidad="Nefrologia")
    await crear_propuesta(sesion, episodio_1, motivo="Motivo del episodio 1.")
    await crear_propuesta(sesion, episodio_2, motivo="Motivo del episodio 2.")
    await crear_propuesta(sesion, episodio_2, motivo="Segunda propuesta del episodio 2.")

    respuesta = await cliente.get("/cola")

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    por_episodio = {item["episodio"]["id"]: item["propuestas"] for item in cuerpo}

    propuestas_1 = por_episodio[str(episodio_1.id)]
    propuestas_2 = por_episodio[str(episodio_2.id)]

    assert [p["motivo"] for p in propuestas_1] == ["Motivo del episodio 1."]
    assert {p["motivo"] for p in propuestas_2} == {
        "Motivo del episodio 2.",
        "Segunda propuesta del episodio 2.",
    }


async def test_listas_filtra_por_especialidad(cliente, sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(sesion, paciente, especialidad="Urologia")
    await crear_episodio(sesion, paciente, especialidad="Nefrologia")

    respuesta = await cliente.get("/listas", params={"especialidad": "Urologia"})

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert len(cuerpo["items"]) == 1
    # El indice lateral sigue mostrando las dos, aunque haya una seleccionada.
    assert {e["nombre"] for e in cuerpo["especialidades"]} == {"Urologia", "Nefrologia"}


async def test_listar_incidencias_abiertas(cliente, sesion):
    fuente = await crear_fuente(sesion)
    await crear_incidencia(sesion, fuente)
    await crear_incidencia(sesion, fuente, estado="resuelta")

    respuesta = await cliente.get("/incidencias", params={"estado": "abierta"})

    assert len(respuesta.json()) == 1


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


async def test_la_fuente_publica_slug_etiqueta_detalle_y_salud(cliente, sesion):
    await crear_fuente(sesion)

    cuerpo = (await cliente.get("/fuentes")).json()

    assert cuerpo[0]["slug"] == "EXCEL_SOME"
    assert cuerpo[0]["etiqueta"] == "Planilla de SOME"
    assert cuerpo[0]["detalle"].startswith("Carga diaria")
    assert cuerpo[0]["salud"] in {"rojo", "ambar", "verde"}


async def test_listar_propuestas_filtra_por_estado(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    await crear_propuesta(sesion, episodio)
    await crear_propuesta(sesion, episodio, estado="aprobada")

    todas = (await cliente.get("/propuestas")).json()
    resueltas = (await cliente.get("/propuestas?estado=aprobada")).json()

    assert len(todas) == 2
    assert len(resueltas) == 1
    assert resueltas[0]["estado"] == "aprobada"


async def test_las_propuestas_vienen_de_la_mas_reciente_a_la_mas_antigua(cliente, sesion):
    """Es el orden del registro de auditoria."""
    from datetime import UTC, datetime

    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    await crear_propuesta(
        sesion, episodio, estado="aprobada", resuelta_en=datetime(2026, 1, 1, tzinfo=UTC)
    )
    await crear_propuesta(
        sesion, episodio, estado="aprobada", resuelta_en=datetime(2026, 6, 1, tzinfo=UTC)
    )

    cuerpo = (await cliente.get("/propuestas?estado=aprobada")).json()

    assert cuerpo[0]["resueltaEn"] > cuerpo[1]["resueltaEn"]
