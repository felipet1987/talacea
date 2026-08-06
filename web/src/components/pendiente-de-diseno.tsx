export function PendienteDeDiseno({
  titulo,
  descripcion,
}: {
  titulo: string;
  descripcion: string;
}) {
  return (
    <div className="max-w-xl">
      <h1 className="mb-2 text-lg font-semibold">{titulo}</h1>
      <div className="rounded-lg border border-dashed border-borde bg-superficie p-6">
        <p className="text-sm font-medium">Pendiente de diseño</p>
        <p className="mt-2 text-sm opacity-70">{descripcion}</p>
        <p className="mt-3 text-xs opacity-60">
          Esta sección aparece en la navegación del wireframe, pero no tiene pantalla
          diseñada todavía. Se implementa cuando exista el diseño.
        </p>
      </div>
    </div>
  );
}
