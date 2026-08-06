"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Boton } from "@/components/ui/boton";
import type { DecisionInterconsulta } from "@/lib/dominio/tipos";

export function FormularioRevision({
  interconsultaId,
}: {
  interconsultaId: string;
}) {
  const router = useRouter();
  const idCampo = useId();
  const [justificacion, setJustificacion] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revisar(decision: DecisionInterconsulta) {
    setEnviando(true);
    setError(null);

    // Escalar sin texto igual necesita motivo: la bitácora no puede quedar con
    // un asiento que no explique por qué el caso salió del circuito normal.
    const texto =
      justificacion.trim() ||
      (decision === "escalada" ? "Escalada para segunda opinión" : "");

    try {
      const respuesta = await fetch(`/api/interconsultas/${interconsultaId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(texto ? { decision, justificacion: texto } : { decision }),
      });

      if (!respuesta.ok) {
        const datos = await respuesta.json().catch(() => ({}));
        setError(datos.error ?? "No se pudo registrar la decisión");
        return;
      }

      router.refresh();
    } catch {
      setError("No se pudo conectar con el servidor");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor={idCampo} className="mb-1 block text-xs font-semibold">
          Observaciones o justificación (opcional)
        </label>
        <textarea
          id={idCampo}
          rows={3}
          value={justificacion}
          onChange={(e) => setJustificacion(e.target.value)}
          maxLength={500}
          placeholder="Por ejemplo: paciente joven sin factores de riesgo, conviene seguimiento en atención primaria antes de derivar."
          className="w-full rounded border border-borde bg-superficie p-2 text-sm"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Boton tono="neutro" disabled={enviando} onClick={() => revisar("aceptada")}>
          Aceptar recomendación
        </Boton>
        <Boton tono="rojo" disabled={enviando} onClick={() => revisar("rechazada")}>
          Rechazar recomendación
        </Boton>
        <Boton tono="agente" disabled={enviando} onClick={() => revisar("escalada")}>
          Escalar a segunda opinión
        </Boton>
      </div>

      {error && (
        <span role="alert" className="text-xs text-rojo">
          {error}
        </span>
      )}
    </div>
  );
}
