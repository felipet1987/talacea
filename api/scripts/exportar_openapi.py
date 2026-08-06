"""Exporta el contrato OpenAPI a docs/openapi.json.

Ese archivo es la fuente de verdad para tipar el cliente de web/. Se versiona,
de modo que cualquier cambio de contrato aparezca en el diff.
"""

import json
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
# Al ejecutar este archivo directamente (no con `-m`), Python antepone a
# sys.path el directorio del script (scripts/) en vez de la raiz del
# proyecto, y `app` no se puede importar. Se agrega la raiz a mano.
sys.path.insert(0, str(RAIZ))

from app.main import crear_app

DESTINO = RAIZ / "docs" / "openapi.json"


def main() -> None:
    esquema = crear_app().openapi()
    DESTINO.parent.mkdir(parents=True, exist_ok=True)
    # `sort_keys` y el salto final mantienen el diff estable entre corridas:
    # sin eso cada exportacion reordena claves y el archivo parece cambiado.
    DESTINO.write_text(
        json.dumps(esquema, indent=2, ensure_ascii=False, sort_keys=True) + "\n"
    )
    print(f"Contrato escrito en {DESTINO}")


if __name__ == "__main__":
    main()
