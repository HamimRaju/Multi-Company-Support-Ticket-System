import type { Metadata } from "next";
import { PT_Mono, PT_Sans, PT_Serif } from "next/font/google";
import "./globals.css";

const serif = PT_Serif({ weight: "700", subsets: ["latin"], variable: "--font-serif" });
const sans = PT_Sans({ weight: ["400", "700"], subsets: ["latin"], variable: "--font-sans" });
const mono = PT_Mono({ weight: "400", subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: { default: "Harbor Support", template: "%s · Harbor Support" },
  description: "Multi-company support ticket system — strict tenant isolation, SLA-aware queue, public replies and staff-only internal notes.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block" rel="stylesheet" />
      </head>
      <body className="font-body bg-canvas text-on-canvas antialiased">{children}</body>
    </html>
  );
}
