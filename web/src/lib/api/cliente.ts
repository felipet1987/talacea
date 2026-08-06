import type { z } from "zod";
import {
  esquemaFicha,
  esquemaFuente,
  esquemaIncidencia,
  esquemaItemCola,
  esquemaListas,
  esquemaMetricas,
  esquemaPropuesta,
  esquemaEpisodio,
  type Ficha,
  type Fuente,
  type Incidencia,
  type ItemCola,
  type Listas,
  type Metricas,
  type Propuesta,
  type Riesgo,
  type Episodio,
} from "./contrato";
import * as mock from "./mock";

/** Base de la API. En desarrollo, el puerto que levanta `uvicorn`. */
const BASE = process.env.API_URL ?? "http://localhost:8000";

/**
 * Con `DATOS_MOCK=1` las lecturas se sirven del seed en memoria en vez de la
 * API. Existe para poder desplegar la aplicación sin backend alcanzable.
 *
 * Es una bandera explícita y no una reacción a que la API no responda: un
 * fallback automático convertiría una caída real en datos inventados, que es
 * peor que una pantalla de error en un sistema de listas de espera clínicas.
 *
 * Solo cubre lecturas. Las mutaciones siguen yendo a la API, porque escribir
 * contra un store en memoria que se pierde en la siguiente invocación daría por
 * resuelto un caso que no lo está.
 */
const MOCK = process.env.DATOS_MOCK === "1";

/**
 * Falla de la API o del contrato. `estado` es el código HTTP cuando lo hubo, y
 * `null` cuando ni siquiera se pudo hablar con el servidor.
 */
export class ErrorApi extends Error {
  constructor(
    mensaje: string,
    readonly estado: number | null,
  ) {
    super(mensaje);
    this.name = "ErrorApi";
  }
}

async function pedir<T>(
  ruta: string,
  esquema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  let respuesta: Response;
  try {
    // `no-store`: los datos de la API cambian entre peticiones y una pantalla
    // que muestra una lista de espera vieja es peor que una lenta.
    respuesta = await fetch(`${BASE}${ruta}`, { cache: "no-store", ...init });
  } catch {
    throw new ErrorApi(`No se pudo conectar con la API en ${BASE}`, null);
  }

  if (!respuesta.ok) {
    const cuerpo = await respuesta.json().catch(() => ({}));
    throw new ErrorApi(cuerpo.detalle ?? cuerpo.error ?? respuesta.statusText, respuesta.status);
  }

  const validado = esquema.safeParse(await respuesta.json().catch(() => null));
  if (!validado.success) {
    // Un contrato roto no se propaga a la pantalla: se corta aquí, donde
    // todavía se puede decir qué campo no calzó.
    throw new ErrorApi(`La respuesta de ${ruta} no calza con el contrato`, respuesta.status);
  }
  return validado.data;
}

function conParametros(ruta: string, parametros: Record<string, string | undefined>): string {
  const buscados = new URLSearchParams();
  for (const [clave, valor] of Object.entries(parametros)) {
    if (valor !== undefined) buscados.set(clave, valor);
  }
  const cadena = buscados.toString();
  return cadena ? `${ruta}?${cadena}` : ruta;
}

export function obtenerMetricas(): Promise<Metricas> {
  if (MOCK) return mock.obtenerMetricas();
  return pedir("/metricas", esquemaMetricas);
}

export function obtenerCola(riesgo?: Riesgo): Promise<ItemCola[]> {
  if (MOCK) return mock.obtenerCola(riesgo);
  return pedir(conParametros("/cola", { riesgo }), esquemaItemCola.array());
}

export function obtenerListas(especialidad?: string): Promise<Listas> {
  if (MOCK) return mock.obtenerListas(especialidad);
  return pedir(conParametros("/listas", { especialidad }), esquemaListas);
}

export function obtenerPacientes(): Promise<Episodio[]> {
  if (MOCK) return mock.obtenerPacientes();
  return pedir("/pacientes", esquemaEpisodio.array());
}

export function obtenerFicha(pacienteId: string): Promise<Ficha> {
  if (MOCK) return mock.obtenerFicha(pacienteId);
  return pedir(`/pacientes/${pacienteId}`, esquemaFicha);
}

export function obtenerFuentes(): Promise<Fuente[]> {
  if (MOCK) return mock.obtenerFuentes();
  return pedir("/fuentes", esquemaFuente.array());
}

export function obtenerIncidencias(
  filtros: { estado?: string; fuenteId?: string } = {},
): Promise<Incidencia[]> {
  if (MOCK) return mock.obtenerIncidencias(filtros);
  return pedir(conParametros("/incidencias", filtros), esquemaIncidencia.array());
}

export function obtenerPropuestas(estado?: string): Promise<Propuesta[]> {
  if (MOCK) return mock.obtenerPropuestas(estado);
  return pedir(conParametros("/propuestas", { estado }), esquemaPropuesta.array());
}

interface CuerpoResolucion {
  estado: "aprobada" | "rechazada";
  accion?: string;
  nota?: string;
}

export function resolverPropuesta(id: string, cuerpo: CuerpoResolucion): Promise<Propuesta> {
  return pedir(`/propuestas/${id}`, esquemaPropuesta, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
}

export function resolverIncidencia(id: string): Promise<Incidencia> {
  return pedir(`/incidencias/${id}`, esquemaIncidencia, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ estado: "resuelta" }),
  });
}

export function crearFuente(cuerpo: {
  nombre: string;
  etiqueta: string;
  detalle?: string;
}): Promise<Fuente> {
  return pedir("/fuentes", esquemaFuente, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
}
