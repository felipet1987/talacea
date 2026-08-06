import { Tarjeta } from "@/components/ui/tarjeta";
import { decimal, porcentaje } from "@/lib/numero";
import type { MetricasPriorizacion } from "@/lib/store/consultas";

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div>
      <dt className="text-xs tracking-wide uppercase opacity-60">{etiqueta}</dt>
      <dd className="text-lg font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}

export function PanelModelo({ metricas }: { metricas: MetricasPriorizacion }) {
  const { modelo, conteo, tasaRechazo, desviacion } = metricas;

  return (
    <div className="flex flex-col gap-4">
      <Tarjeta titulo="Rendimiento del modelo">
        <dl className="grid grid-cols-2 gap-4">
          <Dato etiqueta="AUC-ROC" valor={decimal(modelo.aucRoc, 3)} />
          <Dato etiqueta="Casos revisados" valor={String(conteo.revisadas)} />
          <Dato etiqueta="Sensibilidad" valor={porcentaje(modelo.sensibilidad)} />
          <Dato etiqueta="Especificidad" valor={porcentaje(modelo.especificidad)} />
        </dl>
        <div className="mt-4 border-t border-borde pt-3">
          <dt className="text-xs tracking-wide uppercase opacity-60">
            Tasa de rechazo médico
          </dt>
          <dd
            className={`text-lg font-semibold tabular-nums ${desviacion ? "text-ambar" : ""}`}
          >
            {porcentaje(tasaRechazo, 1)}
            {desviacion && <span className="ml-2 text-xs">sobre el umbral</span>}
          </dd>
        </div>
      </Tarjeta>

      <Tarjeta titulo="Retroalimentación clínica">
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex justify-between">
            <dt className="opacity-70">Aceptadas</dt>
            <dd className="font-semibold tabular-nums">{conteo.aceptadas}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="opacity-70">Rechazadas</dt>
            <dd className="font-semibold tabular-nums">{conteo.rechazadas}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="opacity-70">Escaladas</dt>
            <dd className="font-semibold tabular-nums">{conteo.escaladas}</dd>
          </div>
        </dl>
        <div className="mt-4 border-t border-borde pt-3 text-xs opacity-70">
          <p>Último reentrenamiento: {modelo.ultimoReentrenamiento}</p>
          <p>Próximo reentrenamiento: {modelo.proximoReentrenamiento}</p>
        </div>
      </Tarjeta>
    </div>
  );
}
