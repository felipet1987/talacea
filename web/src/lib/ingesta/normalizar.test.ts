import { describe, expect, it } from "vitest";
import { normalizar, recortarEspecialidad } from "./normalizar";
import { esFilaInvalida, type FilaMaestra } from "./tipos";

/** Fila valida minima. Cada prueba cambia solo lo que le interesa. */
function fila(cambios: Partial<FilaMaestra> = {}): FilaMaestra {
  return {
    claveNatural: "ANON-0000001|2025-01-15|Traumatología",
    rutPaciente: "ANON-0000001",
    nombrePaciente: "Paciente Uno",
    telefonoContacto: "+56900000000",
    codigoDiagnostico: "M17",
    diagnostico: "Gonartrosis",
    sospechaDiag: null,
    motivoResumen: null,
    prioridad: "2",
    ges: "N",
    especialidadDestino: "Traumatología Hospital Base",
    estadoRevision: "PENDIENTE",
    fechaIngresoLista: "2025-01-15",
    fechaUltimaActualizacion: "2025-03-20",
    diasEnEspera: 64,
    alertaVencimiento: null,
    establecimientoOrigen: "Hospital Base",
    comunaPaciente: "Temuco",
    region: "Araucanía",
    sexo: 2,
    edadRango: "70-79",
    prevision: 1,
    origenDato: "SIGTE",
    usuarioCreacion: "some",
    fechaCreacionRegistro: "2025-01-15",
    usuarioUltimaModificacion: "some",
    ...cambios,
  };
}

describe("recortarEspecialidad", () => {
  it("quita del final el nombre del establecimiento", () => {
    expect(recortarEspecialidad("Traumatología Hospital Base", "Hospital Base")).toBe(
      "Traumatología",
    );
  });

  it("deja el texto integro cuando el sufijo no calza", () => {
    // Pasa en 6 de las 500 filas. Se guardan enteras antes que recortar mal.
    expect(recortarEspecialidad("Traumatología Minsal", "Hospital Base")).toBe(
      "Traumatología Minsal",
    );
  });

  it("no unifica variantes ortograficas", () => {
    // Desde el dato no se puede saber si son la misma prestacion o servicios
    // distintos; unificarlas exige un catalogo y es un problema aparte.
    expect(recortarEspecialidad("Traumatologia general", null)).not.toBe(
      recortarEspecialidad("Traumatología General", null),
    );
  });

  it("tolera nulos en cualquiera de los dos", () => {
    expect(recortarEspecialidad(null, null)).toBe("");
    expect(recortarEspecialidad("  Cardiología  ", null)).toBe("Cardiología");
  });
});

describe("normalizar, filas que no se pueden resolver", () => {
  it("rechaza la fila sin rut", () => {
    const resultado = normalizar(fila({ rutPaciente: null }));
    expect(esFilaInvalida(resultado)).toBe(true);
    expect((resultado as { motivo: string }).motivo).toMatch(/rut/i);
  });

  it("rechaza la fila sin fecha de ingreso", () => {
    const resultado = normalizar(fila({ fechaIngresoLista: null }));
    expect(esFilaInvalida(resultado)).toBe(true);
    expect((resultado as { motivo: string }).motivo).toMatch(/ingreso/i);
  });

  it("rechaza la actualizacion anterior al ingreso", () => {
    const resultado = normalizar(
      fila({ fechaIngresoLista: "2025-03-20", fechaUltimaActualizacion: "2025-01-15" }),
    );
    expect(esFilaInvalida(resultado)).toBe(true);
  });

  it("conserva la clave natural en la fila invalida, para poder rastrearla", () => {
    const resultado = normalizar(fila({ rutPaciente: "   " }));
    expect((resultado as { claveNatural: string }).claveNatural).toBe(
      "ANON-0000001|2025-01-15|Traumatología",
    );
  });
});

