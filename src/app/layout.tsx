import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#cde7f9" },
    { media: "(prefers-color-scheme: dark)", color: "#122b44" },
  ],
};

export const metadata: Metadata = {
  title: "Glacis Pharma — Suivi des stocks MAS & NETSoins",
  description:
    "Suivi automatisé des stocks médico-social (flacons ml/cl, comprimés, protections, compresses et consommables MAS), bons de commande automatiques et imports NETSoins (.xlsx, PDF).",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Glacis Pharma",
  },
  formatDetection: {
    telephone: false,
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="fr"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-dvh flex flex-col text-slate-950 selection:bg-sky-300/60 selection:text-sky-950 relative overflow-x-hidden">
        {/* Sculpted refractive ambient backdrop so glass layers genuinely refract depth */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        >
          <div className="absolute -top-32 -left-24 size-[540px] rounded-full bg-sky-400/45 blur-3xl" />
          <div className="absolute top-12 -right-28 size-[480px] rounded-full bg-teal-300/50 blur-3xl" />
          <div className="absolute -bottom-36 left-1/4 size-[560px] rounded-full bg-cyan-400/40 blur-3xl" />
          <div className="absolute bottom-10 right-1/6 size-[420px] rounded-full bg-indigo-400/28 blur-3xl" />
          {/* Crisp luminous refractive arcs visible through translucent glass */}
          <svg
            viewBox="0 0 1440 900"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 size-full opacity-55"
          >
            <defs>
              <linearGradient id="ribbon-a" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.65" />
                <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#14b8a6" stopOpacity="0.45" />
              </linearGradient>
              <linearGradient id="ribbon-b" x1="100%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#0284c7" stopOpacity="0.32" />
                <stop offset="50%" stopColor="#ffffff" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0.28" />
              </linearGradient>
            </defs>
            <path
              d="M-80 680 C 260 440, 620 790, 960 460 C 1180 245, 1340 310, 1540 160 L 1540 960 L -80 960 Z"
              fill="url(#ribbon-a)"
            />
            <path
              d="M-120 220 C 240 420, 560 90, 940 320 C 1180 465, 1360 220, 1560 360"
              fill="none"
              stroke="url(#ribbon-b)"
              strokeWidth="90"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {children}
      </body>
    </html>
  );
}
