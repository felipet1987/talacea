import { obtenerFicha } from "@/lib/api/cliente";
import { responder } from "@/lib/api/proxy";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return responder(() => obtenerFicha(id));
}
