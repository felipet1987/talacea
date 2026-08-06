import Link from "next/link";
import { BitacoraAuditoria } from "@/components/bitacora-auditoria";
import { Tarjeta } from "@/components/ui/tarjeta";
import type { OrigenAuditoria } from "@/lib/dominio/tipos";
import {
  contarPendientes,
  obtenerBitacora,
  obtenerMetricasPriorizacion,
} from "@/lib/store/consultas";

const FILTROS: Array<{ valor: OrigenAuditoria | undefined; etiqueta: string }> = [
  { valor: undefined, etiqueta: "Todo" },
  { valor: "propuesta", etiqueta: "Propuestas" },
  { valor: "interconsulta", etiqueta: "Interconsultas" },
];

export default async function AprobacionesPage({
  searchParams,
}: {
  searchParams: Promise<{ origen?: string }>;
}) {
  const { origen } = await searchParams;
  // Un valor de origen desconocido se ignora en vez de vaciar la tabla.
  const activo = FILTROS.find((f) => f.valor === origen)?.valor;

  const entradas = obtenerBitacora(activo);
  const pendientes = contarPendientes();
  const { pendientes: interconsultasPendientes } = obtenerMetricasPriorizacion();

  return (
    <div className="flex max-w-5xl flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Aprobaciones</h1>
        <p className="text-xs opacity-60">
          {pendientes} {pendientes === 1 ? "propuesta" : "propuestas"} y{" "}
          {interconsultasPendientes}{" "}
          {interconsultasPendientes === 1 ? "interconsulta" : "interconsultas"} sin
          resolver · {entradas.length}{" "}
          {entradas.length === 1 ? "decisión registrada" : "decisiones registradas"}
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FILTROS.map((filtro) => (
          <Link
            key={filtro.etiqueta}
            href={
              filtro.valor ? `/aprobaciones?origen=${filtro.valor}` : "/aprobaciones"
            }
            aria-current={activo === filtro.valor ? "page" : undefined}
            className={`rounded-full border px-2.5 py-0.5 text-xs ${
              activo === filtro.valor
                ? "border-tinta bg-tinta text-papel"
                : "border-tinta/40 opacity-70"
            }`}
          >
            {filtro.etiqueta}
          </Link>
        ))}
      </div>

      <Tarjeta titulo="Registro de auditoría">
        <BitacoraAuditoria entradas={entradas} />
      </Tarjeta>
    </div>
  );
}
