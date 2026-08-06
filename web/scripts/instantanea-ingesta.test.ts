// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { episodio } from "@/lib/db/esquema";

/**
 * La instantánea es un script SQL suelto: no lo cubre el compilador ni el
 * cliente de Drizzle, así que una columna borrada por una migración se le queda
 * pegada sin que nada avise. Cuando la base todavía corre bajo el esquema
 * anterior el script no falla: solo compara un dato que la ingesta ya no
 * escribe, y produce un diff espurio. Falla recién al migrar, con «column does
 * not exist».
 */
const GUION = readFileSync(
  path.resolve(import.meta.dirname, "instantanea-ingesta.sh"),
  "utf8",
);

describe("instantanea-ingesta.sh", () => {
  it("solo lee columnas que la tabla episodio tiene hoy", () => {
    const declaradas = new Set(
      Object.values(getTableColumns(episodio)).map((c) => c.name),
    );
    // En el script `e` es siempre el alias de episodio, en las dos consultas
    // que lo unen.
    const citadas = [...GUION.matchAll(/\be\.([a-z_]+)/g)].map((m) => m[1]);

    expect(citadas.length).toBeGreaterThan(0);
    expect(citadas.filter((columna) => !declaradas.has(columna))).toEqual([]);
  });
});
