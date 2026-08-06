import type { Metadata } from "next";
import { SidebarNav } from "@/components/sidebar-nav";
import { obtenerResumenNavegacion } from "@/lib/store/consultas";
import "./globals.css";

export const metadata: Metadata = {
  title: "Red Asistencial · gestión de listas de espera",
  description: "Plataforma de gestión y trazabilidad de listas de espera",
};

// El store vive en memoria y muta entre peticiones: nunca se cachea.
export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-CL">
      <body className="flex min-h-screen flex-col md:flex-row">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:absolute focus:m-2 focus:rounded focus:bg-tinta focus:px-3 focus:py-1.5 focus:text-papel"
        >
          Saltar al contenido
        </a>
        <SidebarNav resumen={obtenerResumenNavegacion()} />
        <main id="contenido" className="min-w-0 flex-1 p-4 md:p-6">
          {children}
        </main>
      </body>
    </html>
  );
}
