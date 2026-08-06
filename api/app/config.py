"""Ajustes del backend, leidos desde variables de entorno."""

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Ajustes(BaseSettings):
    """Configuracion del proceso. Se lee una sola vez y se cachea."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # El puerto 5433 (no el 5432 por defecto de Postgres) es el que publica
    # docker-compose.yml, porque el 5432 del host lo ocupa otro proyecto.
    database_url: str = "postgresql+asyncpg://talacea:talacea@localhost:5433/talacea"
    test_database_url: str = (
        "postgresql+asyncpg://talacea:talacea@localhost:5433/talacea_test"
    )
    carpeta_fuentes: Path = Path("datos_muestra")
    # Directorio de trabajo fijo para el SDK. Determina donde quedan los
    # transcripts de sesion, por eso no puede variar entre corridas.
    cwd_agentes: Path = Path("datos_muestra")


@lru_cache
def obtener_ajustes() -> Ajustes:
    return Ajustes()
