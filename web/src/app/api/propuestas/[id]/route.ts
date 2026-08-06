import { resolverPropuesta } from "@/lib/api/cliente";
import { esquemaResolucion } from "@/lib/api/esquemas";
import { responder } from "@/lib/api/proxy";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json(
      { error: "parametro_invalido", detalle: "El cuerpo no es JSON válido" },
      { status: 400 },
    );
  }

  const validado = esquemaResolucion.safeParse(cuerpo);
  if (!validado.success) {
    return Response.json(
      { error: "parametro_invalido", detalle: "Datos de resolución inválidos" },
      { status: 400 },
    );
  }
  return responder(() => resolverPropuesta(id, validado.data));
}
