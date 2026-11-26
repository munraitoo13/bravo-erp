import type { Metadata } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Bravo ERP — Gestão Técnica e Comercial para CFTV & Segurança Eletrônica",
  description:
    "ERP Técnico B2B para empresas instaladoras de CFTV Intelbras Multi-HD MHDX e IP NVD: dimensionamento de armazenamento, topologia híbrida, queda de tensão, propostas com reserva pessimista de estoque e cofre de números de série.",
};

export default function RootLayout({
  children,
}: {
  readonly children: React.ReactNode;
}): React.JSX.Element {
  return (
    <html
      lang="pt-BR"
      suppressHydrationWarning
      className={`${inter.variable} ${geistMono.variable} dark h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans bg-[#09090B] text-zinc-100 selection:bg-zinc-800 selection:text-zinc-100">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
