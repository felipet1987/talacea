import { Semaforo } from "@/components/ui/semaforo";
import { Tarjeta } from "@/components/ui/tarjeta";
import { esperaLegible } from "@/lib/dominio/espera";
import {
  DIAS_ESPERA_CRITICA,
  DIAS_SIN_MOVIMIENTO,
  UMBRAL_DESVIACION,
  type Riesgo,
} from "@/lib/dominio/tipos";
import { porcentaje } from "@/lib/numero";

/**
 * Las reglas vigentes, leídas de las mismas constantes que aplica el dominio.
 *
 * La pantalla es de solo lectura a propósito. Los umbrales son constantes del
 * código y no hay dónde persistir un cambio: un formulario que no guarda sería
 * peor que no tenerlo, porque prometería un control que no existe. Cuando haya
 * persistencia, esta pantalla es el lugar donde editarlos.
 */

const REGLAS_RIESGO: Array<{
  nivel: Riesgo;
  titulo: string;
  condicion: string;
  porque: string;
}> = [
  {
    nivel: "verde",
    titulo: "Episodio egresado",
    condicion:
      "El episodio tiene un hito de egreso respaldado por alguna fuente.",
    porque:
      "Es la regla de mayor precedencia: ya fue atendido y dejó de esperar, aunque el contador siga corriendo desde su ingreso. Pintarlo de rojo sería ruido que compite por la atención con los casos que sí siguen en la lista.",
  },
  {
    nivel: "rojo",
    titulo: "Espera crítica",
    condicion: `El episodio lleva más de ${esperaLegible(DIAS_ESPERA_CRITICA)} esperando.`,
    porque:
      "Una espera de más de un año deja de ser una demora y pasa a ser una falla del sistema, aunque el caso siga registrándose.",
  },
  {
    nivel: "ambar",
    titulo: "Sin movimiento registrado",
    condicion: `Pasaron más de ${DIAS_SIN_MOVIMIENTO} días desde el último registro, en cualquier nivel de la ruta.`,
    porque:
      "Un caso que nadie toca hace un mes no está avanzando, aunque su espera todavía no llegue al umbral crítico.",
  },
  {
    nivel: "verde",
    titulo: "En curso",
    condicion: "No cumple ninguna de las condiciones anteriores.",
    porque: "Verde no significa resuelto: significa que hoy no requiere intervención.",
  },
];

const REGLAS_PRIORIZADOR = [
  { rango: "Sobre 60%", nivel: "rojo" as Riesgo, etiqueta: "Sospecha alta" },
  { rango: "Entre 40% y 60%", nivel: "ambar" as Riesgo, etiqueta: "Sospecha media" },
  { rango: "40% o menos", nivel: "verde" as Riesgo, etiqueta: "Sospecha baja" },
];

export default function ReglasPage() {
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold">Reglas de priorización</h1>
        <p className="text-xs opacity-60">
          Los criterios que el sistema aplica hoy para clasificar un caso. Se muestran
          tal como están en el código: esta pantalla no los edita.
        </p>
      </div>

      <Tarjeta titulo="Prioridad de un episodio en espera">
        <ul className="flex flex-col gap-4">
          {REGLAS_RIESGO.map((regla) => (
            <li key={regla.titulo} className="flex gap-3">
              <span className="mt-1 shrink-0">
                <Semaforo riesgo={regla.nivel} />
              </span>
              <div>
                <p className="text-sm font-semibold">{regla.titulo}</p>
                <p className="mt-0.5 text-sm opacity-80">{regla.condicion}</p>
                <p className="mt-1 text-xs opacity-60">{regla.porque}</p>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 border-t border-borde pt-3 text-xs opacity-60">
          Las condiciones se evalúan en ese orden y la primera que se cumple define la
          prioridad. Un episodio egresado se clasifica en verde por la primera regla y
          deja de contarse como en espera: no aparece en el tablero ni en los conteos
          por especialidad, pero sigue visible en la lista de pacientes, en el listado
          por especialidad y en su propia ficha.
        </p>
      </Tarjeta>

      <Tarjeta titulo="Sospecha de una interconsulta">
        <p className="mb-3 text-sm opacity-80">
          En el Priorizador el nivel no sale de la espera sino del puntaje que el modelo
          asigna a la condición sospechada. Es un eje distinto del anterior: mide cuán
          probable es esa condición, no con qué urgencia debe atenderse el caso.
        </p>
        <ul className="flex flex-col gap-2">
          {REGLAS_PRIORIZADOR.map((regla) => (
            <li key={regla.etiqueta} className="flex items-center gap-3 text-sm">
              <Semaforo riesgo={regla.nivel} />
              <span className="w-40 font-semibold">{regla.etiqueta}</span>
              <span className="opacity-70">{regla.rango}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 border-t border-borde pt-3 text-xs opacity-60">
          El puntaje ordena la cola; no decide. Toda interconsulta requiere la revisión
          de un médico contralor antes de generar una acción sobre el paciente.
        </p>
      </Tarjeta>

      <Tarjeta titulo="Vigilancia del modelo">
        <p className="text-sm">
          Se sospecha desviación cuando la tasa de rechazo médico supera{" "}
          <strong className="font-semibold">{porcentaje(UMBRAL_DESVIACION)}</strong> de
          las interconsultas revisadas.
        </p>
        <p className="mt-2 text-xs opacity-60">
          Es la señal de que el modelo se desalineó: si las personas lo contradicen más
          seguido, conviene reentrenarlo antes de seguir apoyándose en su puntaje. El
          umbral se compara con mayor estricto, así que la cifra exacta todavía no es
          desviación.
        </p>
      </Tarjeta>

      <p className="rounded-lg border border-dashed border-borde bg-superficie p-3 text-xs opacity-70">
        Estos umbrales son constantes del código y no se pueden cambiar desde aquí.
        Editarlos exige persistir la configuración, que hoy no existe; mientras tanto,
        esta pantalla sirve para que la regla vigente sea auditable y no quede
        escondida en el código.
      </p>
    </div>
  );
}
