import asyncio
import json
import uuid

import sqlalchemy as sa
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.corridas.bus import BusEventos, Evento, bus
from app.corridas.traduccion import traducir
from app.db.modelos import Corrida, EventoCorrida


def test_traduce_texto_del_asistente():
    from claude_agent_sdk import AssistantMessage, TextBlock

    mensaje = AssistantMessage(
        content=[TextBlock(text="Leyendo el Excel de SOME.")], model="claude-test"
    )

    evento = traducir(mensaje)

    assert evento.tipo == "texto"
    assert "Excel de SOME" in evento.contenido


def test_traduce_uso_de_herramienta():
    from claude_agent_sdk import AssistantMessage, ToolUseBlock

    mensaje = AssistantMessage(
        content=[
            ToolUseBlock(id="t1", name="mcp__recolector__registrar_paciente", input={})
        ],
        model="claude-test",
    )

    evento = traducir(mensaje)

    assert evento.tipo == "herramienta"
    assert "registrar_paciente" in evento.contenido


async def test_el_bus_entrega_a_cada_suscriptor():
    bus = BusEventos()
    corrida_id = uuid.uuid4()
    cola_a = bus.suscribir(corrida_id)
    cola_b = bus.suscribir(corrida_id)

    await bus.publicar(corrida_id, Evento(tipo="texto", contenido="hola"))

    assert (await cola_a.get()).contenido == "hola"
    assert (await cola_b.get()).contenido == "hola"


async def test_cerrar_el_bus_envia_el_centinela():
    bus = BusEventos()
    corrida_id = uuid.uuid4()
    cola = bus.suscribir(corrida_id)

    await bus.cerrar(corrida_id)

    assert await cola.get() is None


async def test_lanzar_una_corrida_devuelve_201_y_la_deja_en_curso(cliente, sesion, monkeypatch):
    async def no_ejecutar(*args, **kwargs):
        return None

    monkeypatch.setattr("app.api.corridas.ejecutar_corrida", no_ejecutar)

    respuesta = await cliente.post("/agentes/recolector/corridas")

    assert respuesta.status_code == 201
    cuerpo = respuesta.json()
    assert cuerpo["agente"] == "recolector"
    assert cuerpo["estado"] == "en_curso"
    assert await sesion.get(Corrida, uuid.UUID(cuerpo["id"])) is not None


async def test_agente_desconocido_devuelve_404(cliente):
    respuesta = await cliente.post("/agentes/inventado/corridas")

    assert respuesta.status_code == 404
    assert respuesta.json()["error"] == "agente_desconocido"


async def test_los_eventos_persistidos_se_reproducen_al_conectarse(cliente, sesion):
    corrida = Corrida(agente="recolector", estado="terminada")
    sesion.add(corrida)
    await sesion.flush()
    sesion.add(
        EventoCorrida(
            corrida_id=corrida.id, orden=0, tipo="texto", contenido="Leyendo fuentes."
        )
    )
    await sesion.flush()

    async with cliente.stream("GET", f"/corridas/{corrida.id}/eventos") as respuesta:
        assert respuesta.status_code == 200
        cuerpo = ""
        async for fragmento in respuesta.aiter_text():
            cuerpo += fragmento
            if "fin" in cuerpo:
                break

    assert "Leyendo fuentes." in cuerpo
    # Una corrida ya terminada no tiene nada en vivo que seguir: el endpoint no
    # debe suscribirse al bus por ella. De lo contrario, cada consulta a una
    # corrida vieja deja una entrada huerfana permanente (el proceso es un
    # unico worker de larga vida).
    assert corrida.id not in bus._colas


def test_desuscribir_al_ultimo_suscriptor_libera_la_entrada_del_bus():
    bus_local = BusEventos()
    corrida_id = uuid.uuid4()
    cola = bus_local.suscribir(corrida_id)

    bus_local.desuscribir(corrida_id, cola)

    assert corrida_id not in bus_local._colas


