import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GreenBet",
  description: "Predicții și statistici fotbal",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: "/icon-192.png",
    apple: "/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ro" className="dark">
      <body className="min-h-screen bg-[#071512] text-white antialiased selection:bg-emerald-500/30 selection:text-emerald-200">
        {children}
      </body>
    </html>
  );
}
