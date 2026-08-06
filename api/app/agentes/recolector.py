"""Recolector: lee la carpeta de fuentes y normaliza a pacientes y episodios.

El agente no escribe en la base de datos: llama estas herramientas, que validan
con codigo determinista antes de persistir. Cuando un dato no se puede resolver,
la herramienta devuelve error y el agente debe levantar una incidencia.
"""

import json
import uuid
from datetime import date
from pathlib import Path
from typing import Any

from claude_agent_sdk import ClaudeAgentOptions, create_sdk_mcp_server, tool

from app.agentes.contexto import contexto_actual
from app.agentes.permisos import crear_guardia_fuentes
from app.db.modelos import Episodio, Hito, Incidencia, Paciente
from app.dominio.rut import canonizar

PROMPT_RECOLECTOR = """\
Eres el Recolector de una plataforma de gestion de listas de espera de la red
asistencial chilena. Tu trabajo es leer los archivos de la carpeta de fuentes
—planillas de SOME, CSV y PDFs escaneados— y normalizarlos a pacientes,
episodios e hitos.

Reglas:
- Lee los archivos de la carpeta de fuentes con la herramienta Read, que
  soporta PDF de forma nativa ademas de texto plano y CSV. No tienes acceso a
  una linea de comandos: no intentes ejecutar programas para extraer texto.
- Registra cada paciente una sola vez. Si un RUT ya fue registrado en esta
  corrida, reutiliza su identificador en vez de volver a registrarlo.
- Nunca adivines. Si un RUT no calza, una fecha es ilegible o sospechas un
  duplicado, llama a `levantar_incidencia` con el motivo concreto y sigue con
  el resto de los registros. Un registro dudoso no debe entrar a la base.
- Al terminar, llama a `reportar_salud_fuente` una vez por fuente leida.
- No escribas archivos fuera de tus herramientas propias.
"""


def _ok(**datos: Any) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": json.dumps({"ok": True, **datos})}]}


def _error(mensaje: str) -> dict[str, Any]:
    return {"content": [{"type": "text", "text": mensaje}], "is_error": True}


async def _obtener_o_crear_fuente(sesion, nombre: str):
    """Busca la fuente por su slug y la crea si no existe.

    Se busca por slug y no por nombre: dos escrituras del mismo nombre con
    distinto acento o espaciado son la misma fuente, y crear una segunda
    dejaria los hitos repartidos entre dos filas que nadie sabria unir.
    """
    import sqlalchemy as sa

    from app.db.modelos import Fuente
    from app.dominio.slug import slug_desde_nombre

    slug = slug_desde_nombre(nombre)
    fuente = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == slug))
    if fuente is None:
        fuente = Fuente(nombre=nombre, slug=slug, etiqueta=nombre, detalle="")
        sesion.add(fuente)
        await sesion.flush()
    return fuente


@tool(
    "registrar_paciente",
    "Registra un paciente normalizado. El RUT se valida antes de persistir.",
    {"nombre": str, "rut": str, "edad_rango": str, "prevision": str},
)
async def registrar_paciente(args: dict[str, Any]) -> dict[str, Any]:
    # La validacion no puede quedar solo en el borde HTTP: el Recolector
    # escribe sin pasar por el.
    try:
        rut = canonizar(args["rut"])
    except ValueError as exc:
        return _error(
            f"{exc}. Levanta una incidencia en vez de registrarlo."
        )

    ctx = contexto_actual()
    paciente = Paciente(
        nombre=args["nombre"],
        rut=rut,
        edad_rango=args["edad_rango"],
        prevision=args["prevision"],
    )
    ctx.sesion.add(paciente)
    await ctx.sesion.flush()
    return _ok(paciente_id=str(paciente.id))


