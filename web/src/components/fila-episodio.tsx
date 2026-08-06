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
          <>
            <Chip tono="verde">Egresado</Chip>
            <span className="mt-1 block text-xs opacity-60">
              {esperaLegible(item.diasEspera)} en total
            </span>
          </>
        ) : (
          esperaLegible(item.diasEspera)
        )}
      </Celda>
      <Celda className="text-xs">
        {item.ges.aplica
          ? `GES · día ${item.ges.diaActual} de ${item.ges.plazo}`
          : "No GES"}
      </Celda>
      {accion !== undefined && <Celda className="text-xs">{accion}</Celda>}
    </Fila>
  );
}
