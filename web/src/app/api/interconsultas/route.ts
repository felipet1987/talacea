import { obtenerInterconsultas } from "@/lib/store/consultas";

export async function GET() {
  return Response.json(obtenerInterconsultas());
}
