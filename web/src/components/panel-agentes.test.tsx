import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Episodio } from "@/lib/api/contrato";
import { PanelAgentes } from "./panel-agentes";

const VERDE: Episodio = {
  id: "epi-9",
  paciente: {
    id: "pac-9",
    nombre: "Rosa Millaray Coñuepan",
    rut: "12345678-5",
    edadRango: "60-69",
    prevision: "FONASA B",
  },
  especialidad: "Traumatología",
  establecimiento: "Hospital Regional",
  fechaIngreso: "2026-06-11",
  fechaUltimoMovimiento: "2026-08-01",
  diasEspera: 55,
  diasSinMovimiento: 4,
  riesgo: "verde",
  estadoRuta: "derivacion",
  cerrado: false,
};

const AMBAR: Episodio = {
  ...VERDE,
  id: "epi-1",
  diasEspera: 324,
  diasSinMovimiento: 46,
  riesgo: "ambar",
};

describe("PanelAgentes", () => {
  it("no atribuye al nivel señales que no lo determinaron", () => {
    render(<PanelAgentes item={VERDE} />);
    expect(screen.queryByText(/sin ningún movimiento registrado/i)).not.toBeInTheDocument();
  });

  it("lista bajo el nivel las razones que sí lo determinaron", () => {
    render(<PanelAgentes item={AMBAR} />);
    expect(screen.getByText(/46 días sin ningún movimiento/i)).toBeInTheDocument();
  });

  it("nombra el nivel además de pintarlo", () => {
    // El color no puede ser el único canal.
    render(<PanelAgentes item={AMBAR} />);
    expect(screen.getByText(/ámbar/i)).toBeInTheDocument();
  });

  it("no repite la espera como señal aparte: la espera mueve el nivel", () => {
    render(<PanelAgentes item={AMBAR} />);
    expect(screen.queryByText(/en lista/i)).not.toBeInTheDocument();
  });

  it("explica el nivel del egresado por el egreso, y no por la espera", () => {
    // Un egresado sigue acumulando días desde su ingreso, pero es verde: el
    // panel no puede explicar un nivel que el criterio no le dio.
    render(
      <PanelAgentes
        item={{ ...VERDE, diasEspera: 2190, diasSinMovimiento: 90, cerrado: true }}
      />,
    );
    expect(screen.getByText(/ya egresó/i)).toBeInTheDocument();
    expect(screen.queryByText(/umbral crítico/i)).not.toBeInTheDocument();
  });

  it("no afirma que un egresado esperó poco cuando esperó años", () => {
    // El respaldo genérico habla de espera dentro del umbral y de movimiento
    // reciente: para este caso las dos cosas son falsas.
    render(
      <PanelAgentes
        item={{ ...VERDE, diasEspera: 2190, diasSinMovimiento: 90, cerrado: true }}
      />,
    );
    expect(screen.queryByText(/dentro del umbral/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/movimiento reciente/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/nada elevó el nivel/i)).not.toBeInTheDocument();
  });

  it("el respaldo genérico sigue apareciendo cuando sí es cierto", () => {
    // VERDE lleva 55 días de espera y 4 sin movimiento: ahí la frase no miente.
    render(<PanelAgentes item={VERDE} />);
    expect(screen.getByText(/nada elevó el nivel/i)).toBeInTheDocument();
  });

  it("remite a la ficha para la trazabilidad, que no viaja en las listas", () => {
    render(<PanelAgentes item={AMBAR} />);
    expect(screen.getByText(/ficha del paciente/i)).toBeInTheDocument();
  });

  it("invita a elegir un caso cuando no hay ninguno seleccionado", () => {
    render(<PanelAgentes item={null} />);
    expect(screen.getByText(/selecciona/i)).toBeInTheDocument();
  });
});
