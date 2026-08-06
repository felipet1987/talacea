"""Punto de entrada de la aplicacion."""

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import HTTPException, RequestValidationError
from fastapi.responses import JSONResponse

from app.api import corridas, decisiones, lectura


def crear_app() -> FastAPI:
    app = FastAPI(
        title="Talacea — backend de agentes",
        description="Recolector y Contralor sobre listas de espera de la red asistencial.",
        version="0.1.0",
    )

    @app.exception_handler(HTTPException)
    async def manejar_http(_: Request, exc: HTTPException) -> JSONResponse:
        """Uniforma los errores como {error, detalle}."""
        if isinstance(exc.detail, dict) and "error" in exc.detail:
            cuerpo = exc.detail
        else:
            cuerpo = {"error": "error_http", "detalle": exc.detail}
        return JSONResponse(status_code=exc.status_code, content=cuerpo)

    @app.exception_handler(RequestValidationError)
    async def manejar_validacion(_: Request, exc: RequestValidationError) -> JSONResponse:
        """Traduce los 422 de Pydantic al `400 parametro_invalido` del contrato.

        FastAPI responde 422 para query, path y body invalidos. El contrato
        distingue: un parametro mal formado es un error del cliente, y 400 es
        lo que un cliente sabe ramificar.
        """
        return JSONResponse(
            status_code=400,
            content={
                "error": "parametro_invalido",
                "detalle": jsonable_encoder(exc.errors()),
            },
        )

    @app.get("/salud", tags=["operacion"])
    async def salud() -> dict[str, str]:
        """Verificacion de vida del proceso."""
        return {"estado": "ok"}

    app.include_router(lectura.router)
    app.include_router(decisiones.router)
    app.include_router(corridas.router)
    return app


app = crear_app()
