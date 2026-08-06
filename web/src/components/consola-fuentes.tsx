import Link from "next/link";
import { BotonResolver } from "@/components/boton-resolver";
import { Semaforo } from "@/components/ui/semaforo";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { Tarjeta } from "@/components/ui/tarjeta";
import type { FuenteConIncidencias } from "@/lib/store/consultas";

function tiempo(minutos: number | null): string {
  if (minutos === null) return "sin lectura todavía";
  if (minutos < 60) return `última lectura hace ${minutos} min`;
  return `última lectura hace ${Math.floor(minutos / 60)} h`;
}

function registros(cantidad: number): string {
  if (cantidad === 0) return "sin registros";
  return `${cantidad.toLocaleString("es-CL")} ${cantidad === 1 ? "registro" : "registros"}`;
}

export function ConsolaFuentes({ fuentes }: { fuentes: FuenteConIncidencias[] }) {
  const incidencias = fuentes.flatMap((f) =>
    f.incidencias.map((i) => ({ incidencia: i, fuente: f })),
  );

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Link
          href="/agentes/recolector/nueva"
          className="flex items-center justify-center rounded-lg border border-dashed border-agente p-3 text-sm text-agente hover:bg-agente-fondo sm:order-last"
        >
          + Conectar una fuente
        </Link>
        {fuentes.map((fuente) => (
          <div key={fuente.id} className="rounded-lg border border-borde bg-superficie p-3">
            <div className="flex items-center gap-2">
              <Semaforo riesgo={fuente.salud} />
              <span className="text-sm font-medium">
                {fuente.etiqueta}
              </span>
            </div>
            <p className="mt-1 text-xs tabular-nums opacity-60">
              {tiempo(fuente.ultimaLecturaMin)} · {registros(fuente.registros)}
            </p>
            <p className="mt-0.5 text-xs opacity-60">{fuente.detalle}</p>
          </div>
        ))}
      </div>

      <Tarjeta titulo={`Requiere revisión humana · ${incidencias.length}`}>
        {incidencias.length === 0 ? (
          <p className="text-sm opacity-60">
            No hay incidencias abiertas. El Recolector está al día.
          </p>
        ) : (
          <Tabla encabezados={["Estado", "Fuente", "Motivo", "Acción"]}>
            {incidencias.map(({ incidencia, fuente }) => (
              <Fila key={incidencia.id}>
                <Celda className="w-6">
                  <Semaforo riesgo={fuente.salud} />
                </Celda>
                <Celda className="text-xs">{fuente.etiqueta}</Celda>
                <Celda className="text-sm">{incidencia.motivo}</Celda>
                <Celda className="w-24">
                  <BotonResolver incidenciaId={incidencia.id} />
                </Celda>
              </Fila>
            ))}
          </Tabla>
        )}
      </Tarjeta>
    </div>
  );
}
