import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { tenant } from "@/lib/tenant-config";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: tenant.tagline ? `${tenant.name} — ${tenant.tagline}` : tenant.name,
  description: `Real-time ${tenant.tabs.join(', ')} dashboard for ${tenant.name}`,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body className="bg-[#f8fafc] text-[#1e293b] min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}
