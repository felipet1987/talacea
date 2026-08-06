"""Identidad estable de una fuente, derivada de su nombre.

Vive aqui y no en `web` porque el slug lo genera quien crea la fuente. Dos
generadores del mismo identificador en dos lenguajes divergen en el primer
nombre con acento, y a partir de ahi los hitos apuntan a una fuente que no
existe.
"""

import re
import unicodedata

_NO_ALFANUMERICO = re.compile(r"[^A-Z0-9]+")


def slug_desde_nombre(nombre: str) -> str:
    """Mayusculas, sin acentos y con guion bajo en lugar de cada separador.

    Devuelve cadena vacia si el nombre no tiene ningun caracter util: quien
    llama decide si eso es un error, porque el dominio no sabe de que fuente
    venia.
    """
    sin_acentos = unicodedata.normalize("NFD", nombre)
    sin_acentos = "".join(c for c in sin_acentos if unicodedata.category(c) != "Mn")

    return _NO_ALFANUMERICO.sub("_", sin_acentos.upper()).strip("_")
