import Link from "next/link";
import { notFound } from "next/navigation";
import { FactoresShap } from "@/components/factores-shap";
import { FormularioRevision } from "@/components/formulario-revision";
import { Chip } from "@/components/ui/chip";
import { Semaforo } from "@/components/ui/semaforo";
import { Tarjeta } from "@/components/ui/tarjeta";
import { formatearRut } from "@/lib/dominio/rut";
import {
  ETIQUETA_DECISION,
  ETIQUETA_MOTIVO,
  ETIQUETA_URGENCIA,
  type Riesgo,
} from "@/lib/dominio/tipos";
import { fechaCorta } from "@/lib/fecha";
import { decimal, porcentaje } from "@/lib/numero";
import { obtenerInterconsulta } from "@/lib/store/consultas";

const ETIQUETA_SOSPECHA: Record<Riesgo, string> = {
  rojo: "Sospecha alta",
  ambar: "Sospecha media",
  verde: "Sospecha baja",
};

export default async function RevisionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const item = obtenerInterconsulta(id);
  if (!item) notFound();

  const { interconsulta: ic, paciente, nivel } = item;

  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <Link href="/agentes/priorizador" className="text-xs underline opacity-70">
        Volver a la cola
      </Link>

      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold">{paciente.nombre}</h1>
        <span className="text-xs opacity-60">
          {formatearRut(String(paciente.rut))} · {paciente.edad} años ·{" "}
          {paciente.prevision}
        </span>
        {ic.estado === "pendiente" ? (
          <Chip tono="ambar">Pendiente de revisión</Chip>
        ) : (
          <Chip tono="neutro">{ETIQUETA_DECISION[ic.decision!]}</Chip>
        )}
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <Tarjeta titulo="Presentación clínica">
          <p className="text-sm">{ic.motivoConsulta}</p>
          <dl className="mt-3 flex flex-col gap-1 text-xs">
            <div className="flex gap-2">
              <dt className="opacity-60">Comorbilidades:</dt>
              <dd>{ic.comorbilidades}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="opacity-60">Derivada el:</dt>
              <dd>{fechaCorta(ic.fechaIngreso)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="opacity-60">Motivo de derivación:</dt>
              <dd>{ETIQUETA_MOTIVO[ic.motivo]}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="opacity-60">Especialidad solicitada:</dt>
              <dd>{ic.especialidad}</dd>
            </div>
          </dl>
          <div className="mt-3 border-t border-borde pt-2 font-mono text-xs opacity-80">
            Hb {decimal(ic.laboratorio.hemoglobina, 1)} g/dL · Leucocitos{" "}
            {decimal(ic.laboratorio.leucocitos, 1)} ×10³/µL · Creatinina{" "}
            {decimal(ic.laboratorio.creatinina, 1)} mg/dL
          </div>
        </Tarjeta>

        <Tarjeta titulo="Predicción del modelo">
          <div className="flex flex-wrap items-baseline gap-3">
            <span className="text-3xl font-semibold tabular-nums">
              {porcentaje(ic.prediccion.probabilidadSospecha, 1)}
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs">
              <Semaforo riesgo={nivel} />
              {ETIQUETA_SOSPECHA[nivel]}
            </span>
          </div>
          <p className="mt-1 text-xs opacity-60">
            {ETIQUETA_MOTIVO[ic.motivo]} · categoría{" "}
            {ETIQUETA_URGENCIA[ic.prediccion.urgencia]}
          </p>

          {ic.prediccion.diagnosticos.length > 0 && (
            <>
              <p className="mt-4 text-xs tracking-wide uppercase opacity-60">
                Diagnósticos más probables
              </p>
              <ol className="mt-1 flex flex-col gap-1 text-sm">
                {ic.prediccion.diagnosticos.map((d, i) => (
                  <li key={d.nombre} className="flex justify-between gap-2">
                    <span>
                      {i + 1}. {d.nombre}
                    </span>
                    <span className="font-mono text-xs tabular-nums opacity-70">
                      {decimal(d.probabilidad, 2)}
                    </span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </Tarjeta>
      </div>

      <Tarjeta titulo="Qué empuja la predicción (SHAP)">
        <FactoresShap factores={ic.prediccion.factores} />
      </Tarjeta>

      <Tarjeta titulo="Decisión del médico contralor">
        {ic.estado === "pendiente" ? (
          <FormularioRevision interconsultaId={ic.id} />
        ) : (
          <dl className="flex flex-col gap-2 text-sm">
            <div className="flex gap-2">
              <dt className="opacity-60">Decisión:</dt>
              <dd className="font-semibold">{ETIQUETA_DECISION[ic.decision!]}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="opacity-60">Revisada el:</dt>
              <dd>{fechaCorta(ic.fechaRevision!)}</dd>
            </div>
            {ic.justificacion && (
              <div className="flex gap-2">
                <dt className="opacity-60">Justificación:</dt>
                <dd>{ic.justificacion}</dd>
              </div>
            )}
            {ic.episodioId && (
              <div className="flex gap-2">
                <dt className="opacity-60">Episodio generado:</dt>
                <dd>
                  <Link href={`/pacientes/${paciente.id}`} className="underline">
                    Ver el caso en la lista de espera
                  </Link>
                </dd>
              </div>
            )}
          </dl>
        )}
      </Tarjeta>
    </div>
  );
}
