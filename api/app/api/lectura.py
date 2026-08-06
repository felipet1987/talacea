"""Endpoints de lectura. Replican el contrato del prototipo de web/."""

import uuid
from collections import defaultdict
from datetime import UTC, date
from datetime import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.esquemas import (
    CoberturaSalida,
    EpisodioFicha,
    EpisodioSalida,
    EstadoGesSalida,
    Ficha,
    FuenteSalida,
    IncidenciaSalida,
    ItemCola,
    Listas,
    Metricas,
    PacienteSalida,
    PropuestaSalida,
    ResumenEspecialidad,
    Riesgo,
)
from app.api.metricas import calcular_metricas
from app.db import repos
from app.db.modelos import Episodio
from app.db.sesion import obtener_sesion
from app.dominio.riesgo import clasificar_riesgo, dias_espera, estado_ges
from app.dominio.trazabilidad import cobertura_fuentes

router = APIRouter(tags=["lectura"])

#: Estado de ruta que saca al episodio de la lista de espera.
ESTADO_CERRADO = "egresado"


def hoy() -> date:
    """Fecha actual. Aislada aqui para poder sustituirla en pruebas."""
    return dt.now(UTC).date()


def _a_salida(episodio: Episodio, dia: date) -> EpisodioSalida:
    ges = estado_ges(episodio, dia)
    return EpisodioSalida(
        id=episodio.id,
        paciente=PacienteSalida.model_validate(episodio.paciente),
        especialidad=episodio.especialidad,
        establecimiento=episodio.establecimiento,
        fecha_ingreso=episodio.fecha_ingreso,
        fecha_ultimo_movimiento=episodio.fecha_ultimo_movimiento,
        es_ges=episodio.es_ges,
        plazo_ges_dias=episodio.plazo_ges_dias,
        dias_espera=dias_espera(episodio, dia),
        dias_sin_movimiento=(dia - episodio.fecha_ultimo_movimiento).days,
        riesgo=clasificar_riesgo(episodio, dia),
        ges=EstadoGesSalida(
            aplica=ges.aplica,
            dia_actual=ges.dia_actual,
            plazo=ges.plazo,
            vencido=ges.vencido,
        ),
        estado_ruta=episodio.estado_ruta,
        cerrado=episodio.estado_ruta == ESTADO_CERRADO,
    )


@router.get("/pacientes", response_model=list[EpisodioSalida])
async def listar_pacientes(sesion: AsyncSession = Depends(obtener_sesion)):
    dia = hoy()
    return [_a_salida(e, dia) for e in await repos.listar_episodios(sesion)]


@router.get("/pacientes/{paciente_id}", response_model=Ficha)
async def ficha_paciente(
    paciente_id: uuid.UUID, sesion: AsyncSession = Depends(obtener_sesion)
):
    paciente = await repos.obtener_paciente(sesion, paciente_id)
    if paciente is None:
        raise HTTPException(
            status_code=404,
            detail={"error": "paciente_no_encontrado", "detalle": str(paciente_id)},
        )

    dia = hoy()
    episodios = await repos.listar_episodios(sesion, paciente_id=paciente_id)
    ids = [e.id for e in episodios]
    hitos = await repos.listar_hitos_por_episodios(sesion, ids)
    propuestas = await repos.listar_propuestas_por_episodios(sesion, ids)

    # La cobertura va por episodio y no agregada por paciente: juntar los hitos
    # de trayectorias clinicas distintas produce inconsistencias que no existen.
    return Ficha(
        paciente=PacienteSalida.model_validate(paciente),
        episodios=[
            EpisodioFicha(
                **_a_salida(e, dia).model_dump(),
                cobertura=[
                    CoberturaSalida(
                        tipo=c.tipo,
                        fecha=c.fecha,
                        fuentes=sorted(c.fuentes),
                        inconsistente=c.inconsistente,
                        observacion=c.observacion,
                    )
                    for c in cobertura_fuentes(hitos[e.id])
                ],
                propuestas=[PropuestaSalida.model_validate(p) for p in propuestas[e.id]],
            )
            for e in episodios
        ],
    )