describe("normalizar, fila valida", () => {
  it("arma el paciente con los codigos sin traducir", () => {
    const resultado = normalizar(fila());
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");

    // El archivo no trae diccionario: una etiqueta inventada en una ficha
    // clinica es peor que un numero.
    expect(resultado.paciente).toEqual({
      rut: "ANON-0000001",
      nombre: "Paciente Uno",
      edadRango: "70-79",
      prevision: "1",
      telefono: "+56900000000",
      comuna: "Temuco",
      region: "Araucanía",
      sexo: "2",
    });
  });

  it("usa el rut como nombre cuando la fila no trae nombre", () => {
    const resultado = normalizar(fila({ nombrePaciente: null }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.paciente.nombre).toBe("ANON-0000001");
  });

  it("toma el ingreso como ultimo movimiento cuando no hay actualizacion", () => {
    const resultado = normalizar(fila({ fechaUltimaActualizacion: null }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.episodio.fechaUltimoMovimiento).toBe("2025-01-15");
  });

  it("marca GES solo con la S", () => {
    const conGes = normalizar(fila({ ges: "S" }));
    const sinGes = normalizar(fila({ ges: "N" }));
    if (esFilaInvalida(conGes) || esFilaInvalida(sinGes)) throw new Error("filas validas");
    expect(conGes.episodio.esGes).toBe(true);
    expect(sinGes.episodio.esGes).toBe(false);
    // La maestra no reporta el plazo: no se inventa uno.
    expect(conGes.episodio.plazoGesDias).toBeNull();
  });

  it("usa la clave del staging como clave maestra, no la especialidad recortada", () => {
    const resultado = normalizar(fila());
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    // Si dependiera de un campo derivado, cambiar el recorte del sufijo haria
    // que el upsert dejara de reconocer los episodios y los duplicara.
    expect(resultado.episodio.claveMaestra).toBe("ANON-0000001|2025-01-15|Traumatología");
  });

  it("deriva un solo hito de derivacion cuando la fila no fue revisada", () => {
    const resultado = normalizar(fila({ estadoRevision: "PENDIENTE" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.hitos).toEqual([
      {
        tipo: "derivacion",
        fecha: "2025-01-15",
        fuente: "SIGTE",
        observacion: "Fecha tomada de fecha_ingreso_lista",
      },
    ]);
    expect(resultado.episodio.estadoRuta).toBe("derivacion");
  });

  it("agrega el hito de priorizacion cuando la fila si fue revisada", () => {
    const resultado = normalizar(fila({ estadoRevision: "REVISADA" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.hitos).toHaveLength(2);
    expect(resultado.hitos[1]).toEqual({
      tipo: "priorizacion",
      fecha: "2025-03-20",
      fuente: "SIGTE",
      observacion: "estado_revision: REVISADA",
    });
    // El estado de la ruta es el ultimo hito conocido.
    expect(resultado.episodio.estadoRuta).toBe("priorizacion");
  });

  it("no inventa hitos de agendamiento, atencion ni egreso", () => {
    // La maestra no los reporta, y el vacio de trazabilidad es el hallazgo, no
    // un defecto a rellenar con una fecha inventada.
    const resultado = normalizar(fila({ estadoRevision: "REVISADA" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    const tipos = resultado.hitos.map((h) => h.tipo);
    expect(tipos).not.toContain("agendamiento");
    expect(tipos).not.toContain("atencion");
    expect(tipos).not.toContain("egreso");
  });

  it("atribuye los hitos a SIN_ORIGEN cuando la fila no trae origen", () => {
    const resultado = normalizar(fila({ origenDato: null }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.hitos[0].fuente).toBe("SIN_ORIGEN");
  });
});

describe("normalizar, la cadena vacia cuenta como ausente", () => {
  // El original usa el `or` de Python, que trata "" como ausente. Portarlo con
  // `??` en vez de `||` produce divergencias silenciosas: son estas tres.

  it("trata el origen vacio igual que el nulo", () => {
    const resultado = normalizar(fila({ origenDato: "" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.hitos[0].fuente).toBe("SIN_ORIGEN");
  });

  it("no fabrica un hito de priorizacion con el estado de revision vacio", () => {
    const resultado = normalizar(fila({ estadoRevision: "" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.hitos).toHaveLength(1);
    expect(resultado.episodio.estadoRuta).toBe("derivacion");
  });

  it("toma el ingreso como ultimo movimiento con la actualizacion vacia", () => {
    const resultado = normalizar(fila({ fechaUltimaActualizacion: "" }));
    if (esFilaInvalida(resultado)) throw new Error("se esperaba una fila valida");
    expect(resultado.episodio.fechaUltimoMovimiento).toBe("2025-01-15");
  });
});
