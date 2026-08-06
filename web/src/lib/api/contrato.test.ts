import { describe, expect, it } from "vitest";
import { esquemaEpisodio, esquemaFuente, esquemaMetricas } from "./contrato";

const EPISODIO = {
  id: "e1",
  paciente: {
    id: "p1",
    nombre: "Rosa Millaray Coñuepan",
    rut: "12345678-5",
    edadRango: "60-69",
    prevision: null,
  },
  especialidad: "Traumatología",
  establecimiento: "Hospital Regional",
  fechaIngreso: "2025-09-15",
  fechaUltimoMovimiento: "2026-08-01",
  esGes: true,
  plazoGesDias: 60,
  diasEspera: 324,
  diasSinMovimiento: 4,
  riesgo: "rojo",
  ges: { aplica: true, diaActual: 324, plazo: 60, vencido: true },
  estadoRuta: "en_espera",
  cerrado: false,
};

describe("esquemaEpisodio", () => {
  it("acepta la forma que publica la API", () => {
    expect(esquemaEpisodio.parse(EPISODIO).paciente.edadRango).toBe("60-69");
  });

  it("acepta previsión y plazo nulos", () => {
    const sinDatos = {
      ...EPISODIO,
      plazoGesDias: null,
      ges: { aplica: false, diaActual: null, plazo: null, vencido: false },
    };
    expect(esquemaEpisodio.parse(sinDatos).ges.diaActual).toBeNull();
  });

  it("rechaza un riesgo que no está en la unión", () => {
    expect(() => esquemaEpisodio.parse({ ...EPISODIO, riesgo: "morado" })).toThrow();
  });

  it("rechaza el episodio si le falta un campo del contrato", () => {
    const { diasSinMovimiento, ...incompleto } = EPISODIO;
    expect(() => esquemaEpisodio.parse(incompleto)).toThrow();
    expect(diasSinMovimiento).toBe(4);
  });

  it("rechaza la edad como número: el contrato la publica como tramo", () => {
    const conEdadVieja = {
      ...EPISODIO,
      paciente: { ...EPISODIO.paciente, edadRango: 68 },
    };
    expect(() => esquemaEpisodio.parse(conEdadVieja)).toThrow();
  });
});

describe("esquemaMetricas", () => {
  it("acepta las cinco métricas vigentes", () => {
    const metricas = esquemaMetricas.parse({
      enEspera: 500,
      fueraDePlazo: 0,
      sinMovimiento: 17,
      trazabilidadOk: 26,
      propuestasPendientes: 3,
    });
    expect(metricas.trazabilidadOk).toBe(26);
  });

  it("no exige flujoMensual, que quedó fuera de vigencia", () => {
    const metricas = esquemaMetricas.parse({
      enEspera: 1,
      fueraDePlazo: 0,
      sinMovimiento: 0,
      trazabilidadOk: 0,
      propuestasPendientes: 0,
    });
    expect("flujoMensual" in metricas).toBe(false);
  });
});

describe("esquemaFuente", () => {
  it("acepta la última lectura como instante y como nulo", () => {
    const base = {
      id: "f1",
      nombre: "Tabla maestra",
      slug: "TABLA_MAESTRA",
      etiqueta: "Tabla maestra de listas",
      detalle: "Archivo cargado a staging.",
      salud: "verde",
      registrosLeidos: 500,
    };
    expect(esquemaFuente.parse({ ...base, ultimaLectura: "2026-08-05T12:00:00Z" }).slug).toBe(
      "TABLA_MAESTRA",
    );
    expect(esquemaFuente.parse({ ...base, ultimaLectura: null }).ultimaLectura).toBeNull();
  });
});
