import { AlertaDesviacion } from "@/components/alerta-desviacion";
import { FilaInterconsulta } from "@/components/fila-interconsulta";
import { PanelModelo } from "@/components/panel-modelo";
import {
  obtenerInterconsultas,
  obtenerMetricasPriorizacion,
} from "@/lib/store/consultas";

export default function PriorizadorPage() {
  const items = obtenerInterconsultas();
  const metricas = obtenerMetricasPriorizacion();
  const pendientes = items.filter((i) => i.interconsulta.estado === "pendiente");

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">
          Agente Priorizador · interconsultas derivadas
        </h1>
        <p className="text-xs opacity-60">
          {pendientes.length}{" "}
          {pendientes.length === 1
            ? "interconsulta espera decisión médica"
            : "interconsultas esperan decisión médica"}{" "}
          · el puntaje del modelo ordena la cola, no decide.
        </p>
      </div>

      {metricas.desviacion && <AlertaDesviacion tasa={metricas.tasaRechazo} />}

      <div className="flex flex-col gap-4 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          {items.map((item) => (
            <FilaInterconsulta key={item.interconsulta.id} item={item} />
          ))}
        </div>
        <div className="lg:w-72 lg:shrink-0">
          <PanelModelo metricas={metricas} />
        </div>
      </div>

      <p className="rounded-lg border border-borde bg-superficie p-3 text-xs opacity-70">
        <strong className="font-semibold">Uso responsable:</strong> el puntaje del
        modelo es una ayuda a la priorización y no reemplaza el juicio clínico. Toda
        interconsulta requiere revisión y decisión de un médico contralor antes de
        generar una acción sobre el paciente.
      </p>

      <footer className="text-xs opacity-50">
        <p>
          Priorización de la vía oncológica basada en evidencia: NHS 2WW (BMJ Open
          2022, n=371.799) y Doctor-in-the-Loop (febrero 2025). Los demás motivos de
          derivación no tienen todavía un modelo validado.
        </p>
        <p>
          Aprendizaje supervisado con retroalimentación clínica: Monitoring strategies
          for clinical ML (ScienceDirect, 2025).
        </p>
      </footer>
    </div>
  );
}
