import { beforeEach, describe, expect, it } from "vitest";
import {
  DIAS_SIN_MOVIMIENTO,
  type Episodio,
  type Hito,
  type TipoHito,
} from "@/lib/dominio/tipos";
import { obtenerStore, reiniciarStore } from "./store";
import {
  contarPendientes,
  fechasDeEstado,
  obtenerCola,
  obtenerDetallePaciente,
  obtenerFuentes,
  obtenerListas,
  obtenerMetricas,
  obtenerPacientes,
  obtenerBitacora,
  obtenerInterconsulta,
  obtenerInterconsultas,
  obtenerMetricasPriorizacion,
  obtenerResumenNavegacion,
} from "./consultas";

const HOY = new Date("2026-08-05T12:00:00Z");

beforeEach(() => reiniciarStore(HOY));

describe("obtenerMetricas", () => {
  it("no cuenta como en espera a los episodios ya egresados", () => {
    // epi-8 tiene hito de egreso respaldado por HIS y PDF: ya salió de la lista.
    expect(obtenerMetricas().enEspera).toBe(11);
  });

  it("usa el mismo umbral que el dominio para los casos sin movimiento", () => {
    const items = obtenerPacientes();
    const esperado = items.filter(
      (i) => !i.cerrado && i.diasSinMovimiento > DIAS_SIN_MOVIMIENTO,
    ).length;
    expect(obtenerMetricas().sinMovimiento).toBe(esperado);
  });

  it("no cuenta como sin movimiento a los episodios ya egresados", () => {
    // epi-8 egresó hace 200 días: nunca volverá a moverse, así que contarlo
    // aquí lo dejaría en la métrica para siempre. Es el mismo episodio que ya
    // queda fuera de «en espera» y que el semáforo pinta verde.
    const items = obtenerPacientes();
    const cerradoQuieto = items.filter(
      (i) => i.cerrado && i.diasSinMovimiento > DIAS_SIN_MOVIMIENTO,
    );

    expect(cerradoQuieto.map((i) => i.episodio.id)).toEqual(["epi-8"]);
    expect(obtenerMetricas().sinMovimiento).toBe(
      items.filter((i) => i.diasSinMovimiento > DIAS_SIN_MOVIMIENTO).length - 1,
    );
  });

  it("expresa la trazabilidad como porcentaje entre 0 y 100", () => {
    const { trazabilidadOk } = obtenerMetricas();
    expect(trazabilidadOk).toBeGreaterThanOrEqual(0);
    expect(trazabilidadOk).toBeLessThanOrEqual(100);
  });

  it("entrega doce meses de flujo para el gráfico", () => {
    const { flujoMensual } = obtenerMetricas();
    expect(flujoMensual).toHaveLength(12);
    expect(flujoMensual[0]).toHaveProperty("ingresos");
    expect(flujoMensual[0]).toHaveProperty("egresos");
  });

  it("acumula el flujo sin perder la carga anterior a la ventana", () => {
    const { flujoMensual } = obtenerMetricas();

    // El seed trae episodios ingresados hace más de doce meses: si el acumulado
    // arrancara en cero, el diagrama mostraría una cola más corta que la real.
    expect(flujoMensual[0].ingresosAcumulados).toBeGreaterThan(
      flujoMensual[0].ingresos,
    );

    // El acumulado no decrece y avanza exactamente el movimiento del mes.
    for (let i = 1; i < flujoMensual.length; i++) {
      const previo = flujoMensual[i - 1];
      const actual = flujoMensual[i];
      expect(actual.ingresosAcumulados).toBe(
        previo.ingresosAcumulados + actual.ingresos,
      );
      expect(actual.agendadosAcumulados).toBe(
        previo.agendadosAcumulados + actual.agendamientos,
      );
      expect(actual.egresosAcumulados).toBe(
        previo.egresosAcumulados + actual.egresos,
      );
    }

    // Las fronteras van anidadas: nadie se agenda antes de ingresar ni egresa
    // sin haber estado agendado. Si no, alguna banda tendría grosor negativo.
    for (const p of flujoMensual) {
      expect(p.ingresosAcumulados).toBeGreaterThanOrEqual(p.agendadosAcumulados);
      expect(p.agendadosAcumulados).toBeGreaterThanOrEqual(p.egresosAcumulados);
    }
  });

  it("entrega doce meses distintos aunque hoy sea día 31", () => {
    // Restar meses sobre un día 29-31 desborda al mes siguiente: la serie
    // repetiría meses y saltearía otros. Con día 31 el bug es máximo.
    reiniciarStore(new Date("2026-03-31T12:00:00Z"));
    const meses = obtenerMetricas().flujoMensual.map((p) => p.mes);
    expect(new Set(meses).size).toBe(12);
  });
});

