/** Ingesta completa: staging -> normalizacion -> modelo del dominio. */
import { eq } from "drizzle-orm";
import type { Conexion } from "@/lib/db/cliente";
import { fuente, incidencia, tablaMaestraTipo } from "@/lib/db/esquema";
import { registrarCatalogoFuentes, SLUG_CONDUCTO } from "./catalogo";
import { normalizar } from "./normalizar";
import { upsertEpisodio, upsertHito, upsertPaciente } from "./repos";
import { esFilaInvalida, type FilaMaestra } from "./tipos";

export interface ResumenIngesta {
  filas: number;
  normalizadas: number;
  invalidas: number;
  pacientes: number;
  episodios: number;
  hitos: number;
}

/**
 * Normaliza lo que hay en staging y lo persiste.
 *
 * Una fila invalida no aborta el proceso: genera una incidencia atribuida al
 * conducto y la ingesta sigue. Una carga que se cae entera por una fila mala
 * esconde las otras 499.
 */
export async function ingestar(conexion: Conexion): Promise<ResumenIngesta> {
  const idDe = await registrarCatalogoFuentes(conexion);

  // Se leen todas las filas de una vez. Son 500; si el archivo creciera en un
  // orden de magnitud, esto pasa a cursor.
  const filasStaging = await conexion
    .select()
    .from(tablaMaestraTipo)
    .orderBy(tablaMaestraTipo.rowId);

  const resumen: ResumenIngesta = {
    filas: 0, normalizadas: 0, invalidas: 0, pacientes: 0, episodios: 0, hitos: 0,
  };

  for (const filaStaging of filasStaging) {
    resumen.filas += 1;
    // Las claves del esquema Drizzle ya coinciden con las de FilaMaestra; lo
    // unico que sobra es rowId, que la normalizacion no usa.
    const { rowId: _rowId, ...fila } = filaStaging;
    const resultado = normalizar(fila as FilaMaestra);

    if (esFilaInvalida(resultado)) {
      resumen.invalidas += 1;
      // Insercion simple, sin clave de conflicto: `incidencia` no tiene
      // restriccion unica, asi que correr la ingesta dos veces sobre la
      // misma fila invalida duplica esta fila. Es fiel al original, que hace
      // lo mismo, y una decision consciente de esta fase: la promesa de
      // "upsert idempotente" cubre paciente/episodio/hito, no incidencia.
      // Con las 500 filas de la maestra esto no se ve (0 invalidas), pero un
      // archivo real con filas invalidas si acumularia incidencias repetidas.
      await conexion.insert(incidencia).values({
        id: crypto.randomUUID(),
        fuenteId: idDe[SLUG_CONDUCTO],
        episodioId: null,
        corridaId: null,
        motivo: `Fila ${resultado.claveNatural}: ${resultado.motivo}`,
        estado: "abierta",
      });
      continue;
    }

    resumen.normalizadas += 1;
    const paciente = await upsertPaciente(conexion, resultado.paciente);
    resumen.pacientes += 1;
    const episodio = await upsertEpisodio(conexion, resultado.episodio, paciente.id);
    resumen.episodios += 1;

    for (const hito of resultado.hitos) {
      const fuenteId = idDe[hito.fuente];
      if (fuenteId === undefined) {
        // `origen_dato` trajo un sistema que no esta en el catalogo: se levanta
        // incidencia en vez de inventar una fuente al vuelo. Sin clave de
        // conflicto, igual que la insercion de arriba: ver el comentario ahi.
        await conexion.insert(incidencia).values({
          id: crypto.randomUUID(),
          fuenteId: idDe[SLUG_CONDUCTO],
          episodioId: null,
          corridaId: null,
          motivo:
            `Fila ${resultado.episodio.claveMaestra}: origen_dato desconocido ` +
            `'${hito.fuente}'; el hito ${hito.tipo} queda sin respaldo.`,
          estado: "abierta",
        });
        continue;
      }
      await upsertHito(conexion, hito, episodio.id, fuenteId);
      resumen.hitos += 1;
    }
  }

  // El original distingue tres estados (ambar, rojo, verde) porque su
  // adaptador de tabla maestra implementa un Protocol compartido con el
  // adaptador de archivos, que si puede no haber leido todavia. Aca la
  // ingesta siempre lee, asi que el caso «ambar por no haber leido» no puede
  // ocurrir: solo queda distinguir rojo (leyo y no habia nada) de verde.
  const salud = resumen.filas === 0 ? "rojo" : "verde";
  await conexion
    .update(fuente)
    .set({
      salud,
      registrosLeidos: resumen.filas,
      ultimaLectura: new Date(),
    })
    .where(eq(fuente.slug, SLUG_CONDUCTO));

  return resumen;
}
