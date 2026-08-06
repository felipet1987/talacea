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
  esGes: false,
  plazoGesDias: null,
  diasEspera: 55,
  diasSinMovimiento: 4,
  riesgo: "verde",
  ges: { aplica: false, diaActual: null, plazo: null, vencido: false },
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

  it("señala aparte la espera de más de medio año", () => {
    render(<PanelAgentes item={AMBAR} />);
    expect(screen.getByText(/324 días en lista/i)).toBeInTheDocument();
  });

  it("marca el episodio egresado como fuera de espera", () => {
    render(<PanelAgentes item={{ ...VERDE, cerrado: true }} />);
    expect(screen.getByText(/dejó de estar en espera/i)).toBeInTheDocument();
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
