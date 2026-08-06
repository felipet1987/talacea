"""Constructores de datos de prueba con valores por defecto sensatos."""

from datetime import date

from app.db.modelos import Episodio, Fuente, Incidencia, Paciente, Propuesta
from app.dominio.slug import slug_desde_nombre

HOY = date(2026, 8, 5)


async def crear_paciente(sesion, **kwargs) -> Paciente:
    datos = {
        "nombre": "Rosa Millaray Coñuepan",
        "rut": "12345678-5",
        "edad_rango": "60-69",
        "prevision": "FONASA B",
        "telefono": None,
        "comuna": None,
        "region": None,
        "sexo": None,
    } | kwargs
    paciente = Paciente(**datos)
    sesion.add(paciente)
    await sesion.flush()
    return paciente


async def crear_episodio(sesion, paciente: Paciente, **kwargs) -> Episodio:
    datos = {
        "paciente_id": paciente.id,
        "especialidad": "Traumatologia",
        "establecimiento": "Hospital Regional",
        "fecha_ingreso": date(2025, 9, 15),
        "es_ges": False,
        "plazo_ges_dias": None,
        "fecha_ultimo_movimiento": date(2026, 8, 1),
        "estado_ruta": "en_espera",
        "prioridad": None,
        "clave_maestra": None,
    } | kwargs
    episodio = Episodio(**datos)
    sesion.add(episodio)
    await sesion.flush()
    return episodio


async def crear_propuesta(sesion, episodio: Episodio, **kwargs) -> Propuesta:
    datos = {
        "episodio_id": episodio.id,
        "agente": "contralor",
        "motivo": "Lleva 324 dias sin agendamiento.",
        "accion_propuesta": "Agendar en el primer cupo de Traumatologia.",
        "estado": "pendiente",
    } | kwargs
    propuesta = Propuesta(**datos)
    sesion.add(propuesta)
    await sesion.flush()
    return propuesta


async def crear_fuente(sesion, **kwargs) -> Fuente:
    datos = {
        "nombre": "Excel SOME",
        "etiqueta": "Planilla de SOME",
        "detalle": "Carga diaria del equipo de admision.",
        "salud": "verde",
    } | kwargs
    # El slug se deriva del nombre si quien llama no lo fija, para que las
    # pruebas no tengan que repetir la regla en cada caso.
    datos.setdefault("slug", slug_desde_nombre(datos["nombre"]))
    fuente = Fuente(**datos)
    sesion.add(fuente)
    await sesion.flush()
    return fuente


async def crear_incidencia(sesion, fuente: Fuente, **kwargs) -> Incidencia:
    datos = {
        "fuente_id": fuente.id,
        "motivo": "RUT con digito verificador invalido en la fila 42.",
        "estado": "abierta",
    } | kwargs
    incidencia = Incidencia(**datos)
    sesion.add(incidencia)
    await sesion.flush()
    return incidencia
