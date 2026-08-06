// @vitest-environment node
import { afterAll, describe, expect, it } from "vitest";
import { cerrarPool, columnasDe, indicesDe, referenciasDe } from "./introspeccion";

afterAll(cerrarPool);

describe("paciente", () => {
  it("tiene las columnas del backend Python, con sus tipos y nulabilidad", async () => {
    expect(await columnasDe("paciente")).toEqual([
      { nombre: "comuna", tipo: "character varying", nulable: true, largo: 100 },
      { nombre: "edad_rango", tipo: "character varying", nulable: false, largo: 20 },
      { nombre: "id", tipo: "uuid", nulable: false, largo: null },
      { nombre: "nombre", tipo: "character varying", nulable: false, largo: 200 },
      { nombre: "prevision", tipo: "character varying", nulable: true, largo: 50 },
      { nombre: "region", tipo: "character varying", nulable: true, largo: 100 },
      { nombre: "rut", tipo: "character varying", nulable: false, largo: 20 },
      { nombre: "sexo", tipo: "character varying", nulable: true, largo: 10 },
      { nombre: "telefono", tipo: "character varying", nulable: true, largo: 30 },
    ]);
  });

  it("indexa el rut de forma unica", async () => {
    const indices = await indicesDe("paciente");
    expect(indices.find((i) => i.nombre === "ix_paciente_rut")).toEqual({
      nombre: "ix_paciente_rut",
      esUnico: true,
    });
  });
});

describe("episodio", () => {
  it("indexa paciente_id, especialidad y prioridad sin exigir unicidad", async () => {
    const indices = await indicesDe("episodio");
    for (const nombre of [
      "ix_episodio_paciente_id",
      "ix_episodio_especialidad",
      "ix_episodio_prioridad",
    ]) {
      expect(indices.find((i) => i.nombre === nombre)).toEqual({ nombre, esUnico: false });
    }
  });

  it("indexa clave_maestra de forma unica", async () => {
    const indices = await indicesDe("episodio");
    expect(indices.find((i) => i.nombre === "ix_episodio_clave_maestra")).toEqual({
      nombre: "ix_episodio_clave_maestra",
      esUnico: true,
    });
  });

  it("deja opcionales los campos clinicos que la maestra no siempre trae", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("episodio")).map((c) => [c.nombre, c]),
    );
    expect(porNombre.plazo_ges_dias.nulable).toBe(true);
    expect(porNombre.diagnostico.nulable).toBe(true);
    expect(porNombre.clave_maestra.nulable).toBe(true);
    expect(porNombre.fecha_ingreso.nulable).toBe(false);
    expect(porNombre.es_ges.nulable).toBe(false);
  });

  it("referencia paciente.id desde paciente_id", async () => {
    expect(await referenciasDe("episodio")).toEqual([
      { columna: "paciente_id", tablaReferenciada: "paciente", columnaReferenciada: "id" },
    ]);
  });
});

describe("hito", () => {
  it("deja la fecha nulable: un hito ausente y uno pendiente no son lo mismo", async () => {
    const fecha = (await columnasDe("hito")).find((c) => c.nombre === "fecha");
    expect(fecha?.nulable).toBe(true);
  });

  it("hace unico el trio episodio, tipo y fuente", async () => {
    const indices = await indicesDe("hito");
    expect(indices.find((i) => i.nombre === "uq_hito_episodio_tipo_fuente")).toEqual({
      nombre: "uq_hito_episodio_tipo_fuente",
      esUnico: true,
    });
  });

  it("referencia episodio.id y fuente.id desde episodio_id y fuente_id", async () => {
    expect(await referenciasDe("hito")).toEqual(
      expect.arrayContaining([
        { columna: "episodio_id", tablaReferenciada: "episodio", columnaReferenciada: "id" },
        { columna: "fuente_id", tablaReferenciada: "fuente", columnaReferenciada: "id" },
      ]),
    );
  });
});

describe("fuente", () => {
  it("indexa el slug de forma unica", async () => {
    const indices = await indicesDe("fuente");
    expect(indices.find((i) => i.nombre === "ix_fuente_slug")).toEqual({
      nombre: "ix_fuente_slug",
      esUnico: true,
    });
  });

  it("hace unico el nombre", async () => {
    const indices = await indicesDe("fuente");
    expect(indices.find((i) => i.nombre === "fuente_nombre_key")).toEqual({
      nombre: "fuente_nombre_key",
      esUnico: true,
    });
  });
});

describe("corrida", () => {
  it("registra el identificador de sesion del SDK y el costo", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("corrida")).map((c) => [c.nombre, c]),
    );
    expect(porNombre.session_id).toEqual({
      nombre: "session_id",
      tipo: "character varying",
      nulable: true,
      largo: 100,
    });
    expect(porNombre.costo_usd.tipo).toBe("double precision");
    expect(porNombre.terminada_en.tipo).toBe("timestamp with time zone");
    expect(porNombre.iniciada_en.nulable).toBe(false);
  });

  it("indexa el agente sin exigir unicidad: un agente tiene muchas corridas", async () => {
    expect(await indicesDe("corrida")).toContainEqual({
      nombre: "ix_corrida_agente",
      esUnico: false,
    });
  });

  it("no referencia ninguna otra tabla", async () => {
    expect(await referenciasDe("corrida")).toEqual([]);
  });
});