@tool(
    "registrar_episodio",
    "Registra un episodio de lista de espera asociado a un paciente ya registrado.",
    {
        "paciente_id": str,
        "especialidad": str,
        "establecimiento": str,
        "fecha_ingreso": str,
        "es_ges": bool,
        "plazo_ges_dias": int,
        "fecha_ultimo_movimiento": str,
    },
)
async def registrar_episodio(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    try:
        ingreso = date.fromisoformat(args["fecha_ingreso"])
        movimiento = date.fromisoformat(args["fecha_ultimo_movimiento"])
        paciente_id = uuid.UUID(args["paciente_id"])
    except ValueError as exc:
        return _error(f"Dato mal formado: {exc}. Levanta una incidencia.")

    if await ctx.sesion.get(Paciente, paciente_id) is None:
        return _error(f"No existe el paciente {paciente_id}.")

    episodio = Episodio(
        paciente_id=paciente_id,
        especialidad=args["especialidad"],
        establecimiento=args["establecimiento"],
        fecha_ingreso=ingreso,
        es_ges=args["es_ges"],
        plazo_ges_dias=args.get("plazo_ges_dias") or None,
        fecha_ultimo_movimiento=movimiento,
        estado_ruta="en_espera",
    )
    ctx.sesion.add(episodio)
    await ctx.sesion.flush()
    return _ok(episodio_id=str(episodio.id))


@tool(
    "registrar_hito",
    "Registra un hito de trazabilidad de un episodio, indicando de que fuente proviene.",
    {"episodio_id": str, "tipo": str, "fecha": str, "fuente": str},
)
async def registrar_hito(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    try:
        fecha = date.fromisoformat(args["fecha"])
        episodio_id = uuid.UUID(args["episodio_id"])
    except ValueError as exc:
        return _error(f"Dato mal formado: {exc}. Levanta una incidencia.")

    if await ctx.sesion.get(Episodio, episodio_id) is None:
        return _error(f"No existe el episodio {episodio_id}.")

    fuente = await _obtener_o_crear_fuente(ctx.sesion, args["fuente"])
    hito = Hito(
        episodio_id=episodio_id, tipo=args["tipo"], fecha=fecha, fuente_id=fuente.id
    )
    ctx.sesion.add(hito)
    await ctx.sesion.flush()
    return _ok(hito_id=str(hito.id))


@tool(
    "levantar_incidencia",
    "Deja constancia de un registro que no se pudo resolver y necesita revision humana.",
    {"fuente": str, "motivo": str},
)
async def levantar_incidencia(args: dict[str, Any]) -> dict[str, Any]:
    ctx = contexto_actual()
    fuente = await _obtener_o_crear_fuente(ctx.sesion, args["fuente"])

    incidencia = Incidencia(
        fuente_id=fuente.id,
        motivo=args["motivo"],
        estado="abierta",
        corrida_id=ctx.corrida_id,
    )
    ctx.sesion.add(incidencia)
    await ctx.sesion.flush()
    return _ok(incidencia_id=str(incidencia.id))


@tool(
    "reportar_salud_fuente",
    "Informa el estado de una fuente tras leerla: verde, ambar o rojo.",
    {"nombre": str, "salud": str, "registros_leidos": int},
)
async def reportar_salud_fuente(args: dict[str, Any]) -> dict[str, Any]:
    from datetime import datetime, timezone

    ctx = contexto_actual()
    fuente = await _obtener_o_crear_fuente(ctx.sesion, args["nombre"])

    fuente.salud = args["salud"]
    fuente.registros_leidos = args["registros_leidos"]
    fuente.ultima_lectura = datetime.now(timezone.utc)
    await ctx.sesion.flush()
    return _ok(fuente_id=str(fuente.id))


HERRAMIENTAS_RECOLECTOR = [
    registrar_paciente,
    registrar_episodio,
    registrar_hito,
    levantar_incidencia,
    reportar_salud_fuente,
]

NOMBRES_HERRAMIENTAS_RECOLECTOR = [
    "mcp__recolector__registrar_paciente",
    "mcp__recolector__registrar_episodio",
    "mcp__recolector__registrar_hito",
    "mcp__recolector__levantar_incidencia",
    "mcp__recolector__reportar_salud_fuente",
]


def servidor_recolector():
    return create_sdk_mcp_server(
        name="recolector", version="0.1.0", tools=HERRAMIENTAS_RECOLECTOR
    )


def opciones_recolector(carpeta: Path, cwd: Path) -> ClaudeAgentOptions:
    return ClaudeAgentOptions(
        system_prompt=PROMPT_RECOLECTOR,
        cwd=str(cwd),
        mcp_servers={"recolector": servidor_recolector()},
        allowed_tools=["Read", "Glob", "Grep", *NOMBRES_HERRAMIENTAS_RECOLECTOR],
        can_use_tool=crear_guardia_fuentes(carpeta),
        permission_mode="default",
        max_turns=40,
    )
