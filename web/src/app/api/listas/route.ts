import { obtenerListas } from "@/lib/api/cliente";
import { responder } from "@/lib/api/proxy";

export async function GET(request: Request) {
  const especialidad = new URL(request.url).searchParams.get("especialidad") ?? undefined;
  return responder(() => obtenerListas(especialidad));
}
