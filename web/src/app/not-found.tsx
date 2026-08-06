import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <h1 className="mb-2 text-xl font-semibold">Esta página no existe</h1>
      <Link href="/" className="text-sm underline">
        Volver al dashboard
      </Link>
    </div>
  );
}
