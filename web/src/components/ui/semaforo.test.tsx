import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Semaforo } from "./semaforo";

describe("Semaforo", () => {
  it("expone el nivel de riesgo como texto accesible", () => {
    render(<Semaforo riesgo="rojo" />);
    expect(screen.getByRole("img", { name: /riesgo rojo/i })).toBeInTheDocument();
  });

  it("usa un color distinto por nivel", () => {
    const { rerender } = render(<Semaforo riesgo="rojo" />);
    const rojo = screen.getByRole("img").className;
    rerender(<Semaforo riesgo="verde" />);
    expect(screen.getByRole("img").className).not.toBe(rojo);
  });
});
