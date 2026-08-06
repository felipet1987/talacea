import { beforeEach, describe, expect, it } from "vitest";
import { obtenerStore, reiniciarStore } from "./store";
import {
  contarPendientes,
  obtenerDetallePaciente,
  obtenerFuentes,
} from "./consultas";
import {
  agregarFuente,
  idDesdeNombre,
  resolverIncidencia,
  resolverPropuesta,
  revisarInterconsulta,
} from "./mutaciones";

const HOY = new Date("2026-08-05T12:00:00Z");

beforeEach(() => reiniciarStore(HOY));

describe("resolverPropuesta", () => {
  it("aprueba conservando la acción propuesta por el agente", () => {
    const resultado = resolverPropuesta("prop-1", { estado: "aprobada" })!;
    expect(resultado.estado).toBe("aprobada");
    expect(resultado.accionAprobada).toBe(resultado.accionPropuesta);
  });

  it("guarda la acción editada sin perder la original", () => {
    const resultado = resolverPropuesta("prop-1", {
      estado: "aprobada",
      accion: "Agendar en Hospital Regional",
    })!;
    expect(resultado.accionAprobada).toBe("Agendar en Hospital Regional");
    expect(resultado.accionPropuesta).toContain("Hospital B");
  });

  it("al rechazar no deja acción aprobada", () => {
    const resultado = resolverPropuesta("prop-2", {
      estado: "rechazada",
      nota: "Ya se resolvió por teléfono",
    })!;
    expect(resultado.accionAprobada).toBeNull();
    expect(resultado.nota).toBe("Ya se resolvió por teléfono");
  });

  it("descuenta la propuesta de las pendientes", () => {
    const antes = contarPendientes();
    resolverPropuesta("prop-1", { estado: "aprobada" });
    expect(contarPendientes()).toBe(antes - 1);
  });

  it("devuelve null si la propuesta no existe", () => {
    expect(resolverPropuesta("prop-999", { estado: "aprobada" })).toBeNull();
  });

  it("devuelve null si la propuesta ya estaba resuelta", () => {
    resolverPropuesta("prop-1", { estado: "aprobada" });
    expect(resolverPropuesta("prop-1", { estado: "rechazada" })).toBeNull();
  });
});

describe("resolverIncidencia", () => {
  it("marca la incidencia como resuelta y la saca de la fuente", () => {
    const antes = obtenerFuentes().fuentes.find((f) => f.nombre === "PDF")!;
    resolverIncidencia(antes.incidencias[0].id);
    const despues = obtenerFuentes().fuentes.find((f) => f.nombre === "PDF")!;
    expect(despues.incidencias).toHaveLength(antes.incidencias.length - 1);
  });

  it("devuelve null si la incidencia no existe", () => {
    expect(resolverIncidencia("inc-999")).toBeNull();
  });
});

describe("idDesdeNombre", () => {
  it("normaliza a mayúsculas sin acentos ni espacios", () => {
    expect(idDesdeNombre("Registro Civil")).toBe("REGISTRO_CIVIL");
    expect(idDesdeNombre("Farmacía")).toBe("FARMACIA");
  });

  it("no deja guiones bajos colgando en los extremos", () => {
    expect(idDesdeNombre("  Lab / 2  ")).toBe("LAB_2");
  });

  it("devuelve cadena vacía si no queda nada utilizable", () => {
    expect(idDesdeNombre("///")).toBe("");
  });
});

describe("agregarFuente", () => {
  it("agrega la fuente al catálogo con id derivado del nombre", () => {
    const fuente = agregarFuente({
      nombre: "Lab",
      etiqueta: "Laboratorio clínico",
    })!;
    expect(fuente.id).toBe("LAB");
    expect(obtenerFuentes().fuentes.some((f) => f.id === "LAB")).toBe(true);
  });

  it("nace sin lectura y en ámbar, no se le supone un estado sano", () => {
    const fuente = agregarFuente({ nombre: "Lab", etiqueta: "Laboratorio" })!;
    expect(fuente.salud).toBe("ambar");
    expect(fuente.ultimaLecturaMin).toBeNull();
    expect(fuente.registros).toBe(0);
    expect(fuente.detalle).toContain("sin primera lectura");
  });

  it("usa el detalle indicado cuando se entrega", () => {
    const fuente = agregarFuente({
      nombre: "Lab",
      etiqueta: "Laboratorio",
      detalle: "Exámenes de imagenología",
    })!;
    expect(fuente.detalle).toBe("Exámenes de imagenología");
  });

  it("rechaza un id repetido: dos fuentes iguales mezclarían sus respaldos", () => {
    expect(agregarFuente({ nombre: "HIS", etiqueta: "Otro HIS" })).toBeNull();
  });

  it("rechaza un nombre del que no sale ningún id", () => {
    expect(agregarFuente({ nombre: "///", etiqueta: "Sin nombre" })).toBeNull();
  });

  it("la fuente nueva aparece como columna vacía en la trazabilidad", () => {
    agregarFuente({ nombre: "Lab", etiqueta: "Laboratorio clínico" });
    const detalle = obtenerDetallePaciente("pac-1")!;
    expect(detalle.cobertura.columnas.map((c) => c.id)).toContain("LAB");
    expect(detalle.cobertura.filas.every((f) => f.celdas.LAB === false)).toBe(true);
  });
});

