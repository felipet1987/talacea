import { beforeEach, describe, expect, it } from "vitest";
import { reiniciarStore } from "@/lib/store/store";
import {
  esquemaEpisodio,
  esquemaFicha,
  esquemaFuente,
  esquemaIncidencia,
  esquemaItemCola,
  esquemaListas,
  esquemaMetricas,
  esquemaPropuesta,
} from "./contrato";
import {
  obtenerCola,
  obtenerFicha,
  obtenerFuentes,
  obtenerIncidencias,
  obtenerListas,
  obtenerMetricas,
  obtenerPacientes,
  obtenerPropuestas,
} from "./mock";

const HOY = new Date("2026-08-05T12:00:00Z");

beforeEach(() => reiniciarStore(HOY));

describe("los datos mock respetan el contrato", () => {
  it("las métricas calzan con su esquema", async () => {
    expect(esquemaMetricas.safeParse(await obtenerMetricas()).success).toBe(true);
  });

  it("cada episodio de pacientes calza con su esquema", async () => {
    const episodios = await obtenerPacientes();
    expect(episodios.length).toBeGreaterThan(0);
    expect(esquemaEpisodio.array().safeParse(episodios).success).toBe(true);
  });

  it("las listas calzan con su esquema", async () => {
    expect(esquemaListas.safeParse(await obtenerListas()).success).toBe(true);
  });

  it("la ficha de un paciente calza con su esquema", async () => {
    const [episodio] = await obtenerPacientes();
    expect(esquemaFicha.safeParse(await obtenerFicha(episodio.paciente.id)).success).toBe(
      true,
    );
  });

  it("la cola, las fuentes, las incidencias y las propuestas calzan", async () => {
    expect(esquemaItemCola.array().safeParse(await obtenerCola()).success).toBe(true);
    expect(esquemaFuente.array().safeParse(await obtenerFuentes()).success).toBe(true);
    expect(
      esquemaIncidencia.array().safeParse(await obtenerIncidencias()).success,
    ).toBe(true);
    expect(esquemaPropuesta.array().safeParse(await obtenerPropuestas()).success).toBe(
      true,
    );
  });
});

describe("la traducción del dominio al contrato", () => {
  it("nulifica los campos GES cuando el episodio no es GES", async () => {
    const noGes = (await obtenerPacientes()).filter((e) => !e.ges.aplica);
    expect(noGes.length).toBeGreaterThan(0);
    // El dominio rellena con 0; el contrato exige null, porque el día 0 de un
    // plazo GES es un valor legítimo y confundirlos falsearía un vencimiento.
    for (const episodio of noGes) {
      expect(episodio.ges.diaActual).toBeNull();
      expect(episodio.ges.plazo).toBeNull();
    }
  });

  it("conserva el día GES cuando sí aplica", async () => {
    const conGes = (await obtenerPacientes()).filter((e) => e.ges.aplica);
    expect(conGes.length).toBeGreaterThan(0);
    for (const episodio of conGes) {
      expect(typeof episodio.ges.diaActual).toBe("number");
      expect(typeof episodio.ges.plazo).toBe("number");
    }
  });

  it("publica el RUT canónico, con dígito verificador y sin separadores", async () => {
    for (const { paciente } of await obtenerPacientes()) {
      expect(paciente.rut).toMatch(/^\d+[\dK]$/);
    }
  });

  it("expresa la edad como tramo de una década", async () => {
    for (const { paciente } of await obtenerPacientes()) {
      expect(paciente.edadRango).toMatch(/^\d+0-\d+9$/);
    }
  });

  it("mantiene `cerrado` de acuerdo con `estadoRuta`", async () => {
    const episodios = await obtenerPacientes();
    expect(episodios.some((e) => e.cerrado)).toBe(true);
    for (const episodio of episodios) {
      expect(episodio.cerrado).toBe(episodio.estadoRuta === "egresado");
    }
  });

  it("cuenta en espera solo los episodios no cerrados", async () => {
    const metricas = await obtenerMetricas();
    const abiertos = (await obtenerPacientes()).filter((e) => !e.cerrado);
    expect(metricas.enEspera).toBe(abiertos.length);
  });

  it("reparte cada especialidad entre en espera y cerrados", async () => {
    const { especialidades, items } = await obtenerListas();
    for (const especialidad of especialidades) {
      const grupo = items.filter((e) => e.especialidad === especialidad.nombre);
      expect(especialidad.enEspera + especialidad.cerrados).toBe(grupo.length);
    }
  });

  it("filtra las listas por especialidad", async () => {
    const { especialidades } = await obtenerListas();
    const elegida = especialidades[0].nombre;
    const { items } = await obtenerListas(elegida);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((e) => e.especialidad === elegida)).toBe(true);
  });

  it("ordena por riesgo y, a igual riesgo, por espera descendente", async () => {
    const orden = { rojo: 0, ambar: 1, verde: 2 } as const;
    const episodios = await obtenerPacientes();
    for (let i = 1; i < episodios.length; i++) {
      const previo = episodios[i - 1];
      const actual = episodios[i];
      expect(orden[previo.riesgo]).toBeLessThanOrEqual(orden[actual.riesgo]);
      if (previo.riesgo === actual.riesgo) {
        expect(previo.diasEspera).toBeGreaterThanOrEqual(actual.diasEspera);
      }
    }
  });

  it("entrega la última lectura de una fuente como instante absoluto", async () => {
    const fuentes = await obtenerFuentes();
    expect(fuentes.length).toBeGreaterThan(0);
    for (const fuente of fuentes) {
      if (fuente.ultimaLectura === null) continue;
      const leida = new Date(fuente.ultimaLectura);
      expect(Number.isNaN(leida.getTime())).toBe(false);
      expect(leida.getTime()).toBeLessThanOrEqual(HOY.getTime());
    }
  });

  it("solo deja en la cola episodios con propuestas", async () => {
    const cola = await obtenerCola();
    expect(cola.length).toBeGreaterThan(0);
    expect(cola.every((item) => item.propuestas.length > 0)).toBe(true);
  });

  it("filtra la cola por riesgo", async () => {
    const rojos = await obtenerCola("rojo");
    expect(rojos.every((item) => item.episodio.riesgo === "rojo")).toBe(true);
  });

  it("acompaña cada hito de la ficha con las fuentes que lo respaldan", async () => {
    const [episodio] = await obtenerPacientes();
    const ficha = await obtenerFicha(episodio.paciente.id);
    expect(ficha.episodios.length).toBeGreaterThan(0);
    for (const suyo of ficha.episodios) {
      expect(suyo.cobertura.length).toBeGreaterThan(0);
    }
  });

  it("falla al pedir la ficha de un paciente inexistente", async () => {
    await expect(obtenerFicha("no-existe")).rejects.toThrow();
  });
});
