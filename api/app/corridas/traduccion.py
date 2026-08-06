"""Traduccion de los mensajes del SDK a eventos estables de la API.

El cliente no deberia conocer los tipos internos del SDK: si el SDK cambia sus
clases, este modulo absorbe el cambio y el contrato HTTP se mantiene.
"""

import json

from claude_agent_sdk import (
    AssistantMessage,
    ResultMessage,
    TextBlock,
    ToolUseBlock,
)

from app.corridas.bus import Evento


def traducir(mensaje: object) -> Evento | None:
    """Convierte un mensaje del SDK en un evento, o None si no interesa al cliente."""
    if isinstance(mensaje, AssistantMessage):
        textos = [b.text for b in mensaje.content if isinstance(b, TextBlock)]
        if textos:
            return Evento(tipo="texto", contenido="\n".join(textos))

        herramientas = [b.name for b in mensaje.content if isinstance(b, ToolUseBlock)]
        if herramientas:
            return Evento(tipo="herramienta", contenido=", ".join(herramientas))
        return None

    if isinstance(mensaje, ResultMessage):
        return Evento(
            tipo="fin",
            contenido=json.dumps(
                {
                    "estado": getattr(mensaje, "subtype", None),
                    "session_id": getattr(mensaje, "session_id", None),
                    "costo_usd": getattr(mensaje, "total_cost_usd", None),
                }
            ),
        )

    return None
