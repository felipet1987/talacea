"""Contralor: prioriza casos y propone acciones que una persona debe resolver.

Este agente no tiene ninguna herramienta que mute el estado clinico. Su unica
salida es una propuesta en estado `pendiente`. La garantia de que ningun agente
actua sin aprobacion humana vive aqui, en el conjunto de herramientas, no en el
prompt: un prompt se puede ignorar, una herramienta inexistente no se puede
llamar.
"""

import json
import uuid
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

from claude_agent_sdk import ClaudeAgentOptions, create_sdk_mcp_server, tool

from app.agentes.contexto import contexto_actual
from app.db import repos
from app.db.modelos import Propuesta
from app.dominio.riesgo import clasificar_riesgo, dias_espera, estado_ges
from app.dominio.trazabilidad import cobertura_fuentes

PROMPT_CONTRALOR = """\
Eres el Contralor de una plataforma de gestion de listas de espera de la red
asistencial chilena. Revisas los episodios ya normalizados y propones acciones.

Reglas:
- El semaforo (rojo, ambar, verde) ya viene calculado. No lo recalcules ni lo
  discutas: usalo para priorizar.
- Empieza por los episodios rojos. Para cada uno, revisa su trazabilidad antes
  de proponer algo.
- Tu unica salida es `proponer_accion`. No ejecutas nada: una persona aprueba,
  edita o rechaza cada propuesta.
- El motivo debe ser concreto y verificable —dias de espera, plazo GES, hitos
  faltantes o inconsistentes—, no una generalidad.
- No propongas dos veces lo mismo para el mismo episodio.
"""


def _ok(**datos: Any) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": json.dumps({"ok": True, **datos})}]}


def _error(mensaje: str) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": mensaje}], "is_error": True}


def _hoy() -> date:
    return datetime.now(timezone.utc).date()


@tool(
    "listar_episodios_en_riesgo",
    "Lista episodios con su semaforo ya calculado. Filtra por riesgo: rojo, ambar o verde.",
    {"riesgo": str},
)
async def listar_episodios_en_riesgo(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    dia = _hoy()
    filtro = args.get("riesgo")

    salida = []
    for episodio in await repos.listar_episodios(ctx.sesion):
        riesgo = clasificar_riesgo(episodio, dia)
        if filtro and riesgo != filtro:
            continue
        ges = estado_ges(episodio, dia)
        salida.append(
            {
                "episodio_id": str(episodio.id),
                "paciente": episodio.paciente.nombre,
                "especialidad": episodio.especialidad,
                "dias_espera": dias_espera(episodio, dia),
                "riesgo": riesgo,
                "es_ges": episodio.es_ges,
                "ges_vencido": ges.vencido,
                "plazo_ges_dias": ges.plazo,
            }
        )

    return _ok(episodios=salida)


@tool(
    "ver_trazabilidad",
    "Devuelve los hitos de un episodio, con que fuentes lo respaldan y si hay inconsistencias.",
    {"episodio_id": str},
)
async def ver_trazabilidad(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    try:
        episodio_id = uuid.UUID(args["episodio_id"])
    except ValueError:
        return _error(f"Identificador invalido: {args['episodio_id']}")

    hitos = await repos.listar_hitos(ctx.sesion, episodio_id)
    return _ok(
        cobertura=[
            {"tipo": c.tipo, "fuentes": sorted(c.fuentes), "inconsistente": c.inconsistente}
            for c in cobertura_fuentes(hitos)
        ]
    )


@tool(
    "proponer_accion",
    "Propone una accion para un episodio. Queda pendiente hasta que una persona la resuelva.",
    {"episodio_id": str, "motivo": str, "accion": str},
)
async def proponer_accion(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    try:
        episodio_id = uuid.UUID(args["episodio_id"])
    except ValueError:
        return _error(f"Identificador invalido: {args['episodio_id']}")

    propuesta = Propuesta(
        episodio_id=episodio_id,
        corrida_id=ctx.corrida_id,
        agente="contralor",
        motivo=args["motivo"],
        accion_propuesta=args["accion"],
        estado="pendiente",
    )
    ctx.sesion.add(propuesta)
    await ctx.sesion.flush()
    return _ok(propuesta_id=str(propuesta.id), estado="pendiente")


HERRAMIENTAS_CONTRALOR = [listar_episodios_en_riesgo, ver_trazabilidad, proponer_accion]

NOMBRES_HERRAMIENTAS_CONTRALOR = [
    "mcp__contralor__listar_episodios_en_riesgo",
    "mcp__contralor__ver_trazabilidad",
    "mcp__contralor__proponer_accion",
]


def servidor_contralor():
    return create_sdk_mcp_server(
        name="contralor", version="0.1.0", tools=HERRAMIENTAS_CONTRALOR
    )


def opciones_contralor(cwd: Path) -> ClaudeAgentOptions:
    return ClaudeAgentOptions(
        system_prompt=PROMPT_CONTRALOR,
        cwd=str(cwd),
        mcp_servers={"contralor": servidor_contralor()},
        # Sin herramientas de filesystem ni Bash: el Contralor solo consulta y propone.
        allowed_tools=list(NOMBRES_HERRAMIENTAS_CONTRALOR),
        permission_mode="default",
        max_turns=30,
    )
