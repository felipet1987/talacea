import { describe, expect, it } from "vitest";
import {
  esperaLegible,
  resumenPorEspecialidad,
  resumenPorPrioridad,
  esRango,
  filtrarPorRango,
  type EpisodioEspera,
} from "./espera";

function ep(
  especialidad: string,
  diasEspera: number,
  riesgo: EpisodioEspera["riesgo"],
  cerrado = false,
): EpisodioEspera {
  return { especialidad, diasEspera, riesgo, cerrado };
}

describe("resumenPorPrioridad", () => {
  it("desagrega el total en alta, media y baja", () => {
    const r = resumenPorPrioridad([
      ep("Urología", 100, "rojo"),
      ep("Urología", 50, "ambar"),
      ep("Neurocirugía", 10, "verde"),
      ep("Neurocirugía", 10, "verde"),
    ]);
    expect(r).toEqual({ alta: 1, media: 1, baja: 2, total: 4 });
  });

  it("los egresados no cuentan: ya no esperan", () => {
    const r = resumenPorPrioridad([
      ep("Urología", 100, "rojo"),
      ep("Urología", 900, "rojo", true),
    ]);
    expect(r.total).toBe(1);
    expect(r.alta).toBe(1);
  });

  it("las tres prioridades suman el total", () => {
    const r = resumenPorPrioridad([
      ep("A", 1, "rojo"),
      ep("B", 2, "ambar"),
      ep("C", 3, "verde"),
    ]);
    expect(r.alta + r.media + r.baja).toBe(r.total);
  });
});

describe("resumenPorEspecialidad", () => {
  it("ordena por la espera más larga: lo peor primero", () => {
    const filas = resumenPorEspecialidad([
      ep("Corta", 20, "verde"),
      ep("Larga", 2190, "ambar"),
      ep("Media", 300, "verde"),
    ]);
    expect(filas.map((f) => f.nombre)).toEqual(["Larga", "Media", "Corta"]);
  });

  it("expone la espera máxima y la mediana de cada especialidad", () => {
    const filas = resumenPorEspecialidad([
      ep("Urología", 2190, "ambar"),
      ep("Urología", 100, "verde"),
      ep("Urología", 50, "verde"),
    ]);
    expect(filas[0].esperaMaximaDias).toBe(2190);
    // La mediana resiste el caso extremo; el promedio daría 780.
    expect(filas[0].esperaMedianaDias).toBe(100);
  });

  it("una especialidad sin casos abiertos no aparece", () => {
    const filas = resumenPorEspecialidad([ep("Cerrada", 900, "rojo", true)]);
    expect(filas).toHaveLength(0);
  });
});

describe("esperaLegible", () => {
  it("usa días bajo el año", () => {
    expect(esperaLegible(1)).toBe("1 día");
    expect(esperaLegible(364)).toBe("364 días");
  });

  it("pasa a años cuando lo supera", () => {
    expect(esperaLegible(365)).toBe("1 año");
    expect(esperaLegible(2190)).toBe("6 años");
    expect(esperaLegible(1460)).toBe("4 años");
  });

  it("usa coma decimal, no punto", () => {
    expect(esperaLegible(500)).toBe("1,4 años");
  });
});

describe("filtrarPorRango", () => {
  const casos = [ep("A", 100, "verde"), ep("B", 400, "verde"), ep("C", 2190, "ambar")];

  it("«todos» no descarta nada", () => {
    expect(filtrarPorRango(casos, "todos")).toHaveLength(3);
  });

  it("deja solo lo que supera el mínimo del rango", () => {
    expect(filtrarPorRango(casos, "sobre-1-anio").map((e) => e.diasEspera)).toEqual([
      400, 2190,
    ]);
    expect(filtrarPorRango(casos, "sobre-5-anios").map((e) => e.diasEspera)).toEqual([
      2190,
    ]);
  });

  it("el límite es estricto: un año exacto no es «más de un año»", () => {
    expect(filtrarPorRango([ep("A", 365, "verde")], "sobre-1-anio")).toHaveLength(0);
    expect(filtrarPorRango([ep("A", 366, "verde")], "sobre-1-anio")).toHaveLength(1);
  });

  it("puede dejar la lista vacía, y eso es una respuesta válida", () => {
    expect(filtrarPorRango(casos, "sobre-5-anios").length).toBeLessThan(casos.length);
    expect(filtrarPorRango([ep("A", 10, "verde")], "sobre-5-anios")).toEqual([]);
  });

  it("«todos» conserva un episodio derivado hoy, con cero días de espera", () => {
    // El caso que el filtro no puede perder: sin esto, un episodio recién
    // ingresado desaparecía del tablero aunque nadie hubiera filtrado.
    expect(filtrarPorRango([ep("A", 0, "verde")], "todos")).toHaveLength(1);
  });

  it("los límites de dos y cinco años también son estrictos", () => {
    expect(filtrarPorRango([ep("A", 730, "verde")], "sobre-2-anios")).toHaveLength(0);
    expect(filtrarPorRango([ep("A", 731, "verde")], "sobre-2-anios")).toHaveLength(1);
    expect(filtrarPorRango([ep("A", 1825, "verde")], "sobre-5-anios")).toHaveLength(0);
    expect(filtrarPorRango([ep("A", 1826, "verde")], "sobre-5-anios")).toHaveLength(1);
  });
});

describe("esRango", () => {
  it("acepta los cuatro valores conocidos", () => {
    expect(esRango("sobre-2-anios")).toBe("sobre-2-anios");
    expect(esRango("todos")).toBe("todos");
  });

  it("un valor desconocido o ausente cae en «todos»: no vacía el tablero", () => {
    expect(esRango("cualquier-cosa")).toBe("todos");
    expect(esRango(undefined)).toBe("todos");
  });
});
