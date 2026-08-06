import { esquemaRevision, error } from "@/lib/api/esquemas";
import { revisarInterconsulta } from "@/lib/store/mutaciones";
import { obtenerStore } from "@/lib/store/store";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return error("El cuerpo de la petición no es JSON válido", 400);
  }

  const validado = esquemaRevision.safeParse(cuerpo);
  if (!validado.success) {
    return error("Datos de revisión inválidos", 400);
  }

  const interconsulta = revisarInterconsulta(id, validado.data);
  if (!interconsulta) {
    const existe = obtenerStore().interconsultas.some((ic) => ic.id === id);
    return existe
      ? error("La interconsulta ya fue revisada", 409)
      : error("La interconsulta no existe", 404);
  }

  return Response.json(interconsulta);
}
