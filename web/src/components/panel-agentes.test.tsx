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

  it("marca el episodio egresado como fuera de espera", () => {
    render(<PanelAgentes item={{ ...VERDE, cerrado: true }} />);
    expect(screen.getByText(/dejó de estar en espera/i)).toBeInTheDocument();
  });

  it("no le atribuye espera crítica a un caso que ya egresó", () => {
    // Un egresado sigue acumulando días desde su ingreso, pero es verde: el
    // panel no puede explicar un nivel que el criterio no le dio.
    render(
      <PanelAgentes
        item={{ ...VERDE, diasEspera: 2190, diasSinMovimiento: 90, cerrado: true }}
      />,
    );
    expect(screen.queryByText(/umbral crítico/i)).not.toBeInTheDocument();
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
