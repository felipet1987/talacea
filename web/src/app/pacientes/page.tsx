import { FilaEpisodio } from "@/components/fila-episodio";
import { Tabla } from "@/components/ui/tabla";
import { Tarjeta } from "@/components/ui/tarjeta";
import { obtenerPacientes } from "@/lib/api/cliente";

export default async function PacientesPage() {
  const episodios = await obtenerPacientes();

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold">Pacientes · {episodios.length}</h1>

      <Tarjeta>
        <Tabla encabezados={["Nivel", "Paciente", "Especialidad", "Espera", "Plazo"]}>
          {episodios.map((episodio) => (
            <FilaEpisodio key={episodio.id} item={episodio} />
          ))}
        </Tabla>
      </Tarjeta>
    </div>
  );
}
