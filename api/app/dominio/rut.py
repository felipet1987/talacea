"""Validacion y forma canonica del identificador de paciente."""

import re

_LIMPIEZA = re.compile(r"[.\-\s]")


def calcular_dv(cuerpo: str) -> str:
    """Digito verificador de un RUT chileno, por modulo 11."""
    suma = 0
    multiplicador = 2
    for digito in reversed(cuerpo):
        suma += int(digito) * multiplicador
        multiplicador = 2 if multiplicador == 7 else multiplicador + 1

    resto = 11 - (suma % 11)
    return {11: "0", 10: "K"}.get(resto, str(resto))


def validar_rut(rut: str) -> bool:
    """Indica si el RUT tiene un digito verificador correcto."""
    limpio = _LIMPIEZA.sub("", rut).upper()
    if len(limpio) < 2:
        return False

    cuerpo, verificador = limpio[:-1], limpio[-1]
    if not cuerpo.isdigit():
        return False

    return verificador == calcular_dv(cuerpo)


def canonizar(identificador: str) -> str:
    """Lleva un RUT chileno a la forma canonica `12345678-9`.

    Acepta cualquier forma de escritura de las fuentes —con puntos, sin guion,
    con la K en minuscula— y valida el digito verificador. Un RUT que no calza
    levanta `ValueError`, para que el llamador levante incidencia en vez de
    guardar un identificador que no existe.

    Un valor que **no es un RUT chileno** se devuelve tal cual. La tabla maestra
    entrega tokens anonimizados (`'ANON-0000001'`) que no tienen digito
    verificador que validar; rechazarlos haria fallar la ingesta entera, y la
    razon de la forma canonica —volver detectable un RUT mal capturado— no les
    aplica.
    """
    texto = identificador.strip()
    if not texto:
        raise ValueError("El identificador de paciente viene vacio.")

    limpio = _LIMPIEZA.sub("", texto).upper()
    cuerpo, verificador = limpio[:-1], limpio[-1]

    # Solo se canoniza lo que tiene forma de RUT: digitos y un verificador.
    if not cuerpo.isdigit() or verificador not in "0123456789K":
        return texto

    if verificador != calcular_dv(cuerpo):
        raise ValueError(f"digito verificador invalido: {identificador!r}")

    return f"{cuerpo}-{verificador}"
