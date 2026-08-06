import { describe, expect, it } from "vitest";
import { fechaRelativa } from "@/lib/fecha";
import type { Episodio } from "./tipos";
import {
  clasificarRiesgo,
  diasEspera,
  diasSinMovimiento,
  estadoGes,
} from "./riesgo";

const HOY = new Date("2026-08-05T12:00:00Z");

/** Construye un episodio de prueba a partir de los días transcurridos desde `HOY`. */
function episodioCon({
  diasIngreso,
  diasUltimoMovimiento,
}: {
  diasIngreso: number;
  diasUltimoMovimiento: number;
}): Episodio {
  return episodio({
    fechaIngreso: fechaRelativa(HOY, -diasIngreso),
    fechaUltimoMovimiento: fechaRelativa(HOY, -diasUltimoMovimiento),
  });
}

function episodio(cambios: Partial<Episodio> = {}): Episodio {
  return {
    id: "e1",
    pacienteId: "p1",
    especialidad: "Traumatología",
    establecimiento: "Hospital A",
    fechaIngreso: "2026-08-01",
    fechaUltimoMovimiento: "2026-08-01",
    esGes: false,
    plazoGesDias: null,
    hitos: [],
    ...cambios,
  };
}

describe("diasEspera", () => {
  it("cuenta los días desde el ingreso a la lista", () => {
    expect(diasEspera(episodio({ fechaIngreso: "2026-07-06" }), HOY)).toBe(30);
  });

  it("devuelve 0 el mismo día del ingreso", () => {
    expect(diasEspera(episodio({ fechaIngreso: "2026-08-05" }), HOY)).toBe(0);
  });
});

describe("diasSinMovimiento", () => {
  it("cuenta desde el último movimiento, no desde el ingreso", () => {
    const e = episodio({
      fechaIngreso: "2026-01-01",
      fechaUltimoMovimiento: "2026-07-26",
    });
    expect(diasSinMovimiento(e, HOY)).toBe(10);
  });
});

describe("estadoGes", () => {
  it("no aplica cuando el episodio no es GES", () => {
    expect(estadoGes(episodio(), HOY)).toEqual({
      aplica: false,
      diaActual: 0,
      plazo: 0,
      vencido: false,
    });
  });

  it("informa el día actual dentro del plazo", () => {
    const e = episodio({
      esGes: true,
      plazoGesDias: 60,
      fechaIngreso: "2026-06-08",
    });
    expect(estadoGes(e, HOY)).toEqual({
      aplica: true,
      diaActual: 58,
      plazo: 60,
      vencido: false,
    });
  });

  it("marca vencido cuando la espera alcanza el plazo", () => {
    const e = episodio({
      esGes: true,
      plazoGesDias: 60,
      fechaIngreso: "2026-06-06",
    });
    expect(estadoGes(e, HOY).vencido).toBe(true);
  });
});

describe("clasificarRiesgo", () => {
  it("una espera sobre el umbral es roja aunque haya movimiento reciente", () => {
    const episodio = episodioCon({ diasIngreso: 400, diasUltimoMovimiento: 2 });
    expect(clasificarRiesgo(episodio, HOY)).toBe("rojo");
  });

  it("el umbral es estricto: un año exacto todavía no es crítico", () => {
    expect(
      clasificarRiesgo(episodioCon({ diasIngreso: 365, diasUltimoMovimiento: 2 }), HOY),
    ).toBe("verde");
    expect(
      clasificarRiesgo(episodioCon({ diasIngreso: 366, diasUltimoMovimiento: 2 }), HOY),
    ).toBe("rojo");
  });

  it("sin movimiento por más del umbral es ámbar", () => {
    const episodio = episodioCon({ diasIngreso: 100, diasUltimoMovimiento: 40 });
    expect(clasificarRiesgo(episodio, HOY)).toBe("ambar");
  });

  it("la espera crítica manda sobre la falta de movimiento", () => {
    // Dos años esperando es rojo aunque se le haya registrado algo ayer.
    const episodio = episodioCon({ diasIngreso: 730, diasUltimoMovimiento: 1 });
    expect(clasificarRiesgo(episodio, HOY)).toBe("rojo");
  });

  it("lo demás es verde", () => {
    const episodio = episodioCon({ diasIngreso: 30, diasUltimoMovimiento: 3 });
    expect(clasificarRiesgo(episodio, HOY)).toBe("verde");
  });
});
