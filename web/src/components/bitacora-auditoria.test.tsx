import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { EntradaBitacora } from "@/lib/store/consultas";
import { BitacoraAuditoria } from "./bitacora-auditoria";

const ENTRADAS: EntradaBitacora[] = [
  {
    registro: {
      id: "aud-1",
      fecha: "2026-08-04",
      origen: "propuesta",
      referenciaId: "prop-r-2",
      accion: "Propuesta prop-r-2 aprobada",
      autor: "Gestora de lista de espera",
      detalle: "Se agrega la notificación al CESFAM.",
    },
    origen: "propuesta",
    propuesta: {
      id: "prop-r-2",
      episodioId: "epi-8",
      agente: "contralor",
      motivo: "Episodio con ruta completa",
      accionPropuesta: "Cerrar episodio",
      accionAprobada: "Cerrar episodio y notificar al CESFAM de origen",
      estado: "aprobada",
      resolutor: "Gestora de lista de espera",
      fechaResolucion: "2026-08-04",
      nota: "Se agrega la notificación al CESFAM.",
    },
  },
  {
    registro: {
      id: "aud-ic-9",
      fecha: "2026-08-03",
      origen: "interconsulta",
      referenciaId: "ic-9",
      accion: "Interconsulta ic-9 revisada: rechazada",
      autor: "Médico contralor (Oncología)",
      detalle: "Patrón compatible con la migraña ya en control.",
    },
    origen: "interconsulta",
    interconsulta: {
      id: "ic-9",
      pacienteId: "pac-9",
      motivo: "cancer" as const,
    motivoConsulta: "Cefalea matinal de dos semanas",
      comorbilidades: "Migraña conocida",
      laboratorio: { hemoglobina: 13, leucocitos: 7, creatinina: 1 },
      especialidad: "Neurología",
      establecimiento: "Hospital Regional",
      prediccion: {
        probabilidadSospecha: 0.44,
        urgencia: "semi-urgente",
        diagnosticos: [],
        factores: [],
      },
      estado: "revisada",
      decision: "rechazada",
      fechaIngreso: "2026-07-16",
      fechaRevision: "2026-08-03",
      justificacion: "Patrón compatible con la migraña ya en control.",
      episodioId: null,
    },
    paciente: {
      id: "pac-9",
      nombre: "Patricia Andrea Núñez Bravo",
      rut: 14567890,
      edad: 49,
      prevision: "FONASA B",
    },
  },
];

describe("BitacoraAuditoria", () => {
  it("muestra las dos acciones con su autor", () => {
    render(<BitacoraAuditoria entradas={ENTRADAS} />);
    expect(screen.getByText(/gestora de lista de espera/i)).toBeInTheDocument();
    expect(screen.getByText(/médico contralor/i)).toBeInTheDocument();
  });

  it("la fila de propuesta conserva lo propuesto y lo aprobado", () => {
    render(<BitacoraAuditoria entradas={ENTRADAS} />);
    expect(screen.getByText("Cerrar episodio")).toBeInTheDocument();
    expect(
      screen.getByText("Cerrar episodio y notificar al CESFAM de origen"),
    ).toBeInTheDocument();
    expect(screen.getByText(/modificada por una persona/i)).toBeInTheDocument();
  });

  it("la fila de interconsulta nombra al paciente y su puntaje", () => {
    render(<BitacoraAuditoria entradas={ENTRADAS} />);
    expect(screen.getByText(/núñez bravo/i)).toBeInTheDocument();
    expect(screen.getByText(/44%/)).toBeInTheDocument();
  });

  it("si no hay asientos lo dice en vez de mostrar una tabla vacía", () => {
    render(<BitacoraAuditoria entradas={[]} />);
    expect(screen.getByText(/todavía no se ha registrado/i)).toBeInTheDocument();
  });
});
