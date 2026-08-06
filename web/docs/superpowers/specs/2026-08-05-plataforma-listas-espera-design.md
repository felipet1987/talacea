# Plataforma de gestión de listas de espera — diseño

Fecha: 2026-08-05
Estado: implementado; el store en memoria que describe se está retirando
Origen: `Wireframes plataforma (standalone).html` (design doc con seis direcciones, 1a–1f)

> Las pantallas, el vocabulario del dominio y las reglas de riesgo de este
> documento siguen vigentes. Lo único superado es la decisión de servir los datos
> desde un store en memoria: tres pantallas ya leen datos reales y las cinco
> restantes se conectan en
> `2026-08-05-migrar-api-a-nextjs-design.md`, que además elimina `lib/store/` y
> `lib/data/seed.ts`.

## Contexto

El wireframe explora seis direcciones alternativas para una plataforma de gestión de
listas de espera de la red asistencial chilena. Dos agentes automáticos operan sobre
los datos y **ninguno actúa sin aprobación humana**:

- **Recolector** — ingesta desde HIS (ficha clínica), SIGTE/RNLE, planillas Excel de
  SOME y PDFs escaneados. Levanta incidencias cuando un registro no se puede resolver
  solo (RUT que no coincide, posible duplicado, fecha ilegible).
- **Contralor** — prioriza casos, detecta vacíos de trazabilidad y **propone** acciones
  (agendar, escalar a jefatura, fusionar duplicados) que un gestor aprueba, edita o
  rechaza.

Las seis direcciones son: 1a navegación por dominio, 1b cola única de trabajo,
1c trazabilidad en línea de tiempo vertical, 1d ruta horizontal más matriz hito ×
fuente, 1e lista con panel lateral de agentes, 1f consola del Recolector.

Este diseño **no elige una** dirección: adopta el shell de navegación de 1a y cuelga
de él las cinco restantes como pantallas.

## Decisiones

| Decisión | Elección |
|---|---|
| Alcance | Shell completo de 1a, con 1b, 1c, 1d, 1e y 1f como pantallas |
| Fidelidad visual | UI real con datos concretos (no lenguaje de boceto) |
| Datos | Mock determinista + route handlers de Next sobre un store en memoria |
| Estilos | Tailwind CSS v4, tokens derivados del wireframe |
| Calidad | Vitest + Testing Library (unidad), Playwright (humo e2e) |

## Stack

Next.js 15 (App Router), TypeScript en modo strict, Tailwind CSS v4, Vitest +
Testing Library, Playwright. Repositorio git propio inicializado en `web/`.

Tokens en `@theme`, tomados del wireframe:

| Token | Valor | Uso |
|---|---|---|
| `tinta` | `#22212b` | Texto principal, bordes de estructura |
| `papel` | `#f0eee9` | Fondo de aplicación |
| `superficie` | `#faf9f6` | Paneles y tarjetas |
| `rojo` | `#c0392b` | Fuera de plazo, GES por vencer, dato inconsistente |
| `ambar` | `#d68910` | Sin movimiento, advertencia |
| `verde` | `#2e8b57` | En plazo, fuente saludable |
| `agente` | `#6b5fc7` | Todo lo que propone un agente |
| `agente-fondo` | `#f2f0fb` | Fondo de bloque de propuesta |

La tipografía es de sistema y la densidad, de tabla clínica. El lenguaje de boceto del
original (fuente Kalam, barras grises como texto placeholder) **no** se traslada.

## Rutas

| Ruta | Origen | Contenido |
|---|---|---|
| `/` | 1a | KPIs (en espera, fuera de plazo, sin movimiento, trazabilidad OK), gráfico de ingresos vs. egresos por mes, tabla de casos priorizados |
| `/cola` | 1b | Cola priorizada por el Contralor: filtros de semáforo, propuestas con Aprobar / Editar / Rechazar inline, acción «aprobar todo lo verde» |
| `/listas` | 1e | Lista por especialidad con panel lateral de agentes que explica por qué un caso es rojo y propone una acción |
| `/pacientes` | 1a | Listado de pacientes con estado y especialidad |
| `/pacientes/[id]` | 1c + 1d | Ficha: línea de tiempo vertical de trazabilidad **y** ruta horizontal más matriz hito × fuente |
| `/agentes/recolector` | 1f | Estado por fuente, cola de ingesta e incidencias que requieren revisión humana |
| `/agentes/contralor` | 1a | Alertas abiertas del Contralor |
| `/aprobaciones` | 1a | Registro de auditoría: qué se aprobó, qué se rechazó, quién y cuándo |
| `/reportes` | 1a | Sin diseño en el wireframe. Página mínima rotulada como pendiente de diseño |
| `/reglas` | 1a | Sin diseño en el wireframe. Página mínima rotulada como pendiente de diseño |

`/reportes` y `/reglas` aparecen en el sidebar del wireframe pero no tienen pantalla
diseñada. Se implementan como páginas mínimas que declaran explícitamente que faltan
por diseñar, en lugar de inventarles estructura.

El sidebar reproduce la agrupación de 1a: **Red Asistencial** (Dashboard, Listas de
espera, Pacientes) · **Agentes** (Recolector · fuentes, Contralor · alertas,
Aprobaciones con contador) · **Gestión** (Reportes GES, Reglas de priorización).

