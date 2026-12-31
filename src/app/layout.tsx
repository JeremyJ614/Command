import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Bree_Serif, DM_Sans, JetBrains_Mono, Wittgenstein } from "next/font/google";
import type { ReactNode } from "react";
import { Shell } from "@/components/Shell";
import "./globals.css";

const head = Bree_Serif({ weight: "400", subsets: ["latin"], variable: "--font-head" });
const body = Wittgenstein({ subsets: ["latin"], variable: "--font-body" });
// The Weather Center's broadcast faces, used on the graphics only (loaded when a film is drawn).
const display = Barlow_Condensed({ weight: ["600", "700", "800"], subsets: ["latin"], variable: "--ff-barlowc", preload: false });
const mono = JetBrains_Mono({ weight: ["500", "700"], subsets: ["latin"], variable: "--ff-jetbrains", preload: false });
const sans = DM_Sans({ subsets: ["latin"], variable: "--ff-dmsans", preload: false });

export const metadata: Metadata = {
  title: { default: "Jay's WX Command Suite", template: "%s · WX Command" },
  robots: { index: false, follow: false },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch.png" },
};
export const viewport: Viewport = { themeColor: "#090b1c", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={[head, body, display, mono, sans].map((f) => f.variable).join(" ")}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
