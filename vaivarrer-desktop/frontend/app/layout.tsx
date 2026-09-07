import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { Toaster } from "@/components/ui/sonner";
import { UpdaterGuard } from "@/components/updater-guard";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "VaiVarrer",
  description: "Agente local de automação - captura, identifica e executa.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-PT" className={`dark ${inter.variable} bg-background h-full overflow-hidden`}>
      <body className="font-sans antialiased h-full overflow-hidden">
        <UpdaterGuard>{children}</UpdaterGuard>
        <Toaster position="top-right" />
        {process.env.NODE_ENV === "production" && <Analytics />}
      </body>
    </html>
  );
}
