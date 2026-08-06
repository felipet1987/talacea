"""Segunda barrera de seguridad sobre las herramientas built-in del SDK.

El agente propone; esta funcion decide. Confina las lecturas a la carpeta de
fuentes, prohibe toda escritura y deniega Bash sin excepcion.

Bash quedo fuera por completo: un allowlist de ejecutables mas un chequeo de
argumentos reimplementa la semantica de una linea de comandos —expansion de
`~`, formas cortas y largas de opcion, `--flag=valor`, globbing, la gramatica
propia de cada utilidad— y cada intento de cubrir un caso destapaba otro
(`head ~/.ssh/id_rsa` se resolvia como ruta relativa dentro de la carpeta
porque Python no expande `~`; `--output=/tmp/x` y `-w/etc` se colaban porque
el chequeo eximia cualquier token que empezara con `-`, ruta incluida). Esa
clase de fuga no se agota parcheando el analizador; se elimina quitando el
interprete de comandos de la superficie. El Recolector lee PDFs con `Read`,
que los soporta de forma nativa.
"""

from pathlib import Path

from claude_agent_sdk.types import (
    PermissionResultAllow,
    PermissionResultDeny,
    ToolPermissionContext,
)

HERRAMIENTAS_DE_LECTURA = {"Read", "Glob", "Grep"}
HERRAMIENTAS_DE_ESCRITURA = {"Write", "Edit", "MultiEdit", "NotebookEdit"}


def crear_guardia_fuentes(carpeta: Path):
    """Devuelve un `can_use_tool` que confina al agente a `carpeta`."""
    raiz = Path(carpeta).resolve()

    def _dentro(valor: str | None) -> bool:
        if not valor:
            return False
        try:
            destino = Path(valor).resolve()
        except OSError:
            return False
        return destino == raiz or raiz in destino.parents

    async def guardia(
        nombre: str, entrada: dict, contexto: ToolPermissionContext | None
    ) -> PermissionResultAllow | PermissionResultDeny:
        if nombre == "Bash":
            return PermissionResultDeny(
                message=(
                    "El Recolector no ejecuta comandos; usa la herramienta Read para "
                    "leer los archivos de la carpeta de fuentes, incluidos los PDF."
                )
            )

        if nombre in HERRAMIENTAS_DE_ESCRITURA:
            return PermissionResultDeny(
                message="El Recolector no escribe en disco; usa sus herramientas propias."
            )

        if nombre in HERRAMIENTAS_DE_LECTURA:
            ruta = entrada.get("file_path") or entrada.get("path") or entrada.get("pattern")
            if not _dentro(ruta):
                return PermissionResultDeny(
                    message=f"Ruta fuera de la carpeta de fuentes: {ruta}"
                )
            return PermissionResultAllow(updated_input=entrada)

        return PermissionResultAllow(updated_input=entrada)

    return guardia
