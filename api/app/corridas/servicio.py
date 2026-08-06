"""Ejecucion de una corrida de agente de principio a fin."""

import json
import uuid
from datetime import datetime, timezone

import sqlalchemy as sa
from claude_agent_sdk import ClaudeAgentOptions, ResultMessage, query
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.agentes.contexto import ContextoCorrida, usar_contexto
from app.agentes.contralor import opciones_contralor
from app.agentes.recolector import opciones_recolector
from app.config import obtener_ajustes
from app.corridas.bus import Evento, bus
from app.corridas.traduccion import traducir
from app.db.modelos import Corrida, EventoCorrida

AGENTES = ("recolector", "contralor")

INSTRUCCION_RECOLECTOR = (
    "Lee todos los archivos de la carpeta de fuentes y registra lo que encuentres. "
    "Levanta una incidencia por cada registro que no puedas resolver."
)
INSTRUCCION_CONTRALOR = (
    "Revisa los episodios en riesgo y propone una accion por cada caso rojo que "
    "no tenga ya una propuesta pendiente."
)

INSTRUCCIONES = {
    "recolector": INSTRUCCION_RECOLECTOR,
    "contralor": INSTRUCCION_CONTRALOR,
}


def construir_opciones(agente: str, resume: str | None) -> ClaudeAgentOptions:
    ajustes = obtener_ajustes()
    if agente == "recolector":
        opciones = opciones_recolector(ajustes.carpeta_fuentes, ajustes.cwd_agentes)
    else:
        opciones = opciones_contralor(ajustes.cwd_agentes)

    if resume is not None:
        opciones.resume = resume
    return opciones


async def ejecutar_corrida(
    corrida_id: uuid.UUID,
    agente: str,
    session_factory: async_sessionmaker,
    prompt: str | None = None,
    resume: str | None = None,
) -> None:
    """Corre el agente, publica y persiste sus eventos, y cierra la corrida.

    Se ejecuta en segundo plano: no propaga excepciones, las registra en la fila
    de la corrida y las emite como evento `fin`.

    Decision deliberada sobre cuando confirmar: cada evento se confirma
    (`commit`) apenas se persiste, en vez de aplazar todo a un unico commit al
    final. La razon es doble:

    1. `eventos_persistidos` se consulta desde otra conexion (la sesion del
       request que atiende el stream SSE), y bajo READ COMMITTED una fila
       volcada con `flush()` pero no confirmada es invisible fuera de esta
       transaccion. Sin un commit por evento, un cliente que se reconecta a
       mitad de una corrida ve un historico vacio y pierde todo lo anterior.
    2. Confirmar sobre la marcha tambien confirma lo que las herramientas del
       agente ya escribieron en esta misma sesion (pacientes, episodios,
       incidencias) antes de que llegue el proximo mensaje. Esto es
       intencional: en trazabilidad clinica preferimos conservar lo ya
       recolectado -con una incidencia y la corrida marcada como `fallida`- a
       perderlo entero por un error en el ultimo archivo.
    """
    instruccion = prompt or INSTRUCCIONES[agente]
    orden = 0

    async with session_factory() as sesion:
        corrida = await sesion.get(Corrida, corrida_id)
        if corrida is None:
            return

        contexto = ContextoCorrida(sesion=sesion, corrida_id=corrida_id)
        try:
            with usar_contexto(contexto):
                async for mensaje in query(
                    prompt=instruccion, options=construir_opciones(agente, resume)
                ):
                    if isinstance(mensaje, ResultMessage):
                        corrida.session_id = getattr(mensaje, "session_id", None)
                        corrida.costo_usd = getattr(mensaje, "total_cost_usd", None)

                    evento = traducir(mensaje)
                    if evento is None:
                        continue

                    sesion.add(
                        EventoCorrida(
                            corrida_id=corrida_id,
                            orden=orden,
                            tipo=evento.tipo,
                            contenido=evento.contenido,
                        )
                    )
                    orden += 1
                    await sesion.commit()
                    await bus.publicar(corrida_id, evento)

            corrida.estado = "terminada"
        except Exception as exc:  # noqa: BLE001 — la corrida no debe tumbar el proceso
            corrida.estado = "fallida"
            corrida.error = f"{type(exc).__name__}: {exc}"
            fallo = Evento(
                tipo="fin",
                contenido=json.dumps({"estado": "fallida", "error": str(exc)}),
            )
            sesion.add(
                EventoCorrida(
                    corrida_id=corrida_id, orden=orden, tipo=fallo.tipo,
                    contenido=fallo.contenido,
                )
            )
            await sesion.commit()
            await bus.publicar(corrida_id, fallo)
        finally:
            corrida.terminada_en = datetime.now(timezone.utc)
            await sesion.commit()
            await bus.cerrar(corrida_id)


async def eventos_persistidos(sesion, corrida_id: uuid.UUID) -> list[EventoCorrida]:
    resultado = await sesion.scalars(
        sa.select(EventoCorrida)
        .where(EventoCorrida.corrida_id == corrida_id)
        .order_by(EventoCorrida.orden)
    )
    return list(resultado)
