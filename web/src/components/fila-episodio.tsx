import Link from "next/link";
import type { ReactNode } from "react";
import { Celda, Fila } from "@/components/ui/tabla";
import { Chip } from "@/components/ui/chip";
import { Semaforo } from "@/components/ui/semaforo";
import { formatearRut } from "@/lib/dominio/rut";
import { esperaLegible } from "@/lib/dominio/espera";
import type { Episodio } from "@/lib/api/contrato";

export function FilaEpisodio({
  item,
  accion,
}: {
  item: Episodio;
  /** Contenido de una celda extra al final de la fila. Se omite si no se pasa. */
  accion?: ReactNode;
}) {
  return (
    <Fila destacada={item.riesgo === "rojo"}>
      <Celda className="w-24">
        <Semaforo riesgo={item.riesgo} conNivel />
      </Celda>
      <Celda>
        <Link href={`/pacientes/${item.paciente.id}`} className="hover:underline">
          {item.paciente.nombre}
        </Link>
        <span className="block text-xs opacity-60">
          {formatearRut(item.paciente.rut)} · {item.paciente.edadRango} años
        </span>
      </Celda>
      <Celda>{item.especialidad}</Celda>
      <Celda>
        {item.cerrado ? (
          // Ya egresó: la espera terminó, así que no se enuncia en presente.
          //
          // El número se rotula por lo que mide —el tiempo transcurrido desde
          // el ingreso— y no como la espera total del episodio: `diasEspera`
          // sigue creciendo después del alta, así que quien esperó 300 días y
          // egresó aparecería un año después con «1,2 años en total», que es
          // falso y empeora cada día.
          <>
            <Chip tono="verde">Egresado</Chip>
            <span className="mt-1 block text-xs opacity-60">
              {esperaLegible(item.diasEspera)} desde el ingreso
            </span>
          </>
        ) : (
          esperaLegible(item.diasEspera)
        )}
      </Celda>
      {accion !== undefined && <Celda className="text-xs">{accion}</Celda>}
    </Fila>
  );
}
