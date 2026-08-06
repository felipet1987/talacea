from tests.fabricas import (
    crear_episodio,
    crear_fuente,
    crear_incidencia,
    crear_paciente,
    crear_propuesta,
)


async def test_aprobar_sin_editar_copia_la_accion_del_agente(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    propuesta = await crear_propuesta(sesion, episodio)

    respuesta = await cliente.patch(
        f"/propuestas/{propuesta.id}", json={"estado": "aprobada"}
    )

    cuerpo = respuesta.json()
    assert respuesta.status_code == 200
    assert cuerpo["estado"] == "aprobada"
    assert cuerpo["accionAprobada"] == propuesta.accion_propuesta
    assert cuerpo["accionPropuesta"] == propuesta.accion_propuesta


async def test_aprobar_editando_conserva_ambas_versiones(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    propuesta = await crear_propuesta(sesion, episodio)
    original = propuesta.accion_propuesta

    respuesta = await cliente.patch(
        f"/propuestas/{propuesta.id}",
        json={
            "estado": "aprobada",
            "accion": "Agendar en Urologia, no en Traumatologia.",
            "nota": "La derivacion estaba mal tipificada.",
            "resolutor": "jefatura SOME",
        },
    )

    cuerpo = respuesta.json()
    assert cuerpo["accionPropuesta"] == original
    assert cuerpo["accionAprobada"] == "Agendar en Urologia, no en Traumatologia."
    assert cuerpo["nota"] == "La derivacion estaba mal tipificada."
    assert cuerpo["resolutor"] == "jefatura SOME"
    assert cuerpo["resueltaEn"] is not None


async def test_rechazar_no_registra_accion_aprobada(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    propuesta = await crear_propuesta(sesion, episodio)

    respuesta = await cliente.patch(
        f"/propuestas/{propuesta.id}", json={"estado": "rechazada"}
    )

    assert respuesta.json()["accionAprobada"] is None


async def test_no_se_puede_resolver_dos_veces(cliente, sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    propuesta = await crear_propuesta(sesion, episodio, estado="aprobada")

    respuesta = await cliente.patch(
        f"/propuestas/{propuesta.id}", json={"estado": "rechazada"}
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["error"] == "propuesta_ya_resuelta"


async def test_resolver_una_incidencia(cliente, sesion):
    fuente = await crear_fuente(sesion)
    incidencia = await crear_incidencia(sesion, fuente)

    respuesta = await cliente.patch(
        f"/incidencias/{incidencia.id}", json={"estado": "resuelta"}
    )

    assert respuesta.status_code == 200
    assert respuesta.json()["estado"] == "resuelta"


async def test_resolver_dos_veces_una_incidencia_devuelve_409(cliente, sesion):
    fuente = await crear_fuente(sesion)
    incidencia = await crear_incidencia(sesion, fuente, estado="resuelta")

    respuesta = await cliente.patch(
        f"/incidencias/{incidencia.id}", json={"estado": "resuelta"}
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["error"] == "incidencia_ya_resuelta"


async def test_crear_una_fuente_deriva_su_slug(cliente):
    respuesta = await cliente.post(
        "/fuentes",
        json={"nombre": "Ficha clínica", "etiqueta": "HIS", "detalle": "Lectura diaria."},
    )

    assert respuesta.status_code == 201
    cuerpo = respuesta.json()
    assert cuerpo["slug"] == "FICHA_CLINICA"
    # Nace en ambar y sin lectura: nadie ha leido de ella todavia.
    assert cuerpo["salud"] == "ambar"
    assert cuerpo["ultimaLectura"] is None


async def test_no_se_crean_dos_fuentes_con_el_mismo_slug(cliente):
    await cliente.post("/fuentes", json={"nombre": "SIGTE", "etiqueta": "SIGTE / RNLE"})
    respuesta = await cliente.post(
        "/fuentes", json={"nombre": "sigte", "etiqueta": "Otra escritura"}
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["error"] == "fuente_duplicada"
