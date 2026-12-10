import type { ReactNode } from "react";
import type { Viewport } from "next";
import { Figtree, Gabarito, Newsreader } from "next/font/google";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { themeInitScript } from "@/components/theme/theme-preference";
import fr from "@/i18n/fr.json";
import "./globals.css";

/** Titles and numbers: round, warm. */
const gabarito = Gabarito({
  subsets: ["latin", "latin-ext"],
  variable: "--f-titre",
  display: "swap",
});

/** Interface and lists: crisp, very legible. */
const figtree = Figtree({
  subsets: ["latin", "latin-ext"],
  variable: "--f-texte",
  display: "swap",
});

/** The user's own words (souvenirs, notes, quotes): always italic. */
const newsreader = Newsreader({
  subsets: ["latin", "latin-ext"],
  style: ["italic"],
  axes: ["opsz"],
  variable: "--f-voix",
  display: "swap",
});

export const metadata = {
  title: fr["app.name"],
  // Private app: every page says noindex, nofollow (X-Robots-Tag and robots.txt agree).
  robots: { index: false, follow: false },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f3f8" },
    { media: "(prefers-color-scheme: dark)", color: "#11121e" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="fr"
      className={`${gabarito.variable} ${figtree.variable} ${newsreader.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
