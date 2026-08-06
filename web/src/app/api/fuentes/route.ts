import { crearFuente, obtenerFuentes } from "@/lib/api/cliente";
import { esquemaFuenteNueva } from "@/lib/api/esquemas";
import { responder } from "@/lib/api/proxy";

export async function GET() {
  return responder(obtenerFuentes);
}

export async function POST(request: Request) {
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return Response.json(
      { error: "parametro_invalido", detalle: "El cuerpo no es JSON válido" },
      { status: 400 },
    );
  }

  const validado = esquemaFuenteNueva.safeParse(cuerpo);
  if (!validado.success) {
    return Response.json(
      { error: "parametro_invalido", detalle: "Datos de la fuente inválidos" },
      { status: 400 },
    );
  }
  return responder(() => crearFuente(validado.data));
}
