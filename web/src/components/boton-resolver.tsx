"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Boton } from "@/components/ui/boton";

export function BotonResolver({ incidenciaId }: { incidenciaId: string }) {
  const router = useRouter();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resolver() {
    setEnviando(true);
    setError(null);

    try {
      const respuesta = await fetch(`/api/incidencias/${incidenciaId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ estado: "resuelta" }),
      });

      if (!respuesta.ok) {
        const datos = await respuesta.json().catch(() => ({}));
        setError(datos.error ?? "No se pudo resolver");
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
    <div className="flex flex-col items-end gap-1">
      <Boton onClick={resolver} disabled={enviando}>
        Resolver
      </Boton>
      {error && (
        <span role="alert" className="text-xs text-rojo">
          {error}
        </span>
      )}
    </div>
  );
}
