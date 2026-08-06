import {
  HITOS,
  type Fuente,
  type Hito,
  type IdFuente,
  type TipoHito,
} from "./tipos";

export interface FilaCobertura {
  tipo: TipoHito;
  /** `false` cuando ninguna fuente registró este hito. */
  presente: boolean;
  fecha: string | null;
  celdas: Record<IdFuente, boolean>;
  inconsistente: boolean;
  observacion: string | null;
}

export interface Cobertura {
  filas: FilaCobertura[];
  /** Las columnas de la matriz, en el orden en que deben mostrarse. */
  columnas: Fuente[];
  /** Hitos con al menos una fuente, sobre el total de la ruta. */
  porcentaje: number;
  inconsistencias: number;
}

/**
 * Una fuente que un hito referencia pero que ya no está en el catálogo. Se
 * conserva como columna en vez de descartarla: perder en silencio el respaldo
 * de un hito es exactamente lo que esta pantalla existe para evitar.
 */
function fuenteDesconocida(id: IdFuente): Fuente {
  return {
    id,
    nombre: id,
    etiqueta: `${id} (fuera del catálogo)`,
    salud: "ambar",
    ultimaLecturaMin: 0,
    registros: 0,
    detalle: "Fuente referenciada por un hito pero ausente del catálogo",
  };
}

/**
 * Cruza los hitos registrados contra la ruta completa. Los hitos que ninguna
 * fuente reportó aparecen igual, como fila vacía: el vacío de trazabilidad se
 * ve como celda faltante, no como ausencia de fila.
 *
 * Las columnas son el catálogo de fuentes más las que algún hito referencie sin
 * estar en él. Una fuente recién conectada aparece con su columna vacía hasta
 * que aporte hitos, que es la verdad: todavía no respalda nada.
 */
export function coberturaFuentes(hitos: Hito[], fuentes: Fuente[]): Cobertura {
  const porTipo = new Map(hitos.map((h) => [h.tipo, h]));

  const columnas = [...fuentes];
  const conocidas = new Set(fuentes.map((f) => f.id));
  for (const hito of hitos) {
    for (const id of hito.fuentes) {
      if (!conocidas.has(id)) {
        conocidas.add(id);
        columnas.push(fuenteDesconocida(id));
      }
    }
  }

  const celdasVacias = (): Record<IdFuente, boolean> =>
    Object.fromEntries(columnas.map((f) => [f.id, false]));

  const filas: FilaCobertura[] = HITOS.map((tipo) => {
    const hito = porTipo.get(tipo);
    if (!hito) {
      return {
        tipo,
        presente: false,
        fecha: null,
        celdas: celdasVacias(),
        inconsistente: false,
        observacion: null,
      };
    }

    const celdas = celdasVacias();
    for (const fuente of hito.fuentes) celdas[fuente] = true;

    return {
      tipo,
      presente: hito.fuentes.length > 0,
      fecha: hito.fecha,
      celdas,
      inconsistente: hito.inconsistente,
      observacion: hito.observacion,
    };
  });

  const respaldados = filas.filter((f) => f.presente).length;

  return {
    filas,
    columnas,
    porcentaje: Math.round((respaldados / HITOS.length) * 100),
    inconsistencias: filas.filter((f) => f.inconsistente).length,
  };
}
