import { z } from "zod";

export const esquemaRiesgo = z.enum(["rojo", "ambar", "verde"]);

export const esquemaResolucion = z.object({
  estado: z.enum(["aprobada", "rechazada"]),
  accion: z.string().trim().min(1).max(300).optional(),
  nota: z.string().trim().max(500).optional(),
});

export const esquemaIncidencia = z.object({
  estado: z.literal("resuelta"),
});

/** Respuesta de error uniforme para todos los handlers. */
export function error(mensaje: string, status: number): Response {
  return Response.json({ error: mensaje }, { status });
}

export const esquemaFuenteNueva = z.object({
  nombre: z.string().trim().min(1).max(12),
  etiqueta: z.string().trim().min(1).max(80),
  detalle: z.string().trim().max(200).optional(),
});

export const esquemaRevision = z.object({
  decision: z.enum(["aceptada", "rechazada", "escalada"]),
  justificacion: z.string().trim().max(500).optional(),
});
