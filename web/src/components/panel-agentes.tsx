import { Chip } from "@/components/ui/chip";
import { Semaforo, ETIQUETA_RIESGO } from "@/components/ui/semaforo";
import { DIAS_GES_POR_VENCER, DIAS_SIN_MOVIMIENTO } from "@/lib/dominio/tipos";
import type { Episodio } from "@/lib/api/contrato";

/**
 * Razones que efectivamente determinaron el nivel, en el mismo orden en que las
 * evalúa `clasificarRiesgo`. Nada que no participe de esa decisión entra aquí.
 */
function razonesDelNivel(item: Episodio): string[] {
  const lista: string[] = [];

  if (item.ges.aplica && item.ges.vencido) {
    lista.push(`El plazo GES de ${item.ges.plazo} días ya venció.`);
  } else if (item.ges.aplica && (item.ges.plazo ?? 0) - (item.ges.diaActual ?? 0) <= DIAS_GES_POR_VENCER) {
    lista.push(
      `Quedan ${(item.ges.plazo ?? 0) - (item.ges.diaActual ?? 0)} días del plazo GES de ${item.ges.plazo}.`,
    );
  }

  if (item.diasSinMovimiento > DIAS_SIN_MOVIMIENTO) {
    lista.push(`Lleva ${item.diasSinMovimiento} días sin ningún movimiento registrado.`);
  }

  return lista;
}

/**
 * Señales sobre la calidad de los datos. Importan para el trabajo humano, pero
 * no mueven el nivel de riesgo.
 *
 * La cobertura de fuentes no entra aquí: el contrato no envía los hitos en las
 * listas, para no multiplicar el payload de una pantalla que no los usa. Vive
 * en la ficha del paciente, a la que este panel enlaza.
 */
function otrasSenales(item: Episodio): string[] {
  const lista: string[] = [];

  if (item.cerrado) {
    lista.push("El episodio ya egresó: dejó de estar en espera.");
  }
  if (item.diasEspera > 180) {
    lista.push(`Lleva ${item.diasEspera} días en lista, más de medio año.`);
  }

  return lista;
}

function ListaRazones({ titulo, razones }: { titulo: string; razones: string[] }) {
  return (
    <>
      <p className="mb-1 text-xs tracking-wide uppercase opacity-60">{titulo}</p>
      <ul className="mb-4 flex list-disc flex-col gap-1 pl-4 text-xs">
        {razones.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
    </>
  );
}

export function PanelAgentes({ item }: { item: Episodio | null }) {
  if (!item) {
    return (
      <aside className="w-64 shrink-0 border-l border-tinta bg-superficie p-4 text-sm opacity-60">
        Se selecciona un caso de la lista para ver por qué el Contralor lo priorizó.
      </aside>
    );
  }

  const nivel = razonesDelNivel(item);
  const senales = otrasSenales(item);

  return (
    <aside className="w-64 shrink-0 border-l border-tinta bg-superficie p-4">
      <div className="mb-3 flex gap-1.5">
        <Chip tono="agente">Contralor</Chip>
        <Chip>Recolector</Chip>
      </div>

      <div className="mb-3 flex items-center gap-2 text-sm">
        <Semaforo riesgo={item.riesgo} tamano="grande" />
        <span className="font-medium">{ETIQUETA_RIESGO[item.riesgo]}</span>
      </div>

      <ListaRazones
        titulo="Por qué este caso está así"
        razones={
          nivel.length > 0
            ? nivel
            : ["En plazo y con movimiento reciente: nada elevó el nivel de este caso."]
        }
      />

      {senales.length > 0 && (
        <ListaRazones titulo="Otras señales del Recolector" razones={senales} />
      )}

      <p className="mt-4 text-xs opacity-60">
        La trazabilidad del caso —qué hito respalda cada fuente y dónde hay
        vacíos— está en la ficha del paciente.
      </p>

    </aside>
  );
}
