/**
 * Escritura idempotente de las entidades que produce la normalizacion.
 *
 * Upsert por clave natural: correr la ingesta dos veces no duplica nada, que es
 * lo que permite re-normalizar cuando el mapeo cambie.
 */
import type { Conexion } from "@/lib/db/cliente";
import { episodio, hito, paciente } from "@/lib/db/esquema";
import type { EpisodioNormalizado, HitoNormalizado, PacienteNormalizado } from "./tipos";

/** Crea o actualiza un paciente identificado por su rut. */
export async function upsertPaciente(
  conexion: Conexion,
  datos: PacienteNormalizado,
): Promise<typeof paciente.$inferSelect> {
  const campos = {
    nombre: datos.nombre,
    edadRango: datos.edadRango,
    prevision: datos.prevision,
    telefono: datos.telefono,
    comuna: datos.comuna,
    region: datos.region,
    sexo: datos.sexo,
  };

  const [fila] = await conexion
    .insert(paciente)
    .values({ id: crypto.randomUUID(), rut: datos.rut, ...campos })
    .onConflictDoUpdate({ target: paciente.rut, set: campos })
    .returning();
  return fila;
}

/**
 * Crea o actualiza un episodio identificado por su clave maestra.
 *
 * La clave es la del staging y no incluye la especialidad recortada: si
 * dependiera de un campo derivado, cambiar el recorte del sufijo haria que el
 * upsert dejara de reconocer los episodios existentes y los duplicara.
 */
export async function upsertEpisodio(
  conexion: Conexion,
  datos: EpisodioNormalizado,
  pacienteId: string,
): Promise<typeof episodio.$inferSelect> {
  const campos = {
    pacienteId,
    especialidad: datos.especialidad,
    establecimiento: datos.establecimiento,
    fechaIngreso: datos.fechaIngreso,
    fechaUltimoMovimiento: datos.fechaUltimoMovimiento,
    esGes: datos.esGes,
    plazoGesDias: datos.plazoGesDias,
    estadoRuta: datos.estadoRuta,
    codigoDiagnostico: datos.codigoDiagnostico,
    diagnostico: datos.diagnostico,
    sospechaDiag: datos.sospechaDiag,
    motivoResumen: datos.motivoResumen,
    prioridad: datos.prioridad,
    estadoRevision: datos.estadoRevision,
    origenDato: datos.origenDato,
    usuarioCreacion: datos.usuarioCreacion,
    fechaCreacionRegistro: datos.fechaCreacionRegistro,
    usuarioUltimaModificacion: datos.usuarioUltimaModificacion,
  };

  const [fila] = await conexion
    .insert(episodio)
    .values({ id: crypto.randomUUID(), claveMaestra: datos.claveMaestra, ...campos })
    .onConflictDoUpdate({ target: episodio.claveMaestra, set: campos })
    .returning();
  return fila;
}

/**
 * Crea o actualiza un hito identificado por episodio, tipo y fuente.
 *
 * Dos fuentes que reportan el mismo tipo son dos hitos, no uno: esa es la forma
 * que permite derivar la inconsistencia comparando sus fechas.
 *
 * La fuente entra como id y no como slug: `datos.fuente` trae el slug que
 * produjo el normalizador, y la traduccion la hace la ingesta, que es quien
 * tiene el mapa del catalogo.
 */
export async function upsertHito(
  conexion: Conexion,
  datos: HitoNormalizado,
  episodioId: string,
  fuenteId: string,
): Promise<typeof hito.$inferSelect> {
  const campos = { fecha: datos.fecha, observacion: datos.observacion };

  const [fila] = await conexion
    .insert(hito)
    .values({
      id: crypto.randomUUID(),
      episodioId,
      tipo: datos.tipo,
      fuenteId,
      ...campos,
    })
    .onConflictDoUpdate({
      target: [hito.episodioId, hito.tipo, hito.fuenteId],
      set: campos,
    })
    .returning();
  return fila;
}
