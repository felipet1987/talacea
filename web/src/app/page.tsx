import Link from "next/link";
import { FilaEpisodio } from "@/components/fila-episodio";
import { KpiCard } from "@/components/kpi-card";
import { FlujoMensual } from "@/components/flujo-mensual";
import { PendienteDeDiseno } from "@/components/pendiente-de-diseno";
import { DistribucionEspecialidad } from "@/components/distribucion-especialidad";
import { Tabla } from "@/components/ui/tabla";
import { Tarjeta } from "@/components/ui/tarjeta";
import { obtenerMetricas, obtenerPacientes } from "@/lib/api/cliente";
import {
  ETIQUETA_RANGO,
  esRango,
  esperaLegible,
  filtrarPorRango,
  resumenPorEspecialidad,
  resumenPorPrioridad,
  type RangoEspera,
} from "@/lib/dominio/espera";
import { DIAS_ESPERA_CRITICA } from "@/lib/dominio/tipos";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ especialidad?: string; rango?: string }>;
}) {
  const [parametros, metricas, todos] = await Promise.all([
    searchParams,
    obtenerMetricas(),
    obtenerPacientes(),
  ]);

  // El resumen se calcula sobre todos los episodios: los chips de especialidad
  // no deben cambiar al filtrar, o el catálogo de filtros se iría achicando
  // hasta dejar al usuario sin camino de vuelta.
  const porEspecialidad = resumenPorEspecialidad(todos);
  const activa = porEspecialidad.find((e) => e.nombre === parametros.especialidad)
    ?.nombre;
  const rango = esRango(parametros.rango);

  const deLaEspecialidad = activa
    ? todos.filter((e) => e.especialidad === activa)
    : todos;

  // Una sola política para todo el tablero: es la foto de la lista de espera, y
  // un episodio egresado ya no está en ella. Con la tabla incluyéndolos y el
  // subtítulo excluyéndolos, la pantalla daba dos respuestas a «cuántos casos
  // hay». El filtro de rango también se aplica solo sobre los que esperan: el
  // `diasEspera` de un cerrado sigue creciendo tras el alta, así que si no
  // entraría y saldría de «Más de 2 años» por el mero paso del tiempo.
  const enEspera = deLaEspecialidad.filter((e) => !e.cerrado);
  const episodios = filtrarPorRango(enEspera, rango);

  const prioridad = resumenPorPrioridad(episodios);
  const filaActiva = porEspecialidad.find((e) => e.nombre === activa);

  const criticos = episodios.filter((e) => e.diasEspera > DIAS_ESPERA_CRITICA);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-lg font-semibold">Estado de las listas</h1>
        <p className="text-xs opacity-60">
          {activa ?? "Todas las especialidades"}
          {rango !== "todos" && ` · ${ETIQUETA_RANGO[rango]}`} · {prioridad.total}{" "}
          {prioridad.total === 1 ? "episodio en espera" : "episodios en espera"}
          {filaActiva &&
            ` · el más antiguo lleva ${esperaLegible(filaActiva.esperaMaximaDias)}`}
        </p>
      </div>

      {/* Selector de especialidad: sin él, un solo número promedia semanas con
          años y esconde justo la disparidad que hay que ver. */}
      <div className="flex flex-wrap gap-1.5">
        <Link
          href={rango === "todos" ? "/" : `/?rango=${rango}`}
          aria-current={activa === undefined ? "page" : undefined}
          className={`rounded-full border px-2.5 py-0.5 text-xs ${
            activa === undefined
              ? "border-tinta bg-tinta text-papel"
              : "border-tinta/40 opacity-70"
          }`}
        >
          Todas
        </Link>
        {porEspecialidad.map((e) => (
          <Link
            key={e.nombre}
            href={(() => {
              const p = new URLSearchParams();
              p.set("especialidad", e.nombre);
              if (rango !== "todos") p.set("rango", rango);
              return `/?${p.toString()}`;
            })()}
            aria-current={activa === e.nombre ? "page" : undefined}
            className={`rounded-full border px-2.5 py-0.5 text-xs ${
              activa === e.nombre
                ? "border-tinta bg-tinta text-papel"
                : "border-tinta/40 opacity-70"
            }`}
          >
            {e.nombre}
            <span className="ml-1.5 opacity-60">
              {esperaLegible(e.esperaMaximaDias)}
            </span>
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(ETIQUETA_RANGO) as RangoEspera[]).map((valor) => {
          const parametros = new URLSearchParams();
          if (activa) parametros.set("especialidad", activa);
          if (valor !== "todos") parametros.set("rango", valor);
          const consulta = parametros.toString();

          return (
            <Link
              key={valor}
              href={consulta ? `/?${consulta}` : "/"}
              aria-current={rango === valor ? "page" : undefined}
              className={`rounded-full border px-2.5 py-0.5 text-xs ${
                rango === valor
                  ? "border-tinta bg-tinta text-papel"
                  : "border-tinta/40 opacity-70"
              }`}
            >
              {ETIQUETA_RANGO[valor]}
            </Link>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          etiqueta="En espera"
          valor={prioridad.total.toLocaleString("es-CL")}
          detalle={`${prioridad.alta} de prioridad alta · ${prioridad.media} media · ${prioridad.baja} baja`}
        />
        <KpiCard
          etiqueta="Espera crítica"
          valor={criticos.length.toLocaleString("es-CL")}
          detalle={`más de ${esperaLegible(DIAS_ESPERA_CRITICA)} esperando`}
          alerta={criticos.length > 0}
        />
        <KpiCard
          etiqueta="Sin movimiento"
          valor={metricas.sinMovimiento.toLocaleString("es-CL")}
          detalle="más de 30 días sin registro, en cualquier nivel"
        />
        <KpiCard
          etiqueta="Trazabilidad"
          valor={`${metricas.trazabilidadOk}%`}
          detalle="hitos con respaldo en alguna fuente"
        />
      </div>

      <Tarjeta titulo="Distribución por especialidad">
        <DistribucionEspecialidad filas={porEspecialidad} activa={activa} />
      </Tarjeta>

      {metricas.flujoMensual ? (
        <Tarjeta titulo="Flujo mensual">
          <p className="mb-3 text-xs opacity-60">
            Cuánta gente está parada en cada estado, mes a mes. Lo que se lee es el
            grosor de cada banda: si la de arriba engorda, la cola crece aunque se
            agende y se egrese todos los meses.
          </p>
          <FlujoMensual serie={metricas.flujoMensual} />
          <p className="mt-3 border-t border-borde pt-2 text-xs opacity-60">
            Serie de demostración. Las fuentes conectadas hoy no reportan agendamiento
            ni egreso, así que el flujo real saldría casi todo en cero.
          </p>
        </Tarjeta>
      ) : (
        <PendienteDeDiseno
          titulo="Flujo mensual"
          descripcion="Ingresos, agendamientos y egresos mes a mes. La API todavía no publica esta serie, y la fuente actual no reporta agendamiento ni egreso: dos de las tres series estarían en cero, y un gráfico así se lee como error y no como el hallazgo que es."
        />
      )}

      <Tarjeta titulo="Casos priorizados">
        {episodios.length === 0 ? (
          <p className="text-sm opacity-60">
            Ningún episodio cumple con los filtros aplicados.{" "}
            <Link href="/" className="underline">
              Quitar los filtros
            </Link>
          </p>
        ) : (
          <Tabla encabezados={["Nivel", "Paciente", "Especialidad", "Espera"]}>
            {episodios.map((episodio) => (
              <FilaEpisodio key={episodio.id} item={episodio} />
            ))}
          </Tabla>
        )}
      </Tarjeta>

      <p className="text-xs opacity-50">
        La tendencia histórica de espera máxima y las acciones de contacto por
        paciente no están: la primera necesita una serie que el sistema todavía no
        guarda, y las segundas escriben sobre datos de pacientes por un canal que
        aún no existe.
      </p>
    </div>
  );
}
