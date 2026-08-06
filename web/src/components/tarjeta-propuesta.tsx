"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Boton } from "@/components/ui/boton";
import { Chip } from "@/components/ui/chip";
import { Semaforo } from "@/components/ui/semaforo";
import { esperaLegible } from "@/lib/dominio/espera";
import type { ItemColaPendiente } from "@/lib/store/consultas";

export function TarjetaPropuesta({ item }: { item: ItemColaPendiente }) {
  const router = useRouter();
  const propuesta = item.propuesta;

  const [editando, setEditando] = useState(false);
  const [accion, setAccion] = useState(propuesta.accionPropuesta);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resolver(estado: "aprobada" | "rechazada") {
    setEnviando(true);
    setError(null);

    // Solo se envía `accion` si la persona efectivamente editó el texto.
    const cuerpo: Record<string, string> = { estado };
    if (estado === "aprobada" && accion !== propuesta.accionPropuesta) {
      cuerpo.accion = accion;
    }

    try {
      const respuesta = await fetch(`/api/propuestas/${propuesta.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(cuerpo),
      });

      if (!respuesta.ok) {
        const datos = await respuesta.json().catch(() => ({}));
        setError(datos.error ?? "No se pudo resolver la propuesta");
        return;
      }

      router.refresh();
    } catch {
      setError("No se pudo conectar con el servidor. La propuesta sigue pendiente.");
    } finally {
      setEnviando(false);
    }
  }

  const borde =
    item.riesgo === "rojo"
      ? "border-l-rojo"
      : item.riesgo === "ambar"
        ? "border-l-ambar"
        : "border-l-verde";

  return (
    <article
      className={`rounded-lg border border-borde border-l-4 bg-superficie p-3 ${borde}`}
    >
      <header className="flex flex-wrap items-center gap-2 text-sm">
        <Semaforo riesgo={item.riesgo} />
        <span className="font-medium">{item.paciente.nombre}</span>
        <span className="text-xs opacity-60">
          {esperaLegible(item.diasEspera)} en espera · sin movimiento{" "}
          {item.diasSinMovimiento} días
        </span>
        <span className="ml-auto text-xs opacity-60">{item.episodio.especialidad}</span>
      </header>

      <div className="mt-2 flex flex-wrap items-start gap-2 rounded-md bg-agente-fondo p-2">
        <Chip tono="agente">Contralor</Chip>

        <div className="min-w-48 flex-1">
          <p className="text-sm">{propuesta.motivo}</p>

          {editando ? (
            <label className="mt-1 block">
              <span className="text-xs opacity-60">Acción</span>
              <input
                type="text"
                value={accion}
                onChange={(e) => setAccion(e.target.value)}
                className="mt-0.5 w-full rounded border border-agente bg-superficie px-2 py-1 text-sm"
              />
            </label>
          ) : (
            <p className="mt-1 text-xs opacity-70">Propone: {accion}</p>
          )}
        </div>

        <div className="flex gap-1.5">
          <Boton tono="agente" disabled={enviando} onClick={() => resolver("aprobada")}>
            Aprobar
          </Boton>
          {!editando && (
            <Boton disabled={enviando} onClick={() => setEditando(true)}>
              Editar
            </Boton>
          )}
          <Boton tono="rojo" disabled={enviando} onClick={() => resolver("rechazada")}>
            Rechazar
          </Boton>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-xs text-rojo">
          {error}
        </p>
      )}
    </article>
  );
}
