"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Boton } from "@/components/ui/boton";

/** Igual que `idDesdeNombre` del servidor, para anticipar el id mientras se escribe. */
function previsualizarId(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function FormularioFuente() {
  const router = useRouter();

  const [nombre, setNombre] = useState("");
  const [etiqueta, setEtiqueta] = useState("");
  const [detalle, setDetalle] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const id = previsualizarId(nombre);

  async function conectar(evento: React.FormEvent) {
    evento.preventDefault();
    setEnviando(true);
    setError(null);

    try {
      const respuesta = await fetch("/api/fuentes", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          nombre,
          etiqueta,
          ...(detalle.trim() ? { detalle } : {}),
        }),
      });

      if (!respuesta.ok) {
        const datos = await respuesta.json().catch(() => ({}));
        setError(datos.error ?? "No se pudo conectar la fuente");
        return;
      }

      router.push("/agentes/recolector");
      router.refresh();
    } catch {
      setError("No se pudo conectar con el servidor. La fuente no se guardó.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={conectar} className="flex max-w-xl flex-col gap-4">
      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Nombre completo</span>
        <span className="text-xs opacity-60">
          Como se lee fuera de una tabla. Por ejemplo, Laboratorio clínico.
        </span>
        <input
          required
          maxLength={80}
          value={etiqueta}
          onChange={(e) => setEtiqueta(e.target.value)}
          className="rounded border border-borde bg-superficie px-2 py-1.5 text-sm"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Nombre corto</span>
        <span className="text-xs opacity-60">
          El que cabe en el encabezado de la matriz de trazabilidad. Hasta 12
          caracteres.
        </span>
        <input
          required
          maxLength={12}
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          className="rounded border border-borde bg-superficie px-2 py-1.5 text-sm"
        />
        {id && (
          <span className="text-xs opacity-60">
            Los hitos la citarán como <code className="font-mono">{id}</code>
          </span>
        )}
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium">Qué entrega</span>
        <span className="text-xs opacity-60">Opcional.</span>
        <input
          maxLength={200}
          value={detalle}
          onChange={(e) => setDetalle(e.target.value)}
          className="rounded border border-borde bg-superficie px-2 py-1.5 text-sm"
        />
      </label>

      <p className="rounded border border-borde bg-superficie p-3 text-xs opacity-70">
        La fuente queda registrada en el catálogo, sin lectura todavía: aparece en
        ámbar hasta que el Recolector lea de ella por primera vez, y su columna en
        la matriz de trazabilidad queda vacía hasta que aporte hitos.
      </p>

      <div className="flex items-center gap-2">
        <Boton type="submit" tono="agente" disabled={enviando}>
          {enviando ? "Conectando…" : "Conectar fuente"}
        </Boton>
        <Boton type="button" onClick={() => router.back()} disabled={enviando}>
          Cancelar
        </Boton>
      </div>

      {error && (
        <p role="alert" className="text-xs text-rojo">
          {error}
        </p>
      )}
    </form>
  );
}
