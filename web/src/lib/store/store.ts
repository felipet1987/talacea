import { crearSeed, type DatosSeed } from "@/lib/data/seed";
import { hoyServidor } from "@/lib/fecha";

export interface Store extends DatosSeed {
  /** Fecha con la que se generó el seed; las pantallas la usan como «hoy». */
  creadoEn: Date;
}

const CLAVE = Symbol.for("talacea.store");

type Contenedor = typeof globalThis & { [CLAVE]?: Store };

export function obtenerStore(): Store {
  const contenedor = globalThis as Contenedor;
  if (!contenedor[CLAVE]) {
    const hoy = hoyServidor();
    contenedor[CLAVE] = { ...crearSeed(hoy), creadoEn: hoy };
  }
  return contenedor[CLAVE];
}

/** Restablece el store al seed. Pensado para los tests. */
export function reiniciarStore(hoy: Date): void {
  (globalThis as Contenedor)[CLAVE] = { ...crearSeed(hoy), creadoEn: hoy };
}
