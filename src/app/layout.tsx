import type { Metadata, Viewport } from "next";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/montserrat";
import "./globals.css";
import "./about.css";
import "./skills.css";
import "./projects.css";
import "./showcase.css";
import "./contact.css";

export const metadata: Metadata = {
  title: "Nipul Rathod | Beyond the Code",
  description: "I turn ideas into intelligent, scalable and impactful digital experiences.",
};

export const viewport: Viewport = { themeColor: "#030206" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
