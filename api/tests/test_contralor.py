import json
from datetime import date
from pathlib import Path

import sqlalchemy as sa

from app.agentes.contexto import ContextoCorrida, usar_contexto
from app.agentes.contralor import (
    NOMBRES_HERRAMIENTAS_CONTRALOR,
    listar_episodios_en_riesgo,
    opciones_contralor,
    proponer_accion,
)
from app.db.modelos import Corrida, Propuesta
from tests.fabricas import crear_episodio, crear_paciente


def texto(resultado: dict) -> str:
    return resultado["content"][0]["text"]


async def invocar(herramienta, args: dict):
    """Invoca una herramienta decorada con `@tool`.

    El decorador del SDK envuelve la funcion original en un `SdkMcpTool`
    (dataclass con atributo `handler`) en vez de devolverla tal cual, asi que
    hay que llamar a `.handler(args)` en vez de a la herramienta directamente.
    """
    return await herramienta.handler(args)


async def contexto_de_prueba(sesion) -> ContextoCorrida:
    corrida = Corrida(agente="contralor", estado="en_curso")
    sesion.add(corrida)
    await sesion.flush()
    return ContextoCorrida(sesion=sesion, corrida_id=corrida.id)


async def test_listar_episodios_en_riesgo_incluye_el_semaforo(sesion):
    paciente = await crear_paciente(sesion)
    await crear_episodio(
        sesion, paciente, es_ges=True, plazo_ges_dias=60, fecha_ingreso=date(2025, 1, 1)
    )
    ctx = await contexto_de_prueba(sesion)

    with usar_contexto(ctx):
        resultado = await invocar(listar_episodios_en_riesgo, {"riesgo": "rojo"})

    episodios = json.loads(texto(resultado))["episodios"]
    assert len(episodios) == 1
    assert episodios[0]["riesgo"] == "rojo"


async def test_proponer_accion_crea_una_propuesta_pendiente(sesion):
    paciente = await crear_paciente(sesion)
    episodio = await crear_episodio(sesion, paciente)
    ctx = await contexto_de_prueba(sesion)

    with usar_contexto(ctx):
        await invocar(
            proponer_accion,
            {
                "episodio_id": str(episodio.id),
                "motivo": "Lleva 324 dias sin agendamiento.",
                "accion": "Agendar en el primer cupo disponible.",
            },
        )

    propuesta = await sesion.scalar(sa.select(Propuesta))
    assert propuesta.estado == "pendiente"
    assert propuesta.accion_aprobada is None
    assert propuesta.corrida_id == ctx.corrida_id


async def test_el_contralor_no_expone_ninguna_herramienta_mutadora(tmp_path: Path):
    """Esta es la garantia del sistema: sin herramienta, no hay accion posible."""
    prohibidas = {
        "agendar",
        "escalar",
        "fusionar",
        "registrar_paciente",
        "registrar_episodio",
        "aprobar",
        "resolver",
        "eliminar",
        "actualizar",
    }
    expuestas = {n.rsplit("__", 1)[-1] for n in NOMBRES_HERRAMIENTAS_CONTRALOR}

    assert expuestas & prohibidas == set()
    assert expuestas == {"listar_episodios_en_riesgo", "ver_trazabilidad", "proponer_accion"}


def test_el_contralor_no_tiene_acceso_al_filesystem(tmp_path: Path):
    opciones = opciones_contralor(tmp_path)

    for herramienta in ("Read", "Write", "Edit", "Bash", "Glob", "Grep"):
        assert herramienta not in opciones.allowed_tools


def test_las_herramientas_permitidas_del_contralor_son_solo_las_suyas(tmp_path: Path):
    opciones = opciones_contralor(tmp_path)

    assert set(opciones.allowed_tools) == set(NOMBRES_HERRAMIENTAS_CONTRALOR)
