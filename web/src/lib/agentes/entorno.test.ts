import { afterEach, describe, expect, it } from "vitest";
import { corridasAgentesHabilitadas } from "./entorno";

describe("corridasAgentesHabilitadas", () => {
  afterEach(() => {
    delete process.env.CORRIDAS_AGENTES;
  });

  it("está encendida cuando la variable vale '1'", () => {
    process.env.CORRIDAS_AGENTES = "1";
    expect(corridasAgentesHabilitadas()).toBe(true);
  });

  it("está apagada cuando la variable vale otra cosa", () => {
    process.env.CORRIDAS_AGENTES = "0";
    expect(corridasAgentesHabilitadas()).toBe(false);
  });

  it("está apagada por omisión, cuando la variable no está definida", () => {
    delete process.env.CORRIDAS_AGENTES;
    expect(corridasAgentesHabilitadas()).toBe(false);
  });
});
