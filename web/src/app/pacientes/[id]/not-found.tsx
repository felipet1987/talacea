import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="mb-2 text-xl font-semibold">Este paciente no existe</h1>
      <p className="mb-6 text-sm opacity-70">
        El identificador no corresponde a ningún paciente de la lista.
      </p>
      <Link href="/pacientes" className="text-sm underline">
        Volver al listado de pacientes
      </Link>
    </div>
  );
}
