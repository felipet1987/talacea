import Link from "next/link";
import { notFound } from "next/navigation";
import { MatrizFuentes } from "@/components/matriz-fuentes";
import { RutaHorizontal } from "@/components/ruta-horizontal";
import { TimelineTrazabilidad } from "@/components/timeline-trazabilidad";
import { Chip } from "@/components/ui/chip";
import { Semaforo } from "@/components/ui/semaforo";
import { Tarjeta } from "@/components/ui/tarjeta";
import { esperaLegible } from "@/lib/dominio/espera";
import { formatearRut } from "@/lib/dominio/rut";
import { fechaCorta } from "@/lib/fecha";
import { porcentaje } from "@/lib/numero";
import { obtenerDetallePaciente } from "@/lib/store/consultas";

export default async function PacientePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const detalle = obtenerDetallePaciente(id);

  if (!detalle) notFound();

  const {
    paciente,
    episodio,
    riesgo,
    diasEspera,
    diasSinMovimiento,
    cobertura,
    propuestas,
    cerrado,
    interconsulta,
  } = detalle;
  const pendiente = propuestas.find((p) => p.estado === "pendiente");

  // «Registrado» significa tener respaldo en alguna fuente: es la misma cuenta
  // de la que sale el porcentaje de cobertura, y no puede contradecirla.
  const registrados = cobertura.filas.filter((f) => f.presente).length;

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <header className="flex flex-wrap items-center gap-3">
        <Semaforo riesgo={riesgo} tamano="grande" />
        <div>
          <h1 className="text-lg font-semibold">{paciente.nombre}</h1>
          <p className="text-xs opacity-60">
            {formatearRut(String(paciente.rut))} · {paciente.edad} años · {paciente.prevision}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <Chip>{episodio.especialidad}</Chip>
          <Chip>{episodio.establecimiento}</Chip>
          {cerrado ? (
            // El contador no se detiene con el alta: se rotula por lo que mide
            // y no como la espera final del episodio, que sería falsa.
            <>
              <Chip tono="verde">Egresado</Chip>
              <Chip>{esperaLegible(diasEspera)} desde el ingreso</Chip>
            </>
          ) : (
            <Chip>{esperaLegible(diasEspera)} de espera</Chip>
          )}
        </div>
      </header>

      <Tarjeta
        titulo={`Recorrido · ${registrados} ${
          registrados === 1 ? "hito registrado" : "hitos registrados"
        }`}
      >
        <TimelineTrazabilidad
          hitos={episodio.hitos}
          fuentes={cobertura.columnas}
          diasSinMovimiento={diasSinMovimiento}
          propuesta={pendiente?.accionPropuesta}
        />
      </Tarjeta>

      <Tarjeta titulo="Ruta y cobertura de datos">
        <div className="mb-5">
          <RutaHorizontal cobertura={cobertura} />
        </div>
        <MatrizFuentes cobertura={cobertura} />
        <p className="mt-3 text-xs opacity-60">
          {cobertura.porcentaje}% de la ruta tiene respaldo en alguna fuente ·{" "}
          {cobertura.inconsistencias}{" "}
          {cobertura.inconsistencias === 1
            ? "inconsistencia entre fuentes"
            : "inconsistencias entre fuentes"}
        </p>
      </Tarjeta>

      {interconsulta && (
        <Tarjeta titulo="Priorización previa a la derivación">
          <p className="text-sm">
            Sospecha estimada por el modelo:{" "}
            <span className="font-semibold tabular-nums">
              {porcentaje(interconsulta.prediccion.probabilidadSospecha, 1)}
            </span>
          </p>
          <p className="mt-1 text-xs opacity-70">
            {interconsulta.motivoConsulta} · revisada el{" "}
            {fechaCorta(interconsulta.fechaRevision!)} por el médico contralor.
          </p>
          <Link
            href={`/agentes/priorizador/${interconsulta.id}`}
            className="mt-2 inline-block text-xs underline"
          >
            Ver la revisión completa
          </Link>
        </Tarjeta>
      )}
    </div>
  );
}
