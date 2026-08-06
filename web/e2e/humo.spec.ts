import { expect, test } from "@playwright/test";

test("el dashboard muestra las métricas y el gráfico", async ({ page }) => {
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Estado de las listas" })).toBeVisible();
  await expect(page.getByText("Fuera de plazo")).toBeVisible();
  await expect(
    page.getByRole("img", { name: /flujo acumulado/i }),
  ).toBeVisible();
});

test("aprobar una propuesta la saca de la cola y la deja en el registro", async ({
  page,
}) => {
  await page.goto("/cola");

  const tarjetas = page.getByRole("article");
  const antes = await tarjetas.count();
  test.skip(antes === 0, "No quedan propuestas pendientes en esta corrida");

  // El contador se lee del nombre accesible del enlace, que es donde la cifra
  // viaja con su significado: "Aprobaciones, 8 sin resolver".
  const etiquetaAntes = await page
    .getByRole("link", { name: /aprobaciones, \d+ sin resolver/i })
    .getAttribute("aria-label");
  const pendientesAntes = Number(etiquetaAntes!.match(/(\d+) sin resolver/)![1]);

  // Se captura la acción concreta antes de aprobar: es lo que después tiene que
  // aparecer en la auditoría. Sin esto, el test pasaría con el ciclo roto.
  const propone = await tarjetas.first().getByText(/^Propone: /).innerText();
  const accion = propone.replace(/^Propone:\s*/, "").trim();
  expect(accion.length).toBeGreaterThan(0);

  await tarjetas.first().getByRole("button", { name: "Aprobar" }).click();

  await expect(tarjetas).toHaveCount(antes - 1);
  await expect(
    page.getByRole("link", {
      name: `Aprobaciones, ${pendientesAntes - 1} sin resolver`,
    }),
  ).toBeVisible();

  await page.goto("/aprobaciones");
  await expect(page.getByRole("heading", { name: "Aprobaciones" })).toBeVisible();
  await expect(page.getByText("Registro de auditoría")).toBeVisible();

  // La acción aparece dos veces en la fila: como propuesta y como aprobada.
  await expect(page.getByRole("cell", { name: accion, exact: true })).toHaveCount(2);
});

test("el enlace ¿por qué? abre el panel del caso y conserva el filtro", async ({
  page,
}) => {
  await page.goto("/listas?especialidad=Oftalmolog%C3%ADa");

  await page.getByRole("link", { name: /Ver por qué se priorizó a/ }).last().click();

  await expect(page).toHaveURL(/especialidad=Oftalmolog/);
  await expect(page).toHaveURL(/caso=epi-/);
  await expect(page.getByText("Por qué este caso está así")).toBeVisible();
});

test("la ficha de paciente muestra la trazabilidad y la matriz de fuentes", async ({
  page,
}) => {
  await page.goto("/pacientes");
  await page.getByRole("link", { name: /González/ }).first().click();

  await expect(page).toHaveURL(/\/pacientes\/pac-/);
  await expect(page.getByText(/Recorrido ·/)).toBeVisible();
  await expect(page.getByText("Ruta y cobertura de datos")).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Hito" })).toBeVisible();
});

test("un paciente inexistente muestra la pantalla de no encontrado", async ({ page }) => {
  await page.goto("/pacientes/pac-999");
  await expect(page.getByText("Este paciente no existe")).toBeVisible();
});

test("la consola del recolector lista las fuentes y sus incidencias", async ({ page }) => {
  await page.goto("/agentes/recolector");

  // El nombre de la fuente aparece tanto en su tarjeta de estado como en la
  // columna de la tabla de incidencias: basta con que la primera sea visible.
  await expect(page.getByText("HIS · ficha clínica").first()).toBeVisible();
  await expect(page.getByText("PDF escaneados").first()).toBeVisible();
  await expect(page.getByText(/Requiere revisión humana/)).toBeVisible();
});