describe("bitácora de auditoría", () => {
  it("resolver una propuesta deja un asiento con quién y qué", () => {
    const antes = obtenerStore().auditoria.length;
    resolverPropuesta("prop-1", { estado: "aprobada" });

    const { auditoria } = obtenerStore();
    expect(auditoria.length).toBe(antes + 1);

    const ultimo = auditoria[auditoria.length - 1];
    expect(ultimo.origen).toBe("propuesta");
    expect(ultimo.referenciaId).toBe("prop-1");
    expect(ultimo.autor).toBe("Gestora de lista de espera");
    expect(ultimo.accion).toMatch(/aprobada/i);
  });

  it("una propuesta ya resuelta no vuelve a escribir en la bitácora", () => {
    resolverPropuesta("prop-1", { estado: "aprobada" });
    const antes = obtenerStore().auditoria.length;

    resolverPropuesta("prop-1", { estado: "rechazada" });
    expect(obtenerStore().auditoria.length).toBe(antes);
  });

  it("los ids de la bitácora no se repiten", () => {
    resolverPropuesta("prop-1", { estado: "aprobada" });
    resolverPropuesta("prop-2", { estado: "rechazada" });

    const ids = obtenerStore().auditoria.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("revisarInterconsulta", () => {
  it("acepta y crea el episodio en la lista de espera", () => {
    const antes = obtenerStore().episodios.length;
    const ic = revisarInterconsulta("ic-p-1", { decision: "aceptada" });

    expect(ic).not.toBeNull();
    expect(ic!.estado).toBe("revisada");
    expect(ic!.decision).toBe("aceptada");
    expect(ic!.episodioId).not.toBeNull();

    const { episodios } = obtenerStore();
    expect(episodios.length).toBe(antes + 1);

    const episodio = episodios.find((e) => e.id === ic!.episodioId)!;
    expect(episodio.pacienteId).toBe(ic!.pacienteId);
    expect(episodio.especialidad).toBe(ic!.especialidad);
    expect(episodio.hitos.map((h) => h.tipo)).toEqual(["derivacion"]);
  });

  it("el episodio nace sin plazo GES: no se le supone un vencimiento", () => {
    const ic = revisarInterconsulta("ic-p-1", { decision: "aceptada" })!;
    const episodio = obtenerStore().episodios.find((e) => e.id === ic.episodioId)!;

    expect(episodio.esGes).toBe(false);
    expect(episodio.plazoGesDias).toBeNull();
  });

  it("rechazar no crea episodio", () => {
    const antes = obtenerStore().episodios.length;
    const ic = revisarInterconsulta("ic-p-2", {
      decision: "rechazada",
      justificacion: "Paciente joven sin factores de riesgo",
    });

    expect(ic!.episodioId).toBeNull();
    expect(ic!.justificacion).toBe("Paciente joven sin factores de riesgo");
    expect(obtenerStore().episodios.length).toBe(antes);
  });

  it("escalar deja la interconsulta revisada y sin episodio", () => {
    const ic = revisarInterconsulta("ic-p-3", { decision: "escalada" });
    expect(ic!.estado).toBe("revisada");
    expect(ic!.decision).toBe("escalada");
    expect(ic!.episodioId).toBeNull();
  });

  it("deja un asiento en la bitácora con el médico contralor como autor", () => {
    revisarInterconsulta("ic-p-1", { decision: "aceptada" });

    const { auditoria } = obtenerStore();
    const ultimo = auditoria[auditoria.length - 1];
    expect(ultimo.origen).toBe("interconsulta");
    expect(ultimo.referenciaId).toBe("ic-p-1");
    expect(ultimo.autor).toBe("Médico contralor (Oncología)");
  });

  it("sin justificación el detalle explica igual qué se hizo", () => {
    revisarInterconsulta("ic-p-1", { decision: "aceptada" });
    const { auditoria } = obtenerStore();
    expect(auditoria[auditoria.length - 1].detalle).toMatch(/aceptó/i);
  });

  it("devuelve null si la interconsulta no existe", () => {
    expect(revisarInterconsulta("ic-inexistente", { decision: "aceptada" })).toBeNull();
  });

  it("devuelve null si ya fue revisada, y no duplica el episodio", () => {
    revisarInterconsulta("ic-p-1", { decision: "aceptada" });
    const episodios = obtenerStore().episodios.length;

    expect(revisarInterconsulta("ic-p-1", { decision: "rechazada" })).toBeNull();
    expect(obtenerStore().episodios.length).toBe(episodios);
  });

  it("una interconsulta del seed ya revisada no se puede revisar de nuevo", () => {
    expect(revisarInterconsulta("ic-1", { decision: "rechazada" })).toBeNull();
  });
});
