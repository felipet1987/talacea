import { describe, expect, it } from "vitest";
import { episodioCerrado } from "@/lib/dominio/episodio";
import {
  clasificarRiesgo,
  diasEspera,
  diasSinMovimiento,
} from "@/lib/dominio/riesgo";
import { hayDesviacion, nivelSospecha, tasaRechazo } from "@/lib/dominio/prioridad";
import { DIAS_ESPERA_CRITICA, DIAS_SIN_MOVIMIENTO } from "@/lib/dominio/tipos";
import { crearSeed } from "./seed";

const HOY = new Date("2026-08-05T12:00:00Z");

describe("crearSeed", () => {
  it("es determinista: dos llamadas con la misma fecha dan lo mismo", () => {
    expect(crearSeed(HOY)).toEqual(crearSeed(HOY));
  });

  it("genera episodios de los tres niveles de riesgo", () => {
    const { episodios } = crearSeed(HOY);
    const riesgos = new Set(episodios.map((e) => clasificarRiesgo(e, HOY)));
    expect(riesgos).toEqual(new Set(["rojo", "ambar", "verde"]));
  });

  it("todo episodio apunta a un paciente existente", () => {
    const { episodios, pacientes } = crearSeed(HOY);
    const ids = new Set(pacientes.map((p) => p.id));
    expect(episodios.every((e) => ids.has(e.pacienteId))).toBe(true);
  });

  it("toda propuesta apunta a un episodio existente", () => {
    const { propuestas, episodios } = crearSeed(HOY);
    const ids = new Set(episodios.map((e) => e.id));
    expect(propuestas.every((p) => ids.has(p.episodioId))).toBe(true);
  });

  it("hay propuestas pendientes para trabajar en la cola", () => {
    const { propuestas } = crearSeed(HOY);
    expect(propuestas.filter((p) => p.estado === "pendiente").length).toBeGreaterThan(5);
  });

  it("las propuestas pendientes no tienen acción aprobada ni resolutor", () => {
    const { propuestas } = crearSeed(HOY);
    for (const p of propuestas.filter((x) => x.estado === "pendiente")) {
      expect(p.accionAprobada).toBeNull();
      expect(p.resolutor).toBeNull();
    }
  });

  it("hay al menos un episodio con un vacío de trazabilidad", () => {
    const { episodios } = crearSeed(HOY);
    const conVacio = episodios.some((e) => e.hitos.some((h) => h.fuentes.length === 0));
    expect(conVacio).toBe(true);
  });

  it("hay al menos un hito inconsistente entre fuentes", () => {
    const { episodios } = crearSeed(HOY);
    expect(episodios.some((e) => e.hitos.some((h) => h.inconsistente))).toBe(true);
  });

  it("las cuatro fuentes están presentes", () => {
    const { fuentes } = crearSeed(HOY);
    // Se comprueba el id, que es con lo que los hitos citan su respaldo; el
    // nombre es solo el rótulo corto de la tabla.
    expect(fuentes.map((f) => f.id).sort()).toEqual(
      ["EXCEL_SOME", "HIS", "PDF", "SIGTE"],
    );
  });

  it("toda fuente citada por un hito existe en el catálogo", () => {
    const { fuentes, episodios } = crearSeed(HOY);
    const catalogo = new Set(fuentes.map((f) => f.id));
    const citadas = episodios.flatMap((e) => e.hitos.flatMap((h) => h.fuentes));
    expect(citadas.filter((id) => !catalogo.has(id))).toEqual([]);
  });

  it("toda incidencia apunta a una fuente existente", () => {
    const { fuentes, incidencias } = crearSeed(HOY);
    const catalogo = new Set(fuentes.map((f) => f.id));
    expect(incidencias.every((i) => catalogo.has(i.fuenteId))).toBe(true);
  });
});

describe("calibración del seed contra el umbral de espera", () => {
  it("hay al menos dos episodios en cada nivel", () => {
    const { episodios } = crearSeed(HOY);
    const niveles = episodios.map((e) => clasificarRiesgo(e, HOY));

    for (const nivel of ["rojo", "ambar", "verde"] as const) {
      expect(niveles.filter((n) => n === nivel).length).toBeGreaterThanOrEqual(2);
    }
  });

  it("ningún episodio queda justo en el borde del umbral", () => {
    // Un caso a 365 o 366 días haría que la calibración dependiera de en qué
    // día se corran las pruebas.
    const { episodios } = crearSeed(HOY);
    for (const episodio of episodios) {
      expect(Math.abs(diasEspera(episodio, HOY) - 365)).toBeGreaterThan(5);
    }
  });

  it("hay un egresado que acumuló más espera que el umbral crítico", () => {
    // Sin este caso, el trato del egresado —verde en el semáforo, fuera de «en
    // espera», fuera de «sin movimiento»— no se ve en ninguna pantalla: el
    // único cerrado quedaría siempre por debajo de los dos umbrales.
    const { episodios } = crearSeed(HOY);
    const cerrados = episodios.filter(episodioCerrado);

    expect(cerrados.length).toBeGreaterThan(0);
    expect(
      cerrados.some(
        (e) =>
          diasEspera(e, HOY) > DIAS_ESPERA_CRITICA &&
          diasSinMovimiento(e, HOY) > DIAS_SIN_MOVIMIENTO,
      ),
    ).toBe(true);
  });

  it("ningún hito antecede al ingreso de su episodio", () => {
    const { episodios } = crearSeed(HOY);
    for (const episodio of episodios) {
      const fechas = episodio.hitos
        .map((h) => h.fecha)
        .filter((f): f is string => f !== null);

      for (const fecha of fechas) {
        expect(fecha >= episodio.fechaIngreso).toBe(true);
      }
      // La cadena de hitos se declara en orden cronológico: si se mueve el
      // ingreso hay que mover la cadena completa, no un hito suelto.
      expect([...fechas].sort()).toEqual(fechas);
    }
  });
});

