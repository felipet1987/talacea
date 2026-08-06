"""Lanzar corridas de agente y seguirlas en vivo."""

import asyncio
import json
import uuid
from collections.abc import AsyncIterator

import sqlalchemy as sa
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sse_starlette.sse import EventSourceResponse

from app.api.esquemas import CorridaSalida, Salida
from app.corridas.bus import bus
from app.corridas.servicio import AGENTES, ejecutar_corrida, eventos_persistidos
from app.db.modelos import Corrida
from app.db.sesion import obtener_sesion, session_factory_de_la_app

router = APIRouter(tags=["corridas"])


@router.post("/agentes/{agente}/corridas", response_model=CorridaSalida, status_code=201)
async def lanzar_corrida(
    agente: str,
    tareas: BackgroundTasks,
    sesion: AsyncSession = Depends(obtener_sesion),
):
    if agente not in AGENTES:
        raise HTTPException(
            status_code=404,
            detail={
                "error": "agente_desconocido",
                "detalle": f"agentes disponibles: {', '.join(AGENTES)}",
            },
        )

    corrida = Corrida(agente=agente, estado="en_curso")
    sesion.add(corrida)
    await sesion.flush()
    await sesion.commit()

    tareas.add_task(
        ejecutar_corrida, corrida.id, agente, session_factory_de_la_app()
    )
    return CorridaSalida.model_validate(corrida)


class InstruccionContinuacion(Salida):
    """Cuerpo de `POST /corridas/{id}/continuar`.

    Hereda de `Salida` como el resto de los cuerpos de entrada: es la base que
    aplica camelCase al JSON. El campo se llama igual en ambas convenciones, asi
    que hoy no cambia nada; heredarla evita que el primer campo compuesto que se
    agregue quede publicado en snake_case.
    """

    instruccion: str


@router.post(
    "/corridas/{corrida_id}/continuar", response_model=CorridaSalida, status_code=201
)
async def continuar_corrida(
    corrida_id: uuid.UUID,
    cuerpo: InstruccionContinuacion,
    tareas: BackgroundTasks,
    sesion: AsyncSession = Depends(obtener_sesion),
):
    """Reanuda la sesion del SDK de una corrida ya terminada.

    El `session_id` se conoce recien al final de la corrida original, asi que
    reanudar una corrida en curso no es posible.
    """
    anterior = await sesion.get(Corrida, corrida_id)
    if anterior is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "corrida_no_encontrada", "detalle": str(corrida_id)},
        )
    if anterior.estado == "en_curso":
        raise HTTPException(
            status_code=409,
            detail={
                "error": "corrida_en_curso",
                "detalle": "El identificador de sesion solo existe al terminar la corrida.",
            },
        )
    if anterior.session_id is None:
        raise HTTPException(
            status_code=409,
            detail={
                "error": "sin_sesion_reanudable",
                "detalle": "La corrida no dejo un identificador de sesion.",
            },
        )

    nueva = Corrida(agente=anterior.agente, estado="en_curso")
    sesion.add(nueva)
    await sesion.flush()
    await sesion.commit()

    tareas.add_task(
        ejecutar_corrida,
        nueva.id,
        anterior.agente,
        session_factory_de_la_app(),
        cuerpo.instruccion,
        anterior.session_id,
    )
    return CorridaSalida.model_validate(nueva)


@router.get("/corridas", response_model=list[CorridaSalida])
async def listar_corridas(sesion: AsyncSession = Depends(obtener_sesion)):
    resultado = await sesion.scalars(
        sa.select(Corrida).order_by(Corrida.iniciada_en.desc())
    )
    return list(resultado)


@router.get("/corridas/{corrida_id}", response_model=CorridaSalida)
async def obtener_corrida(
    corrida_id: uuid.UUID, sesion: AsyncSession = Depends(obtener_sesion)
):
    corrida = await sesion.get(Corrida, corrida_id)
    if corrida is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "corrida_no_encontrada", "detalle": str(corrida_id)},
        )
    return CorridaSalida.model_validate(corrida)


@router.get("/corridas/{corrida_id}/eventos")
async def eventos(
    corrida_id: uuid.UUID, sesion: AsyncSession = Depends(obtener_sesion)
):
    """Stream SSE de la corrida.

    Primero reproduce los eventos ya persistidos y despues sigue en vivo, para
    que un cliente que se conecta tarde o se reconecta no pierda nada.
    """
    corrida = await sesion.get(Corrida, corrida_id)
    if corrida is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "corrida_no_encontrada", "detalle": str(corrida_id)},
        )

    # Sin await entre esta lectura y la suscripcion: si la corrida ya termino,
    # no hay nada en vivo que escuchar y no nos suscribimos -de lo contrario
    # cada consulta a una corrida vieja deja una cola huerfana en el bus para
    # siempre, porque el proceso es un unico worker de larga vida. Si en
    # cambio esta en curso, nos suscribimos ANTES de leer el historico: como
    # no hay ningun punto de suspension entre el chequeo de estado y la
    # suscripcion, es imposible que la corrida termine (y el bus se cierre)
    # en el hueco entre ambos, asi que nunca nos perdemos el centinela de
    # cierre ni quedamos escuchando una cola que nadie va a volver a tocar.
    ya_terminada = corrida.estado in {"terminada", "fallida"}
    cola = bus.suscribir(corrida_id) if not ya_terminada else None
    historicos = await eventos_persistidos(sesion, corrida_id)

    async def generar() -> AsyncIterator[dict]:
        try:
            ultimo_tipo = None
            for evento in historicos:
                ultimo_tipo = evento.tipo
                yield {"event": evento.tipo, "data": evento.contenido}

            if ya_terminada:
                if ultimo_tipo != "fin":
                    yield {
                        "event": "fin",
                        "data": json.dumps({"estado": corrida.estado}),
                    }
                return

            while True:
                evento = await cola.get()
                if evento is None:
                    break
                yield {"event": evento.tipo, "data": evento.contenido}
        except asyncio.CancelledError:
            raise
        finally:
            if cola is not None:
                bus.desuscribir(corrida_id, cola)

    return EventSourceResponse(generar())
