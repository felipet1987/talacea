import "dotenv/config";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    globals: true,
    // Los e2e los corre Playwright, no Vitest.
    //
    // Son globs, no rutas: sin `**/` solo se excluiría el `node_modules` de la
    // raíz, y las pruebas de las dependencias instaladas bajo cualquier otro
    // directorio —por ejemplo el `node_modules` de un worktree creado dentro
    // del repositorio— entrarían a la suite.
    exclude: ["**/node_modules/**", "e2e/**", "**/.claude/**"],
    // Los archivos de prueba corren contra la misma base talacea_test, no
    // contra bases aisladas por archivo. Las pruebas de la ingesta hacen
    // TRUNCATE sobre tabla_maestra_tipo, paciente, episodio e hito, y dos
    // archivos truncando en paralelo sobre la misma base producen fallas
    // intermitentes dificiles de diagnosticar. El paralelismo entre archivos
    // queda desactivado mientras compartan base.
    fileParallelism: false,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
