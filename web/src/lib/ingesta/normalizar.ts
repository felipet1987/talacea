/**
 * Normalizacion de una fila de la tabla maestra al modelo del dominio.
 *
 * Funcion pura sobre objetos planos: recibe datos, devuelve entidades, no toca
 * la base. El upsert vive en los repositorios, aparte.
 */
import type {
  EpisodioNormalizado,
  FilaInvalida,
  FilaMaestra,
  HitoNormalizado,
  Normalizado,
  PacienteNormalizado,
} from "./tipos";

/** Valor de `estado_revision` que significa que nadie la ha revisado todavia. */
const SIN_REVISAR = "PENDIENTE";

/**
 * Quita del final de la especialidad el nombre del establecimiento.
 *
 * `especialidad_destino` trae el establecimiento pegado al final. El sufijo se
 * recorta solo cuando coincide con `establecimiento_origen`: funciona en 494 de
 * las 500 filas y las otras 6 se guardan integras.
 *
 * Las variantes ortograficas no se unifican. Desde el dato no se puede saber si
 * 'Traumatología General' y 'Traumatologia general Minsal' son la misma
 * prestacion o servicios distintos; unificarlas exige un catalogo y es un
 * problema aparte.
 */
export function recortarEspecialidad(
  destino: string | null,
  establecimiento: string | null,
): string {
  let texto = (destino ?? "").trim();
  const sufijo = (establecimiento ?? "").trim();

  if (sufijo && texto.endsWith(sufijo)) {
    texto = texto.slice(0, -sufijo.length);
  }

  return texto.trim();
}

/** Codigo tal cual, sin traducir. El archivo no trae diccionario. */
function texto(valor: string | number | null): string | null {
  return valor === null ? null : String(valor);
}

/**
 * Convierte una fila de staging en entidades del dominio.
 *
 * Devuelve `FilaInvalida` en vez de lanzar: una carga que se cae entera por una
 * fila mala esconde las otras 499.
 */
export function normalizar(fila: FilaMaestra): Normalizado | FilaInvalida {
  const rut = (fila.rutPaciente ?? "").trim();
  if (!rut) {
    return { claveNatural: fila.claveNatural, motivo: "La fila no trae rut de paciente." };
  }

  if (fila.fechaIngresoLista === null) {
    return {
      claveNatural: fila.claveNatural,
      motivo: "La fila no trae fecha de ingreso a la lista.",
    };
  }

  // `claveNatural` no se valida: la columna es NOT NULL y el cargador es su
  // unico escritor, asi que una fila de staging siempre la trae.

  // Sin fecha de actualizacion, el ultimo movimiento conocido es el ingreso.
  // `||` y no `??`: el original usa el `or` de Python, que trata la cadena
  // vacia como ausente. `??` solo reacciona a null.
  const ultimoMovimiento = fila.fechaUltimaActualizacion || fila.fechaIngresoLista;
  if (ultimoMovimiento < fila.fechaIngresoLista) {
    return {
      claveNatural: fila.claveNatural,
      motivo: "La fecha de ultima actualizacion es anterior a la de ingreso a la lista.",
    };
  }

  // `||` y no `??`: el original usa el `or` de Python, que trata la cadena
  // vacia como ausente. `??` solo reacciona a null.
  const revisada = (fila.estadoRevision || SIN_REVISAR).trim().toUpperCase() !== SIN_REVISAR;
  const fuente = fila.origenDato || "SIN_ORIGEN";

  const hitos: HitoNormalizado[] = [
    {
      tipo: "derivacion",
      fecha: fila.fechaIngresoLista,
      fuente,
      observacion: "Fecha tomada de fecha_ingreso_lista",
    },
  ];
  if (revisada) {
    hitos.push({
      tipo: "priorizacion",
      fecha: ultimoMovimiento,
      fuente,
      observacion: `estado_revision: ${fila.estadoRevision}`,
    });
  }

  // Agendamiento, atencion y egreso quedan ausentes: la maestra no los reporta
  // y el vacio de trazabilidad es el hallazgo, no un defecto a rellenar con una
  // fecha inventada.

  const paciente: PacienteNormalizado = {
    rut,
    nombre: (fila.nombrePaciente ?? "").trim() || rut,
    edadRango: (fila.edadRango ?? "").trim(),
    prevision: texto(fila.prevision),
    telefono: fila.telefonoContacto,
    comuna: fila.comunaPaciente,
    region: fila.region,
    sexo: texto(fila.sexo),
  };

  const episodio: EpisodioNormalizado = {
    claveMaestra: fila.claveNatural,
    especialidad: recortarEspecialidad(fila.especialidadDestino, fila.establecimientoOrigen),
    establecimiento: (fila.establecimientoOrigen ?? "").trim(),
    fechaIngreso: fila.fechaIngresoLista,
    fechaUltimoMovimiento: ultimoMovimiento,
    esGes: (fila.ges ?? "").trim().toUpperCase() === "S",
    // La maestra no reporta plazo GES: no se inventa uno.
    plazoGesDias: null,
    estadoRuta: hitos[hitos.length - 1].tipo,
    codigoDiagnostico: fila.codigoDiagnostico,
    diagnostico: fila.diagnostico,
    sospechaDiag: fila.sospechaDiag,
    motivoResumen: fila.motivoResumen,
    prioridad: fila.prioridad,
    estadoRevision: fila.estadoRevision,
    origenDato: fila.origenDato,
    usuarioCreacion: fila.usuarioCreacion,
    fechaCreacionRegistro: fila.fechaCreacionRegistro,
    usuarioUltimaModificacion: fila.usuarioUltimaModificacion,
  };

  return { paciente, episodio, hitos };
}