describe("bitácora inicial", () => {
  it("la bitácora nace con un asiento por cada propuesta ya resuelta", () => {
    const { auditoria, propuestas } = crearSeed(HOY);
    const resueltas = propuestas.filter((p) => p.estado !== "pendiente");

    expect(resueltas.length).toBeGreaterThan(0);
    const dePropuestas = auditoria.filter((r) => r.origen === "propuesta");
    expect(dePropuestas.length).toBe(resueltas.length);
    expect(new Set(dePropuestas.map((r) => r.referenciaId))).toEqual(
      new Set(resueltas.map((p) => p.id)),
    );
  });
});

describe("interconsultas del seed", () => {
  it("toda interconsulta apunta a un paciente existente", () => {
    const { interconsultas, pacientes } = crearSeed(HOY);
    const ids = new Set(pacientes.map((p) => p.id));
    expect(interconsultas.every((ic) => ids.has(ic.pacienteId))).toBe(true);
  });

  it("las revisadas están ligadas a un episodio existente o no lo requieren", () => {
    const { interconsultas, episodios } = crearSeed(HOY);
    const ids = new Set(episodios.map((e) => e.id));

    for (const ic of interconsultas.filter((x) => x.decision === "aceptada")) {
      expect(ic.episodioId).not.toBeNull();
      expect(ids.has(ic.episodioId!)).toBe(true);
    }
    for (const ic of interconsultas.filter((x) => x.decision !== "aceptada")) {
      expect(ic.episodioId).toBeNull();
    }
  });

  it("las pendientes no traen decisión ni fecha de revisión", () => {
    const { interconsultas } = crearSeed(HOY);
    const pendientes = interconsultas.filter((ic) => ic.estado === "pendiente");

    expect(pendientes.length).toBe(4);
    for (const ic of pendientes) {
      expect(ic.decision).toBeNull();
      expect(ic.fechaRevision).toBeNull();
      expect(ic.episodioId).toBeNull();
    }
  });

  it("hay pendientes de los tres niveles de prioridad", () => {
    const { interconsultas } = crearSeed(HOY);
    const niveles = new Set(
      interconsultas
        .filter((ic) => ic.estado === "pendiente")
        .map((ic) => nivelSospecha(ic.prediccion.probabilidadSospecha)),
    );
    expect(niveles).toEqual(new Set(["rojo", "ambar", "verde"]));
  });

  it("la tasa de rechazo arranca bajo el umbral", () => {
    const { interconsultas } = crearSeed(HOY);
    expect(tasaRechazo(interconsultas)).toBeCloseTo(2 / 12);
    expect(hayDesviacion(tasaRechazo(interconsultas))).toBe(false);
  });

  it("rechazar una recomendación más cruza el umbral", () => {
    const { interconsultas } = crearSeed(HOY);
    const pendiente = interconsultas.find((ic) => ic.estado === "pendiente")!;
    const despues = interconsultas.map((ic) =>
      ic.id === pendiente.id
        ? { ...ic, estado: "revisada" as const, decision: "rechazada" as const }
        : ic,
    );

    expect(tasaRechazo(despues)).toBeCloseTo(3 / 13);
    expect(hayDesviacion(tasaRechazo(despues))).toBe(true);
  });

  it("los factores SHAP traen pesos en ambas direcciones", () => {
    const { interconsultas } = crearSeed(HOY);
    const pesos = interconsultas.flatMap((ic) =>
      ic.prediccion.factores.map((f) => f.peso),
    );
    expect(pesos.some((p) => p > 0)).toBe(true);
    expect(pesos.some((p) => p < 0)).toBe(true);
  });
});

describe("motivo de derivación", () => {
  it("toda interconsulta declara por qué se deriva", () => {
    const { interconsultas } = crearSeed(HOY);
    expect(interconsultas.every((ic) => ic.motivo.length > 0)).toBe(true);
  });

  it("la cola no es solo oncológica", () => {
    const { interconsultas } = crearSeed(HOY);
    const motivos = new Set(interconsultas.map((ic) => ic.motivo));
    expect(motivos.size).toBeGreaterThan(1);
    expect(motivos.has("cancer")).toBe(true);
  });

  it("las revisadas son todas de la vía oncológica, que es la que tiene modelo validado", () => {
    const { interconsultas } = crearSeed(HOY);
    const revisadas = interconsultas.filter((ic) => ic.estado === "revisada");
    expect(revisadas.every((ic) => ic.motivo === "cancer")).toBe(true);
  });
});
