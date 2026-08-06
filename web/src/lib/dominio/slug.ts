/**
 * Identidad estable de una fuente, derivada de su nombre.
 *
 * El slug lo genera quien crea la fuente. Dos generadores del mismo
 * identificador divergirian en el primer nombre con acento, y a partir de ahi
 * los hitos apuntarian a una fuente que no existe: por eso hay uno solo.
 */

const NO_ALFANUMERICO = /[^A-Z0-9]+/g;

/**
 * Mayusculas, sin acentos y con guion bajo en lugar de cada separador.
 *
 * Devuelve cadena vacia si el nombre no tiene ningun caracter util: quien llama
 * decide si eso es un error, porque el dominio no sabe de que fuente venia.
 */
export function slugDesdeNombre(nombre: string): string {
  const sinAcentos = nombre.normalize("NFD").replace(/\p{Mn}/gu, "");
  return sinAcentos.toUpperCase().replace(NO_ALFANUMERICO, "_").replace(/^_+|_+$/g, "");
}
