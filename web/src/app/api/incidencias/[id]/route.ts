import { resolverIncidencia } from "@/lib/api/cliente";
import { esquemaIncidencia as esquemaCuerpo } from "@/lib/api/esquemas";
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

  if (!esquemaCuerpo.safeParse(cuerpo).success) {
    return Response.json(
      { error: "parametro_invalido", detalle: "Solo se admite estado: resuelta" },
      { status: 400 },
    );
  }
  return responder(() => resolverIncidencia(id));
}
