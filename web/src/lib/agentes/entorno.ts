/**
 * Único origen de verdad sobre si el runtime actual puede correr agentes con
 * el Claude Agent SDK.
 *
 * El SDK impone cuatro condiciones sobre el proceso que lo hospeda:
 *
 * 1. **Un solo proceso.** El SDK guarda los transcripts de sesión en disco,
 *    en un directorio derivado del `cwd`. Con varios procesos, reanudar una
 *    corrida por `session_id` falla de forma intermitente.
 * 2. **Disco persistente**, por la misma razón: los transcripts tienen que
 *    sobrevivir entre invocaciones.
 * 3. **Poder lanzar un subproceso.** El SDK ejecuta el binario de Claude
 *    Code como proceso hijo.
 * 4. **Que `after()` de `next/server` sobreviva a la respuesta**, porque las
 *    corridas se disparan en segundo plano y no bloquean al cliente HTTP.
 *
 * Serverless (Vercel) no cumple ninguna de las cuatro: cada invocación es un
 * proceso nuevo, efímero y sin disco persistente entre invocaciones, sin
 * garantía de poder lanzar subprocesos, y con `after()` acotado a la vida de
 * la invocación. Por eso el proyecto se despliega en Vercel para todo lo
 * demás, pero las corridas de agentes solo se habilitan en un runtime Node
 * self-hosted (`next start` en un solo proceso, con disco persistente) que sí
 * cumple las cuatro condiciones.
 *
 * La bandera es explícita a propósito: no se detecta el entorno mirando
 * variables como `VERCEL` o similares, porque la detección automática adivina,
 * y adivinar mal aquí significa corridas que fallan de forma intermitente. Es
 * el operador del despliegue quien decide, a mano, si el runtime donde corre
 * cumple las cuatro condiciones.
 *
 * Por omisión queda **apagada**: un despliegue nuevo que olvide configurar la
 * variable se queda sin corridas de agentes en vez de intentarlas y fallar de
 * forma intermitente.
 *
 * Nota para cuando exista el código que lanza corridas: `agregarFuente` de
 * `src/lib/store/mutaciones.ts` (el formulario del Recolector en
 * `src/components/formulario-fuente.tsx`) hoy escribe en un store en memoria
 * sin tocar el SDK, así que esta bandera todavía no lo condiciona. El punto
 * donde `corridasAgentesHabilitadas()` tendrá que consultarse es donde ese
 * flujo pase a disparar una corrida real.
 */
export function corridasAgentesHabilitadas(): boolean {
  return process.env.CORRIDAS_AGENTES === "1";
}
