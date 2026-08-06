import { obtenerPacientes } from "@/lib/api/cliente";
import { responder } from "@/lib/api/proxy";

export async function GET() {
  return responder(obtenerPacientes);
}