test("reportes y reglas ya no son placeholders", async ({ page }) => {
  await page.goto("/reportes");
  await expect(page.getByText("Pendiente de diseño")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Reportes GES" })).toBeVisible();

  await page.goto("/reglas");
  await expect(page.getByText("Pendiente de diseño")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Reglas de priorización" }),
  ).toBeVisible();
});

test("conectar una fuente la deja en el catálogo y en la matriz", async ({ page }) => {
  // El nombre lleva un sufijo del reloj porque el store persiste entre corridas
  // mientras el servidor siga vivo, y dos fuentes no pueden compartir id.
  const corto = `Lab${Date.now().toString().slice(-5)}`;

  await page.goto("/agentes/recolector");
  await page.getByRole("link", { name: /conectar una fuente/i }).click();

  await expect(page.getByRole("heading", { name: /conectar una fuente/i })).toBeVisible();
  await page.getByLabel("Nombre completo").fill("Laboratorio clínico");
  await page.getByLabel("Nombre corto").fill(corto);
  await page.getByRole("button", { name: /conectar fuente/i }).click();

  // Vuelve a la consola y la fuente aparece, declarada sin lectura todavía.
  await expect(page).toHaveURL(/\/agentes\/recolector$/);
  await expect(page.getByText("Laboratorio clínico").first()).toBeVisible();
  await expect(page.getByText(/sin lectura todavía/).first()).toBeVisible();

  // Y ya es una columna de la matriz de trazabilidad, vacía porque aún no aporta hitos.
  await page.goto("/pacientes/pac-1");
  await expect(
    page.getByRole("columnheader", { name: corto.toUpperCase() }),
  ).toBeVisible();
});

test("una fuente con nombre corto repetido no se crea", async ({ page }) => {
  await page.goto("/agentes/recolector/nueva");

  await page.getByLabel("Nombre completo").fill("Otro HIS");
  await page.getByLabel("Nombre corto").fill("HIS");
  await page.getByRole("button", { name: /conectar fuente/i }).click();

  // Se acota al formulario: Next monta su propio role="alert" para anunciar rutas.
  await expect(page.locator("form").getByRole("alert")).toContainText(
    /ya hay una fuente/i,
  );
  await expect(page).toHaveURL(/\/agentes\/recolector\/nueva$/);
});

test.describe("revisión de interconsultas", () => {
  // Los dos comparten el store en memoria dentro de una misma corrida del
  // servidor: el primero acepta una y el segundo rechaza otra, así que las
  // cuentas no chocan. En serie para que ese orden esté garantizado, y dentro
  // de un describe para no imponerle el modo al resto del archivo.
  test.describe.configure({ mode: "serial" });

  test("aceptar una interconsulta la lleva a la lista de espera y a la bitácora", async ({
  page,
}) => {
  await page.goto("/agentes/priorizador");

  const pendientes = page.getByRole("article").filter({ hasText: "Pendiente" });
  const antes = await pendientes.count();
  test.skip(antes === 0, "No quedan interconsultas pendientes en esta corrida");

  const nombre = await pendientes.first().locator("span").first().innerText();
  await pendientes.first().getByRole("link").click();

  await expect(page).toHaveURL(/\/agentes\/priorizador\/ic-/);
  await expect(page.getByRole("heading", { name: nombre })).toBeVisible();

  await page.getByRole("button", { name: /aceptar recomendación/i }).click();

  // La decisión queda a la vista en el mismo panel, sin volver a la cola.
  await expect(
    page.getByRole("link", { name: /ver el caso en la lista de espera/i }),
  ).toBeVisible();

  await page.goto("/agentes/priorizador");
  await expect(
    page.getByRole("article").filter({ hasText: "Pendiente" }),
  ).toHaveCount(antes - 1);

  await page.goto("/aprobaciones?origen=interconsulta");
  await expect(
    page.getByRole("cell", { name: new RegExp(nombre) }).first(),
  ).toBeVisible();
});

test("rechazar hasta cruzar el umbral levanta la alerta de desviación", async ({
  page,
}) => {
  await page.goto("/agentes/priorizador");

  const pendiente = page.getByRole("article").filter({ hasText: "Pendiente" }).first();
  test.skip((await pendiente.count()) === 0, "No quedan interconsultas pendientes");

  await pendiente.getByRole("link").click();
  await page.getByRole("button", { name: /rechazar recomendación/i }).click();
  await expect(page.getByText("Rechazada").first()).toBeVisible();

  await page.goto("/agentes/priorizador");
  await expect(page.getByRole("alert")).toContainText(/desviación del modelo/i);
});
});
