import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FactoresShap } from "./factores-shap";

const FACTORES = [
  { variable: "Hematuria", peso: 0.35 },
  { variable: "No fumadora", peso: -0.12 },
];

describe("FactoresShap", () => {
  it("nombra cada variable", () => {
    render(<FactoresShap factores={FACTORES} />);
    expect(screen.getByText("Hematuria")).toBeInTheDocument();
    expect(screen.getByText("No fumadora")).toBeInTheDocument();
  });

  it("el signo va en el texto y no solo en el color", () => {
    render(<FactoresShap factores={FACTORES} />);
    expect(screen.getByText("+0,35")).toBeInTheDocument();
    expect(screen.getByText("−0,12")).toBeInTheDocument();
  });

  it("dice en palabras la dirección de cada factor", () => {
    render(<FactoresShap factores={FACTORES} />);
    expect(screen.getByLabelText(/hematuria aumenta el riesgo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/no fumadora disminuye el riesgo/i)).toBeInTheDocument();
  });

  it("ordena por magnitud, no por signo", () => {
    render(
      <FactoresShap
        factores={[
          { variable: "Débil", peso: 0.05 },
          { variable: "Fuerte", peso: -0.4 },
        ]}
      />,
    );
    const filas = screen.getAllByRole("listitem");
    expect(filas[0]).toHaveTextContent("Fuerte");
  });
});
