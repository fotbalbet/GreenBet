import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Pronosticuri Fotbal — Statistici & Probabilități",
  description:
    "Analiză statistică automată pentru 1X2, goluri, cornere, șuturi pe poartă, cartonașe, faulturi și top pasatori.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ro">
      <body className="min-h-screen antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
