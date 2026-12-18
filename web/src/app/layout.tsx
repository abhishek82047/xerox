import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Scan2Print — Smart QR Printing & Xerox Automation",
  description:
    "Multi-tenant QR-based smart printing SaaS with document editor, Razorpay payments, and Windows Local Print Agent.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="light h-full antialiased" style={{ colorScheme: "light" }}>
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900 font-sans">{children}</body>
    </html>
  );
}
