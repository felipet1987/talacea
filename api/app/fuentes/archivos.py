"""Adaptador de fuente sobre una carpeta de archivos."""

import csv
import io
from collections.abc import Iterator
from pathlib import Path

from openpyxl import load_workbook
from pypdf import PdfReader

from app.fuentes.base import RegistroCrudo, SaludFuente

EXTENSIONES = {".csv", ".txt", ".md", ".xlsx", ".pdf"}


class FuenteArchivos:
    """Lee Excel de SOME, CSV, texto y PDFs escaneados de una carpeta."""

    def __init__(self, carpeta: Path, nombre: str = "archivos") -> None:
        self.carpeta = Path(carpeta)
        self.nombre = nombre
        self._leidos = 0
        self._hubo_lectura = False

    def leer(self) -> Iterator[RegistroCrudo]:
        self._leidos = 0
        self._hubo_lectura = True
        if not self.carpeta.is_dir():
            return

        for ruta in sorted(self.carpeta.rglob("*")):
            if not ruta.is_file() or ruta.suffix.lower() not in EXTENSIONES:
                continue
            contenido = self._extraer(ruta)
            if contenido is None:
                continue
            self._leidos += 1
            yield RegistroCrudo(fuente=self.nombre, ruta=str(ruta), contenido=contenido)

    def salud(self) -> SaludFuente:
        if not self.carpeta.is_dir():
            estado = "rojo"
        elif not self._hubo_lectura or self._leidos == 0:
            estado = "ambar"
        else:
            estado = "verde"
        return SaludFuente(
            nombre=self.nombre, salud=estado, registros_leidos=self._leidos
        )

    def _extraer(self, ruta: Path) -> str | None:
        """Convierte un archivo a texto plano. Devuelve None si no se puede leer."""
        try:
            match ruta.suffix.lower():
                case ".xlsx":
                    return self._desde_excel(ruta)
                case ".pdf":
                    return self._desde_pdf(ruta)
                case _:
                    return ruta.read_text(encoding="utf-8", errors="replace")
        except Exception:
            # Un archivo ilegible no detiene la ingesta: el agente lo vera
            # ausente y levantara la incidencia correspondiente.
            return None

    def _desde_excel(self, ruta: Path) -> str:
        libro = load_workbook(ruta, read_only=True, data_only=True)
        salida = io.StringIO()
        escritor = csv.writer(salida)
        for hoja in libro.worksheets:
            salida.write(f"# hoja: {hoja.title}\n")
            for fila in hoja.iter_rows(values_only=True):
                escritor.writerow(["" if v is None else v for v in fila])
        libro.close()
        return salida.getvalue()

    def _desde_pdf(self, ruta: Path) -> str:
        lector = PdfReader(str(ruta))
        return "\n".join(pagina.extract_text() or "" for pagina in lector.pages)
