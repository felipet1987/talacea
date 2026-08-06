import { Tabla } from "@/components/ui/tabla";
import { Tarjeta } from "@/components/ui/tarjeta";
import { obtenerPacientes } from "@/lib/api/cliente";
import {
  cumplimientoGlobal,
  cumplimientoPorEspecialidad,
  cumplimientoPorEstablecimiento,
  type FilaCumplimiento,
} from "@/lib/dominio/cumplimiento";
import { porcentaje } from "@/lib/numero";

/** Umbral bajo el cual el cumplimiento de un grupo se destaca. */
const CUMPLIMIENTO_BAJO = 80;

function Cumplimiento({ valor }: { valor: number | null }) {
  if (valor === null) {
    return <span className="text-xs opacity-50">sin casos GES</span>;
  }

  const bajo = valor < CUMPLIMIENTO_BAJO;
  return (
    <span className={`tabular-nums ${bajo ? "font-semibold text-rojo" : ""}`}>
      {porcentaje(valor / 100)}
    </span>
  );
}

function TablaCumplimiento({
  filas,
  encabezado,
}: {
  filas: FilaCumplimiento[];
  encabezado: string;
}) {
  return (
    <Tabla
      encabezados={[
        encabezado,
        "GES en espera",
        "Dentro de plazo",
        "Vencidos",
        "Cumplimiento",
      ]}
    >
      {filas.map((fila) => (
        <tr key={fila.nombre} className="border-t border-borde">
          <td className="py-2">{fila.nombre}</td>
          <td className="py-2 tabular-nums">{fila.gesEnEspera}</td>
          <td className="py-2 tabular-nums">{fila.enPlazo}</td>
          <td className="py-2 tabular-nums">
            {fila.vencidos > 0 ? (
              <span className="font-semibold text-rojo">{fila.vencidos}</span>
            ) : (
              fila.vencidos
            )}
          </td>
          <td className="py-2">
            <Cumplimiento valor={fila.cumplimiento} />
          </td>
        </tr>
      ))}
    </Tabla>
  );
}

export default async function ReportesPage() {
  const episodios = await obtenerPacientes();

  const total = cumplimientoGlobal(episodios);
  const porEspecialidad = cumplimientoPorEspecialidad(episodios);
  const porEstablecimiento = cumplimientoPorEstablecimiento(episodios);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Reportes GES</h1>
        <p className="text-xs opacity-60">
          Cumplimiento de plazos garantizados por especialidad y establecimiento.
          Cuenta solo episodios GES que siguen en espera: uno egresado ya no puede
          vencer un plazo.
        </p>
      </div>

      <Tarjeta titulo="Red asistencial">
        <div className="flex flex-wrap items-baseline gap-x-8 gap-y-3">
          <div>
            <p className="text-xs tracking-wide uppercase opacity-60">Cumplimiento</p>
            <p className="text-3xl font-semibold">
              <Cumplimiento valor={total.cumplimiento} />
            </p>
          </div>
          <div>
            <p className="text-xs tracking-wide uppercase opacity-60">GES en espera</p>
            <p className="text-xl font-semibold tabular-nums">{total.gesEnEspera}</p>
          </div>
          <div>
            <p className="text-xs tracking-wide uppercase opacity-60">Vencidos</p>
            <p className="text-xl font-semibold tabular-nums text-rojo">
              {total.vencidos}
            </p>
          </div>
          <div>
            <p className="text-xs tracking-wide uppercase opacity-60">
              Dentro de plazo
            </p>
            <p className="text-xl font-semibold tabular-nums">{total.enPlazo}</p>
          </div>
        </div>
      </Tarjeta>

      <Tarjeta titulo="Por especialidad">
        <TablaCumplimiento filas={porEspecialidad} encabezado="Especialidad" />
      </Tarjeta>

      <Tarjeta titulo="Por establecimiento">
        <TablaCumplimiento filas={porEstablecimiento} encabezado="Establecimiento" />
      </Tarjeta>

      <p className="text-xs opacity-60">
        Las filas se ordenan por incumplimiento: primero donde más plazos vencidos hay.
        Un grupo sin episodios GES en espera no aparece como 100%, porque no tiene nada
        que garantizar.
      </p>
    </div>
  );
}
