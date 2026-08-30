import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "VaiVarrer Admin",
  description: "Painel de Administração do VaiVarrer",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt">
      <body className="bg-zinc-950 text-zinc-100 min-h-screen font-sans antialiased">
        {children}
      </body>
    </html>
  );
}
