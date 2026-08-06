export function KpiCard({
  etiqueta,
  valor,
  detalle,
  alerta = false,
}: {
  etiqueta: string;
  valor: string;
  detalle?: string;
  alerta?: boolean;
}) {
  return (
    <div className="rounded-lg border border-borde bg-superficie p-3">
      <p className="text-xs tracking-wide uppercase opacity-60">{etiqueta}</p>
      <p className={`mt-1 text-2xl font-semibold ${alerta ? "text-rojo" : ""}`}>
        {valor}
      </p>
      {detalle && <p className="mt-0.5 text-xs opacity-60">{detalle}</p>}
    </div>
  );
}
