"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { MedidorPlazo } from "@/components/medidor-plazo";
import type { ResumenNavegacion } from "@/lib/store/consultas";

interface Enlace {
  href: string;
  etiqueta: string;
  /**
   * Cuántos casos esperan detrás de este destino, si aplica. `descripcion`
   * es lo que oye quien usa lector de pantalla: la cifra sola, pegada a la
   * etiqueta, se leería como "Fuentes5".
   */
  cifra?: (r: ResumenNavegacion) => {
    valor: number;
    urgente: boolean;
    descripcion: string;
  };
}

const GRUPOS: Array<{ titulo: string | null; enlaces: Enlace[] }> = [
  {
    titulo: null,
    enlaces: [
      { href: "/", etiqueta: "Dashboard" },
      {
        href: "/cola",
        etiqueta: "Mi cola",
        cifra: (r) => ({
          valor: r.pendientes,
          urgente: r.porRiesgo.rojo > 0,
          descripcion: `${r.pendientes} ${r.pendientes === 1 ? "propuesta pendiente" : "propuestas pendientes"}`,
        }),
      },
      { href: "/listas", etiqueta: "Listas de espera" },
      { href: "/pacientes", etiqueta: "Pacientes" },
    ],
  },
  {
    titulo: "Agentes",
    enlaces: [
      {
        href: "/agentes/recolector",
        etiqueta: "Fuentes",
        cifra: (r) => ({
          valor: r.incidencias,
          urgente: false,
          descripcion: `${r.incidencias} ${r.incidencias === 1 ? "incidencia abierta" : "incidencias abiertas"}`,
        }),
      },
      {
        href: "/agentes/contralor",
        etiqueta: "Alertas",
        cifra: (r) => ({
          valor: r.porRiesgo.rojo,
          urgente: r.porRiesgo.rojo > 0,
          descripcion: `${r.porRiesgo.rojo} ${r.porRiesgo.rojo === 1 ? "caso en rojo" : "casos en rojo"}`,
        }),
      },
      {
        href: "/agentes/priorizador",
        etiqueta: "Priorización",
        cifra: (r) => ({
          valor: r.interconsultasPendientes,
          urgente: r.interconsultasUrgentes > 0,
          descripcion: `${r.interconsultasPendientes} ${
            r.interconsultasPendientes === 1
              ? "interconsulta pendiente"
              : "interconsultas pendientes"
          }`,
        }),
      },
      {
        href: "/aprobaciones",
        etiqueta: "Aprobaciones",
        cifra: (r) => ({
          valor: r.pendientes,
          urgente: false,
          descripcion: `${r.pendientes} sin resolver`,
        }),
      },
    ],
  },
  {
    titulo: "Gestión",
    enlaces: [
      { href: "/reportes", etiqueta: "Reportes GES" },
      { href: "/reglas", etiqueta: "Reglas de priorización" },
    ],
  },
];

function esActivo(href: string, ruta: string): boolean {
  // Se compara contra el segmento completo: `startsWith` a secas haría que
  // /reportes-anexo marcara activo el enlace de /reportes.
  if (href === "/") return ruta === "/";
  return ruta === href || ruta.startsWith(`${href}/`);
}

export function SidebarNav({ resumen }: { resumen: ResumenNavegacion }) {
  const ruta = usePathname();
  const [abierto, setAbierto] = useState(false);

  const enlaces = (
    <>
      {GRUPOS.map((grupo) => (
        <div key={grupo.titulo ?? "principal"} className="mb-3">
          {grupo.titulo && (
            <p className="mb-1 text-xs tracking-wide uppercase opacity-50">
              {grupo.titulo}
            </p>
          )}
          {grupo.enlaces.map((enlace) => {
            const activo = esActivo(enlace.href, ruta);
            const cifra = enlace.cifra?.(resumen);
            const mostrar = cifra && cifra.valor > 0;

            return (
              <Link
                key={enlace.href}
                href={enlace.href}
                onClick={() => setAbierto(false)}
                aria-current={activo ? "page" : undefined}
                aria-label={
                  mostrar ? `${enlace.etiqueta}, ${cifra.descripcion}` : undefined
                }
                className={`flex items-center gap-2 rounded px-2 py-1 text-sm ${
                  activo ? "bg-tinta text-papel" : "hover:bg-tinta/5"
                }`}
              >
                <span className="min-w-0 flex-1 truncate">{enlace.etiqueta}</span>
                {mostrar && (
                  <span
                    aria-hidden
                    className={`shrink-0 text-xs tabular-nums ${
                      activo
                        ? "opacity-80"
                        : cifra.urgente
                          ? "font-semibold text-rojo"
                          : "opacity-60"
                    }`}
                  >
                    {cifra.valor}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </>
  );

  return (
    <nav
      aria-label="Secciones"
      className="shrink-0 border-b border-tinta p-4 md:w-56 md:border-r md:border-b-0"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-base font-semibold">Red Asistencial</p>
        <button
          type="button"
          onClick={() => setAbierto((a) => !a)}
          aria-expanded={abierto}
          aria-controls="secciones"
          className="rounded border border-tinta/40 px-2 py-1 text-xs md:hidden"
        >
          {abierto ? "Cerrar" : "Secciones"}
        </button>
      </div>

      <div className="mt-3">
        <MedidorPlazo resumen={resumen} />
      </div>

      <div id="secciones" className={abierto ? "block" : "hidden md:block"}>
        {enlaces}
      </div>
    </nav>
  );
}