describe("fechasDeEstado", () => {
  const episodio = (
    fechaIngreso: string,
    hitos: Array<[TipoHito, string | null]>,
  ): Episodio => ({
    id: "epi-x",
    pacienteId: "pac-x",
    especialidad: "Traumatología",
    establecimiento: "Hospital",
    fechaIngreso,
    fechaUltimoMovimiento: fechaIngreso,
    hitos: hitos.map(
      ([tipo, fecha], i): Hito => ({
        id: `hito-${i}`,
        episodioId: "epi-x",
        tipo,
        fecha,
        fuentes: [],
        inconsistente: false,
        observacion: null,
      }),
    ),
  });

  it("usa la fecha del hito de agendamiento cuando está registrada", () => {
    const fechas = fechasDeEstado(
      episodio("2026-01-10", [
        ["agendamiento", "2026-03-01"],
        ["egreso", "2026-04-01"],
      ]),
    );
    expect(fechas.agendamiento).toBe("2026-03-01");
  });

  it("rellena el agendamiento de un episodio que egresó sin registrarlo", () => {
    // Sin este relleno habría más egresados que agendados y la banda del medio
    // quedaría con grosor negativo.
    const fechas = fechasDeEstado(
      episodio("2026-01-10", [
        ["agendamiento", null],
        ["egreso", "2026-04-01"],
      ]),
    );
    expect(fechas.agendamiento).toBe("2026-04-01");
  });

  it("adelanta un agendamiento posterior a su propio egreso", () => {
    const fechas = fechasDeEstado(
      episodio("2026-01-10", [
        ["agendamiento", "2026-05-01"],
        ["egreso", "2026-04-01"],
      ]),
    );
    expect(fechas.agendamiento).toBe("2026-04-01");
  });

  it("atrasa un agendamiento anterior al ingreso", () => {
    const fechas = fechasDeEstado(
      episodio("2026-01-10", [["agendamiento", "2025-12-01"]]),
    );
    expect(fechas.agendamiento).toBe("2026-01-10");
  });

  it("deja sin agendamiento al episodio que todavía no tiene hora", () => {
    const fechas = fechasDeEstado(
      episodio("2026-01-10", [
        ["derivacion", "2026-01-12"],
        ["agendamiento", null],
      ]),
    );
    expect(fechas.agendamiento).toBeNull();
    expect(fechas.egreso).toBeNull();
  });
});

describe("obtenerCola", () => {
  it("solo trae episodios con propuesta pendiente", () => {
    const cola = obtenerCola({});
    expect(cola).toHaveLength(8);
    expect(cola.every((i) => i.propuesta.estado === "pendiente")).toBe(true);
  });

  it("ordena rojo antes que ámbar y ámbar antes que verde", () => {
    const riesgos = obtenerCola({}).map((i) => i.riesgo);
    const orden = { rojo: 0, ambar: 1, verde: 2 };
    const ordenados = [...riesgos].sort((a, b) => orden[a] - orden[b]);
    expect(riesgos).toEqual(ordenados);
  });

  it("filtra por riesgo", () => {
    const cola = obtenerCola({ riesgo: "rojo" });
    expect(cola.length).toBeGreaterThan(0);
    expect(cola.every((i) => i.riesgo === "rojo")).toBe(true);
  });

  it("adjunta el paciente de cada episodio", () => {
    expect(obtenerCola({})[0].paciente.nombre).toBeTruthy();
  });
});

describe("obtenerListas", () => {
  it("resume cada especialidad con los que esperan y sus casos rojos", () => {
    const { especialidades } = obtenerListas();
    const trauma = especialidades.find((e) => e.nombre === "Traumatología")!;
    expect(trauma.enEspera).toBe(2);
    expect(trauma.cerrados).toBe(0);
    expect(trauma.rojos).toBe(1);
  });

  it("separa a los egresados del conteo de la especialidad", () => {
    // El único cerrado del seed es de Nefrología: la especialidad no tiene a
    // nadie esperando, y decir que tiene uno sería contar a quien ya salió.
    const { especialidades } = obtenerListas();
    const nefro = especialidades.find((e) => e.nombre === "Nefrología")!;
    expect(nefro.enEspera).toBe(0);
    expect(nefro.cerrados).toBe(1);
  });

  it("filtra los items por especialidad", () => {
    const { items } = obtenerListas("Oftalmología");
    expect(items).toHaveLength(2);
    expect(items.every((i) => i.episodio.especialidad === "Oftalmología")).toBe(true);
  });
});

describe("obtenerPacientes", () => {
  it("marca como cerrado solo al episodio con egreso respaldado", () => {
    const items = obtenerPacientes();
    const cerrados = items.filter((i) => i.cerrado).map((i) => i.episodio.id);
    expect(cerrados).toEqual(["epi-8"]);
  });
});

describe("obtenerDetallePaciente", () => {
  it("devuelve null para un paciente inexistente", () => {
    expect(obtenerDetallePaciente("pac-999")).toBeNull();
  });

  it("incluye la cobertura de fuentes del episodio", () => {
    const detalle = obtenerDetallePaciente("pac-1")!;
    expect(detalle.cobertura.filas).toHaveLength(5);
  });

  it("incluye los hitos ordenados por la ruta", () => {
    const detalle = obtenerDetallePaciente("pac-1")!;
    expect(detalle.cobertura.filas[0].tipo).toBe("derivacion");
  });

  it("informa los días sin movimiento del episodio", () => {
    const detalle = obtenerDetallePaciente("pac-1")!;
    expect(detalle.diasSinMovimiento).toBe(42);
  });
});

