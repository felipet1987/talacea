/** Dígito verificador chileno: módulo 11 con multiplicadores 2..7 cíclicos. */
export function calcularDv(numero: number): string {
  let suma = 0;
  let multiplicador = 2;
  let resto = numero;

  while (resto > 0) {
    suma += (resto % 10) * multiplicador;
    resto = Math.floor(resto / 10);
    multiplicador = multiplicador === 7 ? 2 : multiplicador + 1;
  }

  const dv = 11 - (suma % 11);
  if (dv === 11) return "0";
  if (dv === 10) return "K";
  return String(dv);
}

/**
 * RUT en formato de presentación: `12.345.678-5`.
 *
 * Recibe texto porque eso es lo que publica la API, y devuelve el valor tal
 * cual cuando no es un RUT chileno: la tabla maestra entrega tokens
 * anonimizados como `ANON-0000001`, que no tienen dígito verificador ni miles
 * que separar. Disfrazarlos de RUT sería inventarles un formato.
 */
export function formatearRut(rut: string): string {
  const limpio = rut.replace(/[.\-\s]/g, "").toUpperCase();
  const cuerpo = limpio.slice(0, -1);
  const verificador = limpio.slice(-1);

  if (!/^\d+$/.test(cuerpo) || !/^[\dK]$/.test(verificador)) return rut;

  return `${Number(cuerpo).toLocaleString("es-CL")}-${verificador}`;
}