## Datos

Seed determinista en `src/lib/data/`. Pacientes ficticios con RUT de dígito verificador
válido. Especialidades y tiempos de espera calibrados con las cifras de
`RESULTADO_viabilidad_reloj_clinico_2025.txt` (Traumatología, Urología, Nefrología,
Oftalmología, Cardiología, Cirugía General; mediana de espera total en torno a 324
días). Cada episodio lleva hitos etiquetados por fuente de origen.

Entidades:

- `Paciente` — id, nombre, RUT, edad, previsión.
- `Episodio` — paciente, especialidad, establecimiento, fecha de ingreso a la lista,
  si es GES y su plazo en días, fecha del último movimiento, estado de la ruta.
- `Hito` — episodio, tipo (derivación, priorización, agendamiento, atención, egreso),
  fecha, fuentes que lo respaldan, si hay inconsistencia entre fuentes.
- `Propuesta` — episodio, agente que la emite, motivo, acción propuesta por el agente,
  acción finalmente aprobada (distinta de la anterior solo si la persona la editó),
  estado (pendiente, aprobada, rechazada), resolutor y fecha de resolución.
- `Fuente` — nombre, salud (verde/ámbar/rojo), última lectura, registros leídos.
- `Incidencia` — fuente, episodio afectado, motivo, estado.

El store es un singleton mutable colgado de `globalThis` para sobrevivir al HMR de
desarrollo. No hay persistencia: al reiniciar el servidor vuelve al seed.

## API

Los Server Components leen mediante funciones de consulta directas. Los route handlers
usan **las mismas** funciones, de modo que no existen dos implementaciones de la misma
consulta. Las mutaciones salen del cliente por HTTP y luego el cliente llama a
`router.refresh()`.

```
GET   /api/metricas
GET   /api/cola?riesgo=rojo|ambar|verde
GET   /api/listas?especialidad=
GET   /api/pacientes
GET   /api/pacientes/[id]
GET   /api/fuentes
PATCH /api/propuestas/[id]      { estado: "aprobada" | "rechazada", accion?: string, nota?: string }
PATCH /api/incidencias/[id]     { estado: "resuelta" }
```

**Editar** (botón presente en 1b) no es una operación aparte: abre la acción propuesta
en un campo editable y, al confirmar, envía el mismo `PATCH` con `estado: "aprobada"` y
el texto modificado en `accion`. El registro de auditoría guarda tanto la acción
original del agente como la versión aprobada por la persona, de modo que se puede ver
qué cambió un humano respecto de lo que propuso el Contralor.

El contador del sidebar («Aprobaciones») muestra las propuestas en estado pendiente y
se recalcula en cada render del layout.

Este contrato queda definido para enchufar un backend real más adelante.

## Lógica de dominio

En `src/lib/dominio/`, funciones puras. La fecha actual se **inyecta** como parámetro;
ninguna función llama a `Date.now()` internamente, para que los tests sean
deterministas.

- `diasEspera(episodio, hoy)` — días desde el ingreso a la lista.
- `estadoGes(episodio, hoy)` — `{ aplica, diaActual, plazo, vencido }`.
- `clasificarRiesgo(episodio, hoy)` — **rojo** si el episodio es GES y está vencido o a
  menos de cinco días de vencer, o si ya está fuera de plazo; **ámbar** si lleva más de
  treinta días sin movimiento; **verde** en el resto de los casos.
- `coberturaFuentes(hitos)` — matriz hito × fuente y detección de dato inconsistente
  entre fuentes.
- `filtrarCola(items, filtros, hoy)` — filtrado por riesgo y especialidad.

## Manejo de errores

Los route handlers validan parámetros y cuerpos con zod y responden `{ error }` con el
status correspondiente. En la interfaz: `not-found.tsx` para paciente inexistente,
`error.tsx` global, y **estado de error inline en la tarjeta** cuando falla una
aprobación. Una propuesta nunca queda en estado ambiguo tras un fallo de red: o se ve
resuelta, o se ve pendiente con el error visible.

## Pruebas

**Vitest + Testing Library**

- Dominio puro: clasificación de riesgo en los bordes (GES a cinco días, GES vencido,
  treinta días exactos sin movimiento), cálculo de días de espera, `estadoGes`,
  `coberturaFuentes` con y sin inconsistencia, `filtrarCola`.
- Componentes: la tarjeta de propuesta aprueba y refleja el cambio; la tarjeta muestra
  el error inline cuando la petición falla; la matriz marca la fila inconsistente.

**Playwright**

Prueba de humo: dashboard → Mi cola → aprobar una propuesta y verificar el cambio de
estado → abrir una ficha de paciente y comprobar que la línea de tiempo se muestra.

## Fuera de alcance

- Autenticación y roles. El wireframe menciona que 1a es «fácil de gobernar por roles»,
  pero no hay diseño de permisos y el prototipo no los necesita.
- Persistencia entre sesiones.
- Librerías de gráficos. El gráfico de ingresos vs. egresos del dashboard será SVG
  propio, sin dependencia añadida.
- Diseño de `/reportes` y `/reglas`.
