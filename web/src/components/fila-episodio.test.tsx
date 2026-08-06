import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Episodio } from "@/lib/api/contrato";
import { FilaEpisodio } from "./fila-episodio";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const ITEM: Episodio = {
  id: "epi-8",
  paciente: {
    id: "pac-8",
    nombre: "Jorge Enrique Cárdenas Soto",
    rut: "7654321-6",
    edadRango: "70-79",
    prevision: "FONASA A",
  },
  especialidad: "Nefrología",
  establecimiento: "Hospital Regional",
  fechaIngreso: "2026-03-18",
  fechaUltimoMovimiento: "2026-07-30",
  diasEspera: 140,
  diasSinMovimiento: 6,
  riesgo: "verde",
  estadoRuta: "en_espera",
  cerrado: false,
};

function pintar(item: Episodio, accion?: ReactNode) {
  render(
    <table>
      <tbody>
        <FilaEpisodio item={item} accion={accion} />
      </tbody>
    </table>,
  );
}

describe("FilaEpisodio", () => {
  it("imprime el nivel como texto, no solo como color", () => {
    pintar({ ...ITEM, riesgo: "rojo" });
    expect(screen.getByText("Rojo")).toBeInTheDocument();
  });

  it("muestra los días de espera de un episodio abierto", () => {
    pintar(ITEM);
    expect(screen.getByText("140 días")).toBeInTheDocument();
    expect(screen.queryByText("Egresado")).not.toBeInTheDocument();
  });

  it("marca el episodio egresado en vez de exhibir la espera en presente", () => {
    pintar({ ...ITEM, cerrado: true });
    expect(screen.getByText("Egresado")).toBeInTheDocument();
    expect(screen.getByText("140 días desde el ingreso")).toBeInTheDocument();
    expect(screen.queryByText("140 días")).not.toBeInTheDocument();
  });

  it("no afirma que el egresado esperó lo que su contador lleva acumulado", () => {
    // El contador sigue corriendo tras el alta: quien esperó 300 días y egresó
    // aparecería un año después con «1,2 años en total», que es falso. Lo que
    // el número mide es el tiempo transcurrido desde el ingreso, y así se dice.
    pintar({ ...ITEM, diasEspera: 1500, cerrado: true });
    expect(screen.getByText("4,1 años desde el ingreso")).toBeInTheDocument();
    expect(screen.queryByText(/en total/)).not.toBeInTheDocument();
  });

  it("no agrega ninguna celda extra cuando no se pasa una acción", () => {
    pintar(ITEM);
    expect(screen.getAllByRole("cell")).toHaveLength(4);
  });

  it("agrega una celda al final con la acción recibida", () => {
    pintar(ITEM, <a href="/listas?caso=epi-8">¿por qué?</a>);
    const celdas = screen.getAllByRole("cell");
    expect(celdas).toHaveLength(5);
    expect(celdas[4]).toHaveTextContent("¿por qué?");
  });

  it("una espera de años no se escribe en días", () => {
    pintar({ ...ITEM, diasEspera: 2190 });
    expect(screen.getByText("6 años")).toBeInTheDocument();
    expect(screen.queryByText("2190 días")).not.toBeInTheDocument();
  });
});
