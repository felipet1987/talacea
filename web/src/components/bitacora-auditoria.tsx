import { Chip } from "@/components/ui/chip";
import { Celda, Fila, Tabla } from "@/components/ui/tabla";
import { ETIQUETA_DECISION } from "@/lib/dominio/tipos";
import { fechaCorta } from "@/lib/fecha";
import { porcentaje } from "@/lib/numero";
import type { EntradaBitacora } from "@/lib/store/consultas";

/**
 * La bitácora ordena y filtra; el detalle lo aporta cada origen. Aplanar los
 * dos a un mismo juego de columnas haría perder la comparación entre lo que el
 * agente propuso y lo que la persona aprobó.
 */

function DetallePropuesta({
  entrada,
}: {
  entrada: Extract<EntradaBitacora, { origen: "propuesta" }>;
}) {
  const { propuesta } = entrada;
  const editada =
    propuesta.accionAprobada !== null &&
    propuesta.accionAprobada !== propuesta.accionPropuesta;

  return (
    <>
      <Celda className="text-xs">{propuesta.accionPropuesta}</Celda>
      <Celda className="text-xs">
        {propuesta.accionAprobada ?? <span className="opacity-50">—</span>}
        {editada && (
          <span className="mt-1 block">
            <Chip tono="agente">modificada por una persona</Chip>
          </span>
        )}
        {propuesta.nota && (
          <span className="mt-1 block opacity-60">{propuesta.nota}</span>
        )}
      </Celda>
    </>
  );
}

function DetalleInterconsulta({
  entrada,
}: {
  entrada: Extract<EntradaBitacora, { origen: "interconsulta" }>;
}) {
  const { interconsulta, paciente } = entrada;

  return (
    <>
      <Celda className="text-xs">
        {paciente.nombre}
        <span className="block opacity-60">{interconsulta.motivoConsulta}</span>
      </Celda>
      <Celda className="text-xs">
        El modelo estimó {porcentaje(interconsulta.prediccion.probabilidadSospecha)} de
        sospecha
        {interconsulta.justificacion && (
          <span className="mt-1 block opacity-60">{interconsulta.justificacion}</span>
        )}
      </Celda>
    </>
  );
}

export function BitacoraAuditoria({ entradas }: { entradas: EntradaBitacora[] }) {
  if (entradas.length === 0) {
    return (
      <p className="text-sm opacity-60">
        Todavía no se ha registrado ninguna decisión.
      </p>
    );
  }

  return (
    <Tabla
      encabezados={[
        "Fecha",
        "Origen",
        "Acción",
        "Qué se propuso",
        "Qué se resolvió",
        "Quién",
      ]}
    >
      {entradas.map((entrada) => (
        <Fila key={entrada.registro.id}>
          <Celda className="text-xs whitespace-nowrap">
            {fechaCorta(entrada.registro.fecha)}
          </Celda>
          <Celda>
            <Chip tono={entrada.origen === "propuesta" ? "agente" : "neutro"}>
              {entrada.origen === "propuesta" ? "Propuesta" : "Interconsulta"}
            </Chip>
          </Celda>
          <Celda className="text-xs">
            {entrada.origen === "propuesta"
              ? entrada.propuesta.estado === "aprobada"
                ? "Aprobada"
                : "Rechazada"
              : ETIQUETA_DECISION[entrada.interconsulta.decision!]}
          </Celda>
          {entrada.origen === "propuesta" ? (
            <DetallePropuesta entrada={entrada} />
          ) : (
            <DetalleInterconsulta entrada={entrada} />
          )}
          <Celda className="text-xs">{entrada.registro.autor}</Celda>
        </Fila>
      ))}
    </Tabla>
  );
}
