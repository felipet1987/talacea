"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="mb-2 text-xl font-semibold">Algo falló al cargar la pantalla</h1>
      <p className="mb-6 text-sm opacity-70">
        El error quedó registrado. Se puede reintentar sin perder el trabajo hecho.
      </p>
      <button
        onClick={reset}
        className="rounded border border-tinta px-3 py-1.5 text-sm"
      >
        Reintentar
      </button>
    </div>
  );
}
