import {
  DIAS_ESPERA_CRITICA,
  DIAS_SIN_MOVIMIENTO,
  type Episodio,
  type EstadoGes,
  type Riesgo,
} from "./tipos";

const MS_POR_DIA = 24 * 60 * 60 * 1000;

/**
 * Días completos entre dos fechas, comparando a medianoche UTC para que el
 * resultado no dependa de la hora ni de la zona horaria del servidor.
 */
function diasEntre(desde: string, hasta: Date): number {
  const inicio = Date.parse(`${desde}T00:00:00Z`);
  const fin = Date.UTC(
    hasta.getUTCFullYear(),
    hasta.getUTCMonth(),
    hasta.getUTCDate(),
  );
  return Math.floor((fin - inicio) / MS_POR_DIA);
}

export function diasEspera(episodio: Episodio, hoy: Date): number {
  return diasEntre(episodio.fechaIngreso, hoy);
}

export function diasSinMovimiento(episodio: Episodio, hoy: Date): number {
  return diasEntre(episodio.fechaUltimoMovimiento, hoy);
}

export function estadoGes(episodio: Episodio, hoy: Date): EstadoGes {
  if (!episodio.esGes || episodio.plazoGesDias === null) {
    return { aplica: false, diaActual: 0, plazo: 0, vencido: false };
  }

  const diaActual = diasEspera(episodio, hoy);
  return {
    aplica: true,
    diaActual,
    plazo: episodio.plazoGesDias,
    vencido: diaActual >= episodio.plazoGesDias,
  };
}

/**
 * Rojo: la espera superó el umbral crítico. Ámbar: nadie registró nada por más
 * del umbral de movimiento. Verde: el resto.
 *
 * El rojo manda sobre el ámbar. Un caso que lleva dos años esperando es crítico
 * aunque alguien le haya anotado algo ayer: el movimiento reciente no compensa
 * la espera acumulada, solo prueba que el caso no está olvidado.
 */
export function clasificarRiesgo(episodio: Episodio, hoy: Date): Riesgo {
  if (diasEspera(episodio, hoy) > DIAS_ESPERA_CRITICA) return "rojo";
  if (diasSinMovimiento(episodio, hoy) > DIAS_SIN_MOVIMIENTO) return "ambar";
  return "verde";
}
