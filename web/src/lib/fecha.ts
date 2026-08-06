/**
 * Único lugar del proyecto donde se consulta el reloj. Todo lo demás recibe la
 * fecha como parámetro, para que la lógica sea determinista y testeable.
 */
export function hoyServidor(): Date {
  return new Date();
}

/** Fecha en formato YYYY-MM-DD, desplazada en días respecto de una base. */
export function fechaRelativa(base: Date, dias: number): string {
  const d = new Date(base.getTime());
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** 12 mar, 30 abr — formato corto para líneas de tiempo. */
export function fechaCorta(iso: string): string {
  const [anio, mes, dia] = iso.split("-").map(Number);
  const meses = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
  return `${dia} ${meses[mes - 1]} ${anio}`;
}
