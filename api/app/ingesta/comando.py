"""Comando `cargar-maestra`: carga el archivo y normaliza, en una transaccion."""

import argparse
import asyncio
from pathlib import Path

from app.db.sesion import session_factory_de_la_app
from app.ingesta.cargar import cargar_maestra
from app.ingesta.ejecutar import ingestar

RUTA_POR_DEFECTO = Path(__file__).resolve().parents[2].parent / "TABLA_MAESTRA_TIPO.sql"


async def _correr(ruta: Path) -> None:
    async with session_factory_de_la_app()() as sesion:
        async with sesion.begin():
            filas = await cargar_maestra(sesion, ruta)
            resumen = await ingestar(sesion)

    print(f"Staging: {filas} filas cargadas desde {ruta}")
    print(
        f"Ingesta: {resumen.normalizadas} normalizadas, {resumen.invalidas} invalidas, "
        f"{resumen.episodios} episodios, {resumen.hitos} hitos"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Carga la tabla maestra y la normaliza.")
    parser.add_argument("ruta", nargs="?", type=Path, default=RUTA_POR_DEFECTO)
    argumentos = parser.parse_args()

    if not argumentos.ruta.is_file():
        raise SystemExit(f"No se encuentra el archivo: {argumentos.ruta}")

    asyncio.run(_correr(argumentos.ruta))


if __name__ == "__main__":
    main()
