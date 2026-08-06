import { ErrorApi } from "./cliente";

/** Códigos que la API usa para decir «el cliente pidió mal». Se propagan. */
const DEL_CLIENTE = new Set([400, 404, 409, 422]);

const SLUG: Record<number, string> = {
  400: "parametro_invalido",
  404: "no_encontrado",
  409: "conflicto",
  422: "no_procesable",
};

/**
 * Envuelve una llamada al cliente y la traduce a la respuesta HTTP que el
 * navegador espera.
 *
 * Un error del cliente se propaga con su código, porque la pantalla sabe qué
 * hacer con un 404 o un 409. Todo lo demás —API caída, contrato roto— es 502:
 * desde el navegador, el enlace entre `web` y `api` es lo que falló, y decir
 * 200 o 500 escondería exactamente eso.
 */
export async function responder<T>(fn: () => Promise<T>): Promise<Response> {
  try {
    return Response.json(await fn());
  } catch (fallo) {
    if (!(fallo instanceof ErrorApi)) {
      return Response.json(
        { error: "error_inesperado", detalle: String(fallo) },
        { status: 500 },
      );
    }

    if (fallo.estado !== null && DEL_CLIENTE.has(fallo.estado)) {
      return Response.json(
        { error: SLUG[fallo.estado], detalle: fallo.message },
        { status: fallo.estado },
      );
    }

    return Response.json(
      {
        error: fallo.estado === null ? "api_no_disponible" : "contrato_roto",
        detalle: fallo.message,
      },
      { status: 502 },
    );
  }
}
