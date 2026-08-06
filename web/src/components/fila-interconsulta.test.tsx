import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ItemInterconsulta } from "@/lib/store/consultas";
import { FilaInterconsulta } from "./fila-interconsulta";

const ITEM: ItemInterconsulta = {
  interconsulta: {
    id: "ic-p-1",
    pacienteId: "pac-13",
    motivo: "cancer" as const,
    motivoConsulta: "Hematuria persistente, 6 semanas",
    comorbilidades: "Hipertensión arterial",
    laboratorio: { hemoglobina: 9.8, leucocitos: 7.2, creatinina: 1.8 },
    especialidad: "Urología",
    establecimiento: "Hospital Regional",
    prediccion: {
      probabilidadSospecha: 0.72,
      urgencia: "urgente",
      diagnosticos: [{ nombre: "Cáncer de vejiga", probabilidad: 0.65 }],
      factores: [{ variable: "Hematuria", peso: 0.35 }],
    },
    estado: "pendiente",
    decision: null,
    fechaIngreso: "2026-08-01",
    fechaRevision: null,
    justificacion: null,
    episodioId: null,
  },
  paciente: {
    id: "pac-13",
    nombre: "Sergio Iván Moraga Tapia",
    rut: 9345612,
    edad: 58,
    prevision: "FONASA B",
  },
  nivel: "rojo",
};

describe("FilaInterconsulta", () => {
  it("muestra el paciente, el motivo y el puntaje", () => {
    render(<FilaInterconsulta item={ITEM} />);
    expect(screen.getByText(/moraga tapia/i)).toBeInTheDocument();
    expect(screen.getByText(/hematuria persistente/i)).toBeInTheDocument();
    expect(screen.getByText("72%")).toBeInTheDocument();
  });

  it("el nivel no depende solo del color", () => {
    render(<FilaInterconsulta item={ITEM} />);
    expect(screen.getByText(/sospecha alta/i)).toBeInTheDocument();
  });

  it("habla de sospecha y no de prioridad: son ejes distintos", () => {
    // «Prioridad» es de la lista de espera —espera acumulada, tiempo sin
    // movimiento—; aquí el nivel mide cuán probable es la condición sospechada.
    render(<FilaInterconsulta item={ITEM} />);
    expect(screen.queryByText(/prioridad/i)).not.toBeInTheDocument();
  });

  it("enlaza al panel de revisión del caso", () => {
    render(<FilaInterconsulta item={ITEM} />);
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "/agentes/priorizador/ic-p-1",
    );
  });

  it("cuando ya fue revisada muestra la decisión en vez de invitar a revisar", () => {
    render(
      <FilaInterconsulta
        item={{
          ...ITEM,
          interconsulta: {
            ...ITEM.interconsulta,
            estado: "revisada",
            decision: "rechazada",
            fechaRevision: "2026-08-04",
          },
        }}
      />,
    );
    expect(screen.getByText("Rechazada")).toBeInTheDocument();
    expect(screen.queryByText("Pendiente")).not.toBeInTheDocument();
  });
});
