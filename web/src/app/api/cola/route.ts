import { obtenerCola } from "@/lib/api/cliente";
import { responder } from "@/lib/api/proxy";
import { esquemaRiesgo } from "@/lib/api/contrato";

export async function GET(request: Request) {
  const parametro = new URL(request.url).searchParams.get("riesgo");
  if (parametro === null) return responder(() => obtenerCola());

  const riesgo = esquemaRiesgo.safeParse(parametro);
  if (!riesgo.success) {
    return Response.json(
      { error: "parametro_invalido", detalle: "Riesgo inválido" },
      { status: 400 },
    );
  }
  return responder(() => obtenerCola(riesgo.data));
}
