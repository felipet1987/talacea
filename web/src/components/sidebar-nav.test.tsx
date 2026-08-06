import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ResumenNavegacion } from "@/lib/store/consultas";
import { SidebarNav } from "./sidebar-nav";

const usePathname = vi.fn();
vi.mock("next/navigation", () => ({ usePathname: () => usePathname() }));

const RESUMEN: ResumenNavegacion = {
  pendientes: 8,
  porRiesgo: { rojo: 4, ambar: 3, verde: 1 },
  incidencias: 5,
  masApremiante: {
    especialidad: "Traumatología",
    diaActual: 58,
    plazo: 60,
    diasSinMovimiento: 42,
    esGes: true,
  },
  interconsultasPendientes: 4,
  interconsultasUrgentes: 2,
};

describe("SidebarNav", () => {
  beforeEach(() => {
    usePathname.mockReturnValue("/cola");
  });

  it("agrupa los enlaces como en el wireframe", () => {
    render(<SidebarNav resumen={RESUMEN} />);
    expect(screen.getByText("Agentes")).toBeInTheDocument();
    expect(screen.getByText("Gestión")).toBeInTheDocument();
  });

  it("nombra los destinos de los agentes por lo que contienen", () => {
    render(<SidebarNav resumen={RESUMEN} />);
    expect(screen.getByRole("link", { name: /^fuentes/i })).toHaveAttribute(
      "href",
      "/agentes/recolector",
    );
    expect(screen.getByRole("link", { name: /^alertas/i })).toHaveAttribute(
      "href",
      "/agentes/contralor",
    );
  });

  it("muestra la cantidad pendiente en aprobaciones", () => {
    render(<SidebarNav resumen={RESUMEN} />);
    expect(
      screen.getByRole("link", { name: /aprobaciones, 8 sin resolver/i }),
    ).toBeInTheDocument();
  });

  it("la cifra se anuncia con su significado, no pegada a la etiqueta", () => {
    render(<SidebarNav resumen={RESUMEN} />);
    expect(
      screen.getByRole("link", { name: /fuentes, 5 incidencias abiertas/i }),
    ).toBeInTheDocument();
  });

  it("omite la cifra cuando no hay nada que atender", () => {
    render(
      <SidebarNav
        resumen={{ ...RESUMEN, incidencias: 0 }}
      />,
    );
    const fuentes = screen.getByRole("link", { name: /^fuentes$/i });
    expect(fuentes).toBeInTheDocument();
  });

  it("marca la ruta activa", () => {
    render(<SidebarNav resumen={RESUMEN} />);
    const activo = screen.getByRole("link", { name: /mi cola/i });
    expect(activo).toHaveAttribute("aria-current", "page");
  });

  it("marca activo el enlace de Pacientes en una ruta anidada", () => {
    usePathname.mockReturnValue("/pacientes/pac-1");
    render(<SidebarNav resumen={RESUMEN} />);
    const activo = screen.getByRole("link", { name: /^pacientes/i });
    expect(activo).toHaveAttribute("aria-current", "page");
  });

  it("el medidor describe la cola para quien no ve el color", () => {
    render(<SidebarNav resumen={RESUMEN} />);
    expect(
      screen.getByRole("img", { name: /4 en rojo, 3 en ámbar, 1 en verde/i }),
    ).toBeInTheDocument();
  });

  it("el medidor rotula el caso con menos margen", () => {
    render(<SidebarNav resumen={RESUMEN} />);
    expect(screen.getByText(/Traumatología, día 58 de 60/)).toBeInTheDocument();
  });

  it("dice que la cola está al día cuando no queda nada", () => {
    render(
      <SidebarNav
        resumen={{
          pendientes: 0,
          porRiesgo: { rojo: 0, ambar: 0, verde: 0 },
          incidencias: 0,
          masApremiante: null,
          interconsultasPendientes: 0,
          interconsultasUrgentes: 0,
        }}
      />,
    );
    expect(screen.getByText(/la cola está al día/i)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("el botón de secciones despliega el menú en pantallas chicas", async () => {
    render(<SidebarNav resumen={RESUMEN} />);
    const boton = screen.getByRole("button", { name: /secciones/i });
    expect(boton).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(boton);
    expect(boton).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: /cerrar/i })).toBeInTheDocument();
  });

  it("al elegir un destino el menú se cierra solo", async () => {
    render(<SidebarNav resumen={RESUMEN} />);
    await userEvent.click(screen.getByRole("button", { name: /secciones/i }));

    await userEvent.click(screen.getByRole("link", { name: /^pacientes/i }));
    expect(screen.getByRole("button", { name: /secciones/i })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });
});

describe("enlace al Priorizador", () => {
  it("enlaza a la priorización con las interconsultas pendientes", () => {
    render(<SidebarNav resumen={RESUMEN} />);
    const enlace = screen.getByRole("link", {
      name: /priorización, 4 interconsultas pendientes/i,
    });
    expect(enlace).toHaveAttribute("href", "/agentes/priorizador");
  });
});
