import type { Metadata, Viewport } from "next";
import { Bree_Serif, Wittgenstein } from "next/font/google";
import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import "./globals.css";

const head = Bree_Serif({ weight: "400", subsets: ["latin"], variable: "--font-head" });
const body = Wittgenstein({ subsets: ["latin"], variable: "--font-body" });

export const metadata: Metadata = {
  title: { default: "Jay's WX Command Suite", template: "%s · WX Command" },
  robots: { index: false, follow: false },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch.png" },
};
export const viewport: Viewport = { themeColor: "#090b1c", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${head.variable} ${body.variable}`}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
