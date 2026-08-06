"""Resolucion humana de lo que proponen los agentes.

Editar no es una operacion aparte: es el mismo PATCH con `accion` distinta. La
accion original del agente nunca se sobreescribe, de modo que la auditoria
muestre que cambio una persona.
"""

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

import sqlalchemy as sa

from app.api.esquemas import (
    FuenteNueva,
    FuenteSalida,
    IncidenciaSalida,
    PropuestaSalida,
    ResolucionIncidencia,
    ResolucionPropuesta,
)
from app.db.modelos import Fuente, Incidencia, Propuesta
from app.dominio.slug import slug_desde_nombre
from app.db.sesion import obtener_sesion

router = APIRouter(tags=["decisiones"])


@router.patch("/propuestas/{propuesta_id}", response_model=PropuestaSalida)
async def resolver_propuesta(
    propuesta_id: uuid.UUID,
    resolucion: ResolucionPropuesta,
    sesion: AsyncSession = Depends(obtener_sesion),
):
    propuesta = await sesion.get(Propuesta, propuesta_id)
    if propuesta is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "propuesta_no_encontrada", "detalle": str(propuesta_id)},
        )
    if propuesta.estado != "pendiente":
        raise HTTPException(
            status_code=409,
            detail={
                "error": "propuesta_ya_resuelta",
                "detalle": f"estado actual: {propuesta.estado}",
            },
        )

    propuesta.estado = resolucion.estado
    propuesta.nota = resolucion.nota
    propuesta.resolutor = resolucion.resolutor
    propuesta.resuelta_en = datetime.now(timezone.utc)
    if resolucion.estado == "aprobada":
        propuesta.accion_aprobada = resolucion.accion or propuesta.accion_propuesta

    await sesion.flush()
    return PropuestaSalida.model_validate(propuesta, from_attributes=True)


@router.patch("/incidencias/{incidencia_id}", response_model=IncidenciaSalida)
async def resolver_incidencia(
    incidencia_id: uuid.UUID,
    resolucion: ResolucionIncidencia,
    sesion: AsyncSession = Depends(obtener_sesion),
):
    incidencia = await sesion.get(Incidencia, incidencia_id)
    if incidencia is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "incidencia_no_encontrada", "detalle": str(incidencia_id)},
        )

    if incidencia.estado != "abierta":
        raise HTTPException(
            status_code=409,
            detail={
                "error": "incidencia_ya_resuelta",
                "detalle": f"estado actual: {incidencia.estado}",
            },
        )

    incidencia.estado = resolucion.estado
    await sesion.flush()
    return IncidenciaSalida.model_validate(incidencia, from_attributes=True)


@router.post("/fuentes", response_model=FuenteSalida, status_code=201)
async def crear_fuente(
    cuerpo: FuenteNueva, sesion: AsyncSession = Depends(obtener_sesion)
):
    """Agrega una fuente al catalogo.

    Nace en ambar y sin lectura, que es la verdad: nadie ha leido de ella
    todavia. Darle salud verde diria que se leyo sin errores algo que no se ha
    leido.
    """
    slug = slug_desde_nombre(cuerpo.nombre)
    if not slug:
        raise HTTPException(
            status_code=400,
            detail={
                "error": "nombre_invalido",
                "detalle": "El nombre no produce ningun identificador.",
            },
        )

    # Se busca por slug y no por nombre: dos escrituras del mismo nombre con
    # distinto acento o espaciado son la misma fuente.
    existente = await sesion.scalar(sa.select(Fuente).where(Fuente.slug == slug))
    if existente is not None:
        raise HTTPException(
            status_code=409,
            detail={"error": "fuente_duplicada", "detalle": f"ya existe {slug}"},
        )

    fuente = Fuente(
        nombre=cuerpo.nombre,
        slug=slug,
        etiqueta=cuerpo.etiqueta,
        detalle=cuerpo.detalle,
        salud="ambar",
        ultima_lectura=None,
        registros_leidos=0,
    )
    sesion.add(fuente)
    await sesion.flush()
    return FuenteSalida.model_validate(fuente)