describe("obtenerFuentes", () => {
  it("adjunta a cada fuente sus incidencias abiertas", () => {
    const { fuentes } = obtenerFuentes();
    const pdf = fuentes.find((f) => f.nombre === "PDF")!;
    expect(pdf.incidencias).toHaveLength(2);
  });
});

describe("contarPendientes", () => {
  it("cuenta las propuestas sin resolver", () => {
    expect(contarPendientes()).toBe(8);
  });
});

describe("obtenerInterconsultas", () => {
  it("pone las pendientes primero", () => {
    const items = obtenerInterconsultas();
    const estados = items.map((i) => i.interconsulta.estado);
    const ultimaPendiente = estados.lastIndexOf("pendiente");
    expect(estados.slice(0, ultimaPendiente + 1).every((e) => e === "pendiente")).toBe(true);
  });

  it("dentro de las pendientes ordena por puntaje descendente", () => {
    const pendientes = obtenerInterconsultas().filter(
      (i) => i.interconsulta.estado === "pendiente",
    );
    const puntajes = pendientes.map((i) => i.interconsulta.prediccion.probabilidadSospecha);
    expect([...puntajes].sort((a, b) => b - a)).toEqual(puntajes);
  });

  it("cada item trae su paciente y su nivel", () => {
    const item = obtenerInterconsultas()[0];
    expect(item.paciente.id).toBe(item.interconsulta.pacienteId);
    expect(["rojo", "ambar", "verde"]).toContain(item.nivel);
  });
});

describe("obtenerInterconsulta", () => {
  it("devuelve null si no existe", () => {
    expect(obtenerInterconsulta("ic-inexistente")).toBeNull();
  });

  it("devuelve la interconsulta con su paciente", () => {
    const item = obtenerInterconsulta("ic-p-1");
    expect(item).not.toBeNull();
    expect(item!.interconsulta.id).toBe("ic-p-1");
  });
});

describe("obtenerMetricasPriorizacion", () => {
  it("deriva los contadores de las interconsultas revisadas", () => {
    const m = obtenerMetricasPriorizacion();
    expect(m.conteo.revisadas).toBe(12);
    expect(m.conteo.aceptadas).toBe(8);
    expect(m.conteo.rechazadas).toBe(2);
    expect(m.conteo.escaladas).toBe(2);
    expect(m.pendientes).toBe(4);
  });

  it("no marca desviación al arrancar", () => {
    const m = obtenerMetricasPriorizacion();
    expect(m.tasaRechazo).toBeCloseTo(2 / 12);
    expect(m.desviacion).toBe(false);
  });

  it("expone las métricas fijas del modelo", () => {
    expect(obtenerMetricasPriorizacion().modelo.aucRoc).toBe(0.782);
  });
});

describe("obtenerBitacora", () => {
  it("trae entradas de los dos orígenes", () => {
    const origenes = new Set(obtenerBitacora().map((e) => e.origen));
    expect(origenes).toEqual(new Set(["propuesta", "interconsulta"]));
  });

  it("filtra por origen", () => {
    const soloIc = obtenerBitacora("interconsulta");
    expect(soloIc.length).toBeGreaterThan(0);
    expect(soloIc.every((e) => e.origen === "interconsulta")).toBe(true);
  });

  it("ordena de la más reciente a la más antigua", () => {
    const fechas = obtenerBitacora().map((e) => e.registro.fecha);
    expect([...fechas].sort((a, b) => b.localeCompare(a))).toEqual(fechas);
  });

  it("la entrada de interconsulta trae el paciente para poder nombrarlo", () => {
    const entrada = obtenerBitacora("interconsulta")[0];
    if (entrada.origen !== "interconsulta") throw new Error("origen inesperado");
    expect(entrada.paciente.id).toBe(entrada.interconsulta.pacienteId);
  });
});

describe("obtenerResumenNavegacion con interconsultas", () => {
  it("cuenta las pendientes y las de nivel rojo", () => {
    const r = obtenerResumenNavegacion();
    expect(r.interconsultasPendientes).toBe(4);
    expect(r.interconsultasUrgentes).toBe(2);
  });
});

describe("obtenerDetallePaciente con interconsulta previa", () => {
  it("trae la interconsulta que dio origen al episodio", () => {
    const { interconsultas } = obtenerStore();
    const aceptada = interconsultas.find((ic) => ic.decision === "aceptada")!;

    const detalle = obtenerDetallePaciente(aceptada.pacienteId)!;
    expect(detalle.interconsulta).not.toBeNull();
    expect(detalle.interconsulta!.id).toBe(aceptada.id);
  });

  it("es null cuando el episodio no vino de una interconsulta", () => {
    const { interconsultas, episodios } = obtenerStore();
    const conIc = new Set(
      interconsultas.filter((ic) => ic.episodioId !== null).map((ic) => ic.episodioId),
    );
    const sinIc = episodios.find((e) => !conIc.has(e.id));

    expect(sinIc).toBeDefined();
    expect(obtenerDetallePaciente(sinIc!.pacienteId)!.interconsulta).toBeNull();
  });
});
