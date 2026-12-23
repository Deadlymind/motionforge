import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DesignArrives } from "@/design/arrive";
import { Arrive } from "@/kit/Arrive";
import { fonts } from "./fonts";
import { LanguageRuntime } from "./language";
import { product } from "./product";
import { Shell } from "./shell";
import "./globals.css";

const title = `${product.name}: ${product.headline}`;

export const metadata: Metadata = {
  metadataBase: new URL(product.url),
  title,
  description: product.description,
  applicationName: product.name,
  alternates: { canonical: "/" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }], apple: "/icons/apple.png" },
  openGraph: { title, description: product.description, url: "/", siteName: product.name, type: "website", images: [{ url: "/social/en.png", width: 1200, height: 630 }] },
  twitter: { card: "summary_large_image", title, description: product.description, images: ["/social/en.png"] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f3ef" },
    { media: "(prefers-color-scheme: dark)", color: "#282b30" },
  ],
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={fonts} suppressHydrationWarning>
      <head>
        <DesignArrives here="new" />
      </head>
      <body>
        <Arrive />
        <Shell>{children}</Shell>
        <LanguageRuntime />
      </body>
    </html>
  );
}
