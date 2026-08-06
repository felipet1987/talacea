import json
import uuid
from pathlib import Path

import sqlalchemy as sa

from app.agentes.contexto import ContextoCorrida, usar_contexto
from app.agentes.permisos import crear_guardia_fuentes
from app.agentes.recolector import (
    levantar_incidencia,
    opciones_recolector,
    registrar_episodio,
    registrar_hito,
    registrar_paciente,
)
from app.db.modelos import Corrida, Episodio, Incidencia, Paciente


def texto(resultado: dict) -> str:
    return resultado["content"][0]["text"]


async def invocar(herramienta, args: dict):
    """Invoca una herramienta decorada con `@tool`.

    El decorador del SDK envuelve la funcion original en un `SdkMcpTool`
    (dataclass con atributo `handler`) en vez de devolverla tal cual, asi que
    hay que llamar a `.handler(args)` en vez de a la herramienta directamente.
    """
    return await herramienta.handler(args)


async def contexto_de_prueba(sesion) -> ContextoCorrida:
    corrida = Corrida(agente="recolector", estado="en_curso")
    sesion.add(corrida)
    await sesion.flush()
    return ContextoCorrida(sesion=sesion, corrida_id=corrida.id)


async def test_registrar_paciente_persiste_y_devuelve_el_id(sesion):
    ctx = await contexto_de_prueba(sesion)
    with usar_contexto(ctx):
        resultado = await invocar(
            registrar_paciente,
            {
                "nombre": "Rosa Millaray Coñuepan",
                "rut": "12.345.678-5",
                "edad_rango": "60-69",
                "prevision": "FONASA B",
            },
        )

    cuerpo = json.loads(texto(resultado))
    assert cuerpo["ok"] is True
    persistido = await sesion.scalar(sa.select(Paciente))
    assert str(persistido.id) == cuerpo["paciente_id"]


async def test_registrar_paciente_rechaza_un_rut_invalido(sesion):
    ctx = await contexto_de_prueba(sesion)
    with usar_contexto(ctx):
        resultado = await invocar(
            registrar_paciente,
            {"nombre": "X", "rut": "12.345.678-9", "edad_rango": "40-49", "prevision": "FONASA A"},
        )

    assert resultado.get("is_error") is True
    assert "digito verificador" in texto(resultado)
    assert await sesion.scalar(sa.select(sa.func.count()).select_from(Paciente)) == 0


async def test_registrar_episodio_asocia_la_corrida(sesion):
    ctx = await contexto_de_prueba(sesion)
    with usar_contexto(ctx):
        creado = json.loads(
            texto(
                await invocar(
                    registrar_paciente,
                    {
                        "nombre": "Rosa",
                        "rut": "12.345.678-5",
                        "edad_rango": "60-69",
                        "prevision": "FONASA B",
                    },
                )
            )
        )
        resultado = await invocar(
            registrar_episodio,
            {
                "paciente_id": creado["paciente_id"],
                "especialidad": "Traumatologia",
                "establecimiento": "Hospital Regional",
                "fecha_ingreso": "2025-09-15",
                "es_ges": True,
                "plazo_ges_dias": 60,
                "fecha_ultimo_movimiento": "2026-01-10",
            },
        )

    assert json.loads(texto(resultado))["ok"] is True
    episodio = await sesion.scalar(sa.select(Episodio))
    assert episodio.especialidad == "Traumatologia"


async def test_levantar_incidencia_queda_abierta_y_ligada_a_la_corrida(sesion):
    ctx = await contexto_de_prueba(sesion)
    with usar_contexto(ctx):
        await invocar(
            levantar_incidencia,
            {"fuente": "Excel SOME", "motivo": "Fecha ilegible en la fila 4."},
        )

    incidencia = await sesion.scalar(sa.select(Incidencia))
    assert incidencia.estado == "abierta"
    assert incidencia.corrida_id == ctx.corrida_id


async def test_registrar_hito_rechaza_un_episodio_inexistente(sesion):
    ctx = await contexto_de_prueba(sesion)
    with usar_contexto(ctx):
        resultado = await invocar(
            registrar_hito,
            {
                "episodio_id": str(uuid.uuid4()),
                "tipo": "control",
                "fecha": "2026-01-10",
                "fuente": "Excel SOME",
            },
        )

    assert resultado.get("is_error") is True
    assert "No existe el episodio" in texto(resultado)


async def test_la_guardia_permite_leer_dentro_de_la_carpeta(tmp_path: Path):
    archivo = tmp_path / "some.csv"
    archivo.write_text("a,b\n")
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Read", {"file_path": str(archivo)}, None)

    assert type(decision).__name__ == "PermissionResultAllow"


async def test_la_guardia_rechaza_leer_fuera_de_la_carpeta(tmp_path: Path):
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Read", {"file_path": "/etc/passwd"}, None)

    assert type(decision).__name__ == "PermissionResultDeny"


async def test_la_guardia_rechaza_toda_escritura(tmp_path: Path):
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Write", {"file_path": str(tmp_path / "x.txt")}, None)

    assert type(decision).__name__ == "PermissionResultDeny"


async def test_la_guardia_rechaza_cualquier_bash(tmp_path: Path):
    """Bash queda fuera por completo: no hay allowlist de ejecutables.

    Un analizador de argumentos no alcanza a cubrir la semantica completa de
    una linea de comandos (expansion de `~`, `--flag=valor`, globbing, la
    gramatica propia de cada utilidad), asi que la guardia deniega Bash sin
    excepcion, sea cual sea el comando.
    """
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Bash", {"command": "pdftotext informe.pdf -"}, None)

    assert type(decision).__name__ == "PermissionResultDeny"


async def test_la_guardia_rechaza_bash_trivial(tmp_path: Path):
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Bash", {"command": "ls"}, None)

    assert type(decision).__name__ == "PermissionResultDeny"


async def test_la_guardia_rechaza_bash_con_tilde_sin_expandir(tmp_path: Path):
    """Caso concreto que se escapo en la ronda anterior: `~` no es absoluta
    para Python, asi que un analizador de argumentos la trataba como ruta
    relativa dentro de la carpeta y la aprobaba, pero el shell si expande la
    tilde al ejecutar. Con Bash denegado sin excepcion, este caso tambien
    queda cubierto por la regla general; se deja el test explicito porque es
    el que motivo el cambio de diseño.
    """
    guardia = crear_guardia_fuentes(tmp_path)

    decision = await guardia("Bash", {"command": "head ~/.ssh/id_rsa"}, None)

    assert type(decision).__name__ == "PermissionResultDeny"


def test_las_opciones_del_recolector_no_permiten_escribir(tmp_path: Path):
    opciones = opciones_recolector(tmp_path, tmp_path)

    assert "Write" not in opciones.allowed_tools
    assert "Edit" not in opciones.allowed_tools
    assert "Bash" not in opciones.allowed_tools
    assert "Read" in opciones.allowed_tools