describe("evento_corrida", () => {
  it("guarda orden y contenido no nulos: es el historico que reproduce el stream", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("evento_corrida")).map((c) => [c.nombre, c]),
    );
    expect(porNombre.orden.nulable).toBe(false);
    expect(porNombre.contenido.nulable).toBe(false);
    expect(porNombre.contenido.tipo).toBe("text");
  });

  it("indexa la corrida sin exigir unicidad: una corrida tiene muchos eventos", async () => {
    expect(await indicesDe("evento_corrida")).toContainEqual({
      nombre: "ix_evento_corrida_corrida_id",
      esUnico: false,
    });
  });

  it("referencia la corrida a la que pertenece", async () => {
    expect(await referenciasDe("evento_corrida")).toEqual([
      { columna: "corrida_id", tablaReferenciada: "corrida", columnaReferenciada: "id" },
    ]);
  });
});

describe("propuesta", () => {
  it("separa la accion propuesta de la aprobada, para que la auditoria muestre el cambio humano", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("propuesta")).map((c) => [c.nombre, c]),
    );
    expect(porNombre.accion_propuesta.nulable).toBe(false);
    expect(porNombre.accion_aprobada.nulable).toBe(true);
    expect(porNombre.resolutor.nulable).toBe(true);
    expect(porNombre.resuelta_en.nulable).toBe(true);
  });

  it("indexa episodio y estado, ninguno unico", async () => {
    const indices = await indicesDe("propuesta");
    expect(indices).toEqual(
      expect.arrayContaining([
        { nombre: "ix_propuesta_episodio_id", esUnico: false },
        { nombre: "ix_propuesta_estado", esUnico: false },
      ]),
    );
  });

  it("referencia el episodio y la corrida que la origino", async () => {
    expect(await referenciasDe("propuesta")).toEqual([
      { columna: "corrida_id", tablaReferenciada: "corrida", columnaReferenciada: "id" },
      { columna: "episodio_id", tablaReferenciada: "episodio", columnaReferenciada: "id" },
    ]);
  });
});

describe("incidencia", () => {
  it("deja opcionales el episodio y la corrida: una incidencia puede no tener episodio", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("incidencia")).map((c) => [c.nombre, c]),
    );
    expect(porNombre.fuente_id.nulable).toBe(false);
    expect(porNombre.episodio_id.nulable).toBe(true);
    expect(porNombre.corrida_id.nulable).toBe(true);
  });

  it("indexa fuente y estado, ninguno unico", async () => {
    const indices = await indicesDe("incidencia");
    expect(indices).toEqual(
      expect.arrayContaining([
        { nombre: "ix_incidencia_fuente_id", esUnico: false },
        { nombre: "ix_incidencia_estado", esUnico: false },
      ]),
    );
  });

  it("referencia la fuente, y opcionalmente el episodio y la corrida", async () => {
    expect(await referenciasDe("incidencia")).toEqual([
      { columna: "corrida_id", tablaReferenciada: "corrida", columnaReferenciada: "id" },
      { columna: "episodio_id", tablaReferenciada: "episodio", columnaReferenciada: "id" },
      { columna: "fuente_id", tablaReferenciada: "fuente", columnaReferenciada: "id" },
    ]);
  });
});

describe("tabla_maestra_tipo", () => {
  it("refleja el archivo sin corregir nada: los tipos son laxos a proposito", async () => {
    const porNombre = Object.fromEntries(
      (await columnasDe("tabla_maestra_tipo")).map((c) => [c.nombre, c]),
    );
    // `sexo` y `prevision` vienen como codigos numericos sin diccionario.
    expect(porNombre.sexo.tipo).toBe("integer");
    expect(porNombre.prevision.tipo).toBe("integer");
    // Todo lo demas es texto sin largo maximo: corregir aqui borraria la
    // evidencia de que el dato venia mal.
    expect(porNombre.rut_paciente.tipo).toBe("text");
    expect(porNombre.rut_paciente.largo).toBeNull();
    expect(porNombre.diagnostico.tipo).toBe("text");
    // Las fechas si se tipan: el driver las convierte al cargar.
    expect(porNombre.fecha_ingreso_lista.tipo).toBe("date");
  });

  it("usa un entero autoincremental como llave, no un uuid", async () => {
    const rowId = (await columnasDe("tabla_maestra_tipo")).find(
      (c) => c.nombre === "row_id",
    );
    expect(rowId?.tipo).toBe("integer");
    expect(rowId?.nulable).toBe(false);
  });

  it("hace unica la clave natural, que arma el cargador", async () => {
    expect(await indicesDe("tabla_maestra_tipo")).toContainEqual({
      nombre: "ix_tabla_maestra_tipo_clave_natural",
      esUnico: true,
    });
  });

  it("no referencia ninguna tabla del dominio, a proposito", async () => {
    // Staging se trunca y recarga en cada corrida. Una FK real haria fallar ese
    // TRUNCATE y acoplaria el ciclo de vida de la zona de aterrizaje al de los
    // datos ya normalizados. `episodio.clave_maestra` apunta aqui, pero como
    // referencia logica indexada, no como clave foranea.
    expect(await referenciasDe("tabla_maestra_tipo")).toEqual([]);
    expect(await referenciasDe("episodio")).not.toContainEqual(
      expect.objectContaining({ tablaReferenciada: "tabla_maestra_tipo" }),
    );
  });

  it("tiene las 26 columnas del archivo mas el row_id que agrega el cargador", async () => {
    expect(await columnasDe("tabla_maestra_tipo")).toHaveLength(27);
  });
});