async def test_los_eventos_confirmados_son_visibles_desde_otra_conexion(
    engine_pruebas, monkeypatch
):
    """El fix critico: `ejecutar_corrida` debe confirmar cada evento, no solo
    volcarlo (`flush`), porque el stream SSE lo relee desde otra conexion
    (la sesion del request). Bajo READ COMMITTED, una fila volcada pero no
    confirmada es invisible fuera de la transaccion que la escribio.

    Se usa `engine_pruebas` directamente (no la fixture `sesion`, que ata todo
    a una unica conexion/transaccion compartida y por eso no puede detectar
    este problema) para tener dos sesiones respaldadas por conexiones reales
    distintas, como ocurre en produccion entre el worker de la corrida y el
    request que sirve el stream.
    """
    from app.corridas import servicio

    factory = async_sessionmaker(engine_pruebas, expire_on_commit=False)

    async with factory() as escritura:
        corrida = Corrida(agente="recolector", estado="en_curso")
        escritura.add(corrida)
        await escritura.commit()
        corrida_id = corrida.id

    primer_evento_persistido = asyncio.Event()
    seguir = asyncio.Event()

    async def query_falso(*, prompt, options):
        from claude_agent_sdk import AssistantMessage, TextBlock

        yield AssistantMessage(
            content=[TextBlock(text="Leyendo fuentes.")], model="claude-test"
        )
        primer_evento_persistido.set()
        await seguir.wait()

    monkeypatch.setattr(servicio, "query", query_falso)

    tarea = asyncio.create_task(
        servicio.ejecutar_corrida(corrida_id, "recolector", factory)
    )
    try:
        await asyncio.wait_for(primer_evento_persistido.wait(), timeout=5)

        # Sesion nueva, conexion nueva: exactamente lo que hace el endpoint de
        # eventos al atender un request de reconexion.
        async with factory() as lectura:
            historicos = await servicio.eventos_persistidos(lectura, corrida_id)

        assert [e.contenido for e in historicos] == ["Leyendo fuentes."]
    finally:
        seguir.set()
        await asyncio.wait_for(tarea, timeout=5)
        async with factory() as limpieza:
            await limpieza.execute(
                sa.delete(EventoCorrida).where(EventoCorrida.corrida_id == corrida_id)
            )
            await limpieza.execute(sa.delete(Corrida).where(Corrida.id == corrida_id))
            await limpieza.commit()


async def test_continuar_una_corrida_en_curso_devuelve_409(cliente, sesion):
    corrida = Corrida(agente="recolector", estado="en_curso")
    sesion.add(corrida)
    await sesion.flush()

    respuesta = await cliente.post(
        f"/corridas/{corrida.id}/continuar", json={"instruccion": "Profundiza."}
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["error"] == "corrida_en_curso"


async def test_continuar_sin_session_id_devuelve_409(cliente, sesion):
    corrida = Corrida(agente="recolector", estado="terminada", session_id=None)
    sesion.add(corrida)
    await sesion.flush()

    respuesta = await cliente.post(
        f"/corridas/{corrida.id}/continuar", json={"instruccion": "Profundiza."}
    )

    assert respuesta.status_code == 409
    assert respuesta.json()["error"] == "sin_sesion_reanudable"


async def test_continuar_crea_una_corrida_nueva_con_la_misma_sesion(
    cliente, sesion, monkeypatch
):
    llamadas = {}

    async def espia(corrida_id, agente, factory, prompt=None, resume=None):
        llamadas["resume"] = resume
        llamadas["prompt"] = prompt

    monkeypatch.setattr("app.api.corridas.ejecutar_corrida", espia)

    anterior = Corrida(agente="contralor", estado="terminada", session_id="ses-123")
    sesion.add(anterior)
    await sesion.flush()

    respuesta = await cliente.post(
        f"/corridas/{anterior.id}/continuar",
        json={"instruccion": "Revisa tambien los ambar."},
    )

    assert respuesta.status_code == 201
    cuerpo = respuesta.json()
    assert cuerpo["id"] != str(anterior.id)
    assert cuerpo["agente"] == "contralor"


async def test_el_evento_fin_de_una_corrida_fallida_es_json_valido(
    engine_pruebas, monkeypatch
):
    from app.corridas import servicio

    factory = async_sessionmaker(engine_pruebas, expire_on_commit=False)

    async with factory() as escritura:
        corrida = Corrida(agente="recolector", estado="en_curso")
        escritura.add(corrida)
        await escritura.commit()
        corrida_id = corrida.id

    mensaje_con_comillas = 'fallo leyendo "SOME.xlsx": ruta invalida \\ mal escapada'

    async def query_falso(*, prompt, options):
        raise RuntimeError(mensaje_con_comillas)
        yield  # pragma: no cover — hace de esto un generador asincronico

    monkeypatch.setattr(servicio, "query", query_falso)

    try:
        await servicio.ejecutar_corrida(corrida_id, "recolector", factory)

        async with factory() as lectura:
            historicos = await servicio.eventos_persistidos(lectura, corrida_id)
            eventos_fin = [e for e in historicos if e.tipo == "fin"]
            assert len(eventos_fin) == 1

            cuerpo = json.loads(eventos_fin[0].contenido)  # no debe reventar
            assert cuerpo["estado"] == "fallida"
            assert "SOME.xlsx" in cuerpo["error"]

            corrida_final = await lectura.get(Corrida, corrida_id)
            assert corrida_final.estado == "fallida"
            assert "SOME.xlsx" in corrida_final.error
    finally:
        async with factory() as limpieza:
            await limpieza.execute(
                sa.delete(EventoCorrida).where(EventoCorrida.corrida_id == corrida_id)
            )
            await limpieza.execute(sa.delete(Corrida).where(Corrida.id == corrida_id))
            await limpieza.commit()
