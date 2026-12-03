import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Shinsei Challengers",
  description: "Shiai tracking, Kendo Elo ranking and the SHC economy for Shinsei Kendo Club.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
