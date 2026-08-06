// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cerrarDb, db } from "@/lib/db/cliente";
import { episodio, fuente, hito, paciente } from "@/lib/db/esquema";
import { upsertEpisodio, upsertHito, upsertPaciente } from "./repos";
import type { EpisodioNormalizado, PacienteNormalizado } from "./tipos";

afterAll(cerrarDb);

function datosPaciente(cambios: Partial<PacienteNormalizado> = {}): PacienteNormalizado {
  return {
    rut: "ANON-0000001",
    nombre: "Paciente Uno",
    edadRango: "70-79",
    prevision: "1",
    telefono: null,
    comuna: null,
    region: null,
    sexo: "2",
    ...cambios,
  };
}

function datosEpisodio(cambios: Partial<EpisodioNormalizado> = {}): EpisodioNormalizado {
  return {
    claveMaestra: "ANON-0000001|2025-01-15|Traumatología",
    especialidad: "Traumatología",
    establecimiento: "Hospital Base",
    fechaIngreso: "2025-01-15",
    fechaUltimoMovimiento: "2025-03-20",
    esGes: false,
    plazoGesDias: null,
    estadoRuta: "derivacion",
    codigoDiagnostico: null,
    diagnostico: null,
    sospechaDiag: null,
    motivoResumen: null,
    prioridad: null,
    estadoRevision: null,
    origenDato: "SIGTE",
    usuarioCreacion: null,
    fechaCreacionRegistro: null,
    usuarioUltimaModificacion: null,
    ...cambios,
  };
}

beforeEach(async () => {
  // El orden importa: las claves foraneas obligan a borrar de la hoja al tronco.
  await db.delete(hito);
  await db.delete(episodio);
  await db.delete(paciente);
  await db.delete(fuente);
});

describe("upsertPaciente", () => {
  it("crea el paciente cuando el rut no existe", async () => {
    const creado = await upsertPaciente(db, datosPaciente());
    expect(creado.rut).toBe("ANON-0000001");
    expect(await db.select().from(paciente)).toHaveLength(1);
  });

  it("actualiza en vez de duplicar cuando el rut ya existe", async () => {
    const primero = await upsertPaciente(db, datosPaciente());
    const segundo = await upsertPaciente(db, datosPaciente({ nombre: "Nombre Corregido" }));

    expect(segundo.id).toBe(primero.id);
    const filas = await db.select().from(paciente);
    expect(filas).toHaveLength(1);
    expect(filas[0].nombre).toBe("Nombre Corregido");
  });
});

describe("upsertEpisodio", () => {
  it("identifica el episodio por su clave maestra", async () => {
    const p = await upsertPaciente(db, datosPaciente());
    const primero = await upsertEpisodio(db, datosEpisodio(), p.id);
    const segundo = await upsertEpisodio(
      db,
      datosEpisodio({ especialidad: "Traumatología General" }),
      p.id,
    );

    expect(segundo.id).toBe(primero.id);
    const filas = await db.select().from(episodio);
    expect(filas).toHaveLength(1);
    expect(filas[0].especialidad).toBe("Traumatología General");
  });
});

describe("upsertHito", () => {
  it("identifica el hito por episodio, tipo y fuente", async () => {
    const p = await upsertPaciente(db, datosPaciente());
    const e = await upsertEpisodio(db, datosEpisodio(), p.id);
    const idFuente = crypto.randomUUID();
    await db.insert(fuente).values({
      id: idFuente, nombre: "SIGTE", slug: "SIGTE", etiqueta: "SIGTE",
      detalle: "", salud: "ambar", registrosLeidos: 0, ultimaLectura: null,
    });

    const primero = await upsertHito(
      db, { tipo: "derivacion", fecha: "2025-01-15", fuente: "SIGTE", observacion: null },
      e.id, idFuente,
    );
    const segundo = await upsertHito(
      db, { tipo: "derivacion", fecha: "2025-02-01", fuente: "SIGTE", observacion: "corregido" },
      e.id, idFuente,
    );

    expect(segundo.id).toBe(primero.id);
    const filas = await db.select().from(hito);
    expect(filas).toHaveLength(1);
    expect(filas[0].fecha).toBe("2025-02-01");
  });

  it("dos fuentes que reportan el mismo tipo son dos hitos, no uno", async () => {
    // Esa es la forma que permite derivar la inconsistencia comparando fechas.
    const p = await upsertPaciente(db, datosPaciente());
    const e = await upsertEpisodio(db, datosEpisodio(), p.id);

    const ids: string[] = [];
    for (const slug of ["SIGTE", "UEH"]) {
      const id = crypto.randomUUID();
      ids.push(id);
      await db.insert(fuente).values({
        id, nombre: slug, slug, etiqueta: slug, detalle: "",
        salud: "ambar", registrosLeidos: 0, ultimaLectura: null,
      });
      await upsertHito(
        db, { tipo: "derivacion", fecha: "2025-01-15", fuente: slug, observacion: null },
        e.id, id,
      );
    }

    expect(await db.select().from(hito)).toHaveLength(2);
    expect(ids).toHaveLength(2);
  });
});

describe("idempotencia de la ingesta completa", () => {
  it("correr el upsert dos veces deja exactamente el mismo estado", async () => {
    // Es lo que permite re-normalizar cuando el mapeo cambie.
    for (let i = 0; i < 2; i++) {
      const p = await upsertPaciente(db, datosPaciente());
      await upsertEpisodio(db, datosEpisodio(), p.id);
    }
    expect(await db.select().from(paciente)).toHaveLength(1);
    expect(await db.select().from(episodio)).toHaveLength(1);
  });
});

it("el episodio queda ligado al paciente que le corresponde", async () => {
  const p = await upsertPaciente(db, datosPaciente());
  const e = await upsertEpisodio(db, datosEpisodio(), p.id);
  const [fila] = await db.select().from(episodio).where(eq(episodio.id, e.id));
  expect(fila.pacienteId).toBe(p.id);
});