@router.get("/listas", response_model=Listas)
async def listas(
    especialidad: str | None = None, sesion: AsyncSession = Depends(obtener_sesion)
):
    dia = hoy()
    todas = [_a_salida(e, dia) for e in await repos.listar_episodios(sesion)]

    # El resumen se calcula sobre todas las especialidades y no sobre el
    # filtro: el indice lateral debe seguir mostrando el resto aunque haya una
    # seleccionada.
    especialidades = [
        ResumenEspecialidad(
            nombre=nombre,
            en_espera=sum(1 for s in grupo if not s.cerrado),
            cerrados=sum(1 for s in grupo if s.cerrado),
            rojos=sum(1 for s in grupo if s.riesgo == "rojo"),
        )
        for nombre, grupo in _por_especialidad(todas)
    ]

    items = [s for s in todas if especialidad is None or s.especialidad == especialidad]
    return Listas(especialidades=especialidades, items=items)


def _por_especialidad(
    salidas: list[EpisodioSalida],
) -> list[tuple[str, list[EpisodioSalida]]]:
    """Agrupa por especialidad, en orden alfabetico."""
    grupos: dict[str, list[EpisodioSalida]] = defaultdict(list)
    for salida in salidas:
        grupos[salida.especialidad].append(salida)
    return sorted(grupos.items())


@router.get("/cola", response_model=list[ItemCola])
async def cola(
    riesgo: Riesgo | None = Query(default=None),
    sesion: AsyncSession = Depends(obtener_sesion),
):
    """Cola de trabajo: solo lo que espera resolucion humana.

    El catalogo completo esta en `/listas`. Mezclar ambos deja la cola llena de
    casos sobre los que no hay nada que decidir.
    """
    dia = hoy()
    salidas = [_a_salida(e, dia) for e in await repos.listar_episodios(sesion)]
    if riesgo is not None:
        salidas = [s for s in salidas if s.riesgo == riesgo]

    pendientes = await repos.listar_propuestas_por_episodios(
        sesion, (s.id for s in salidas), estado="pendiente"
    )
    return [
        ItemCola(
            episodio=salida,
            propuestas=[PropuestaSalida.model_validate(p) for p in pendientes[salida.id]],
        )
        for salida in salidas
        if pendientes.get(salida.id)
    ]


@router.get("/metricas", response_model=Metricas)
async def metricas(sesion: AsyncSession = Depends(obtener_sesion)):
    dia = hoy()
    episodios = await repos.listar_episodios(sesion)
    salidas = [_a_salida(e, dia) for e in episodios]
    hitos = await repos.listar_hitos_por_episodios(sesion, (e.id for e in episodios))
    pendientes = await repos.listar_propuestas(sesion, estado="pendiente")

    return calcular_metricas(salidas, hitos, len(pendientes))


@router.get("/propuestas", response_model=list[PropuestaSalida])
async def propuestas(
    estado: str | None = None, sesion: AsyncSession = Depends(obtener_sesion)
):
    """Propuestas, de la mas reciente a la mas antigua.

    Es el orden del registro de auditoria: lo ultimo resuelto es lo primero que
    interesa mirar.
    """
    return await repos.listar_propuestas(sesion, estado=estado)


@router.get("/fuentes", response_model=list[FuenteSalida])
async def fuentes(sesion: AsyncSession = Depends(obtener_sesion)):
    return await repos.listar_fuentes(sesion)


@router.get("/incidencias", response_model=list[IncidenciaSalida])
async def incidencias(
    estado: str | None = None,
    fuente_id: uuid.UUID | None = Query(default=None, alias="fuenteId"),
    sesion: AsyncSession = Depends(obtener_sesion),
):
    return await repos.listar_incidencias(sesion, estado=estado, fuente_id=fuente_id)
