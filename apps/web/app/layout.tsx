import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Public_Sans, Spectral } from "next/font/google";
import Link from "next/link";
import { NavLinks, NavStatus, ThemeToggle } from "@/components/Chrome";
import { ICON_DATA_URL, pageMeta, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

// next/font downloads the fonts at build time and serves them from our own
// origin, so visitors' browsers never contact a font CDN.
const serif = Spectral({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-spectral", display: "swap" });
const sans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  ...pageMeta({ path: "/" }),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#edf0ee" },
    { media: "(prefers-color-scheme: dark)", color: "#0c110f" },
  ],
  colorScheme: "dark light",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      {/* The tab icon is part of the page (a data URL), so showing it never
          needs a request; see ICON_DATA_URL. /favicon.ico and /apple-icon.png
          stay as files for anything that asks for them by name. */}
      <head>
        <link rel="icon" href={ICON_DATA_URL} type="image/svg+xml" sizes="any" />
        <link rel="apple-touch-icon" href="/apple-icon.png" sizes="180x180" />
      </head>
      {/* suppressHydrationWarning: browser extensions add attributes to <body> before React hydrates. */}
      <body className="flex min-h-dvh flex-col antialiased" suppressHydrationWarning>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:bg-ink focus:px-3 focus:py-2 focus:font-semibold focus:text-sheet"
        >
          Skip to content
        </a>
        <div className="page">
          <header className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-line py-5 min-[1400px]:py-6">
            <Link href="/" prefetch={false} className="flex shrink-0 items-center gap-2.5 text-ink">
              <svg width="36" height="18" viewBox="0 0 36 18" aria-hidden="true">
                <circle cx="5" cy="9" r="4.5" fill="currentColor" />
                <circle cx="31" cy="9" r="4.5" className="fill-risk-high" />
                <path d="M9.5 9 C16 2, 20 16, 26.5 9" fill="none" className="stroke-risk-high" strokeWidth="2" />
              </svg>
              <span className="serif text-[22px] leading-none min-[1400px]:text-[24px]">Am I Linkable?</span>
            </Link>
            <nav aria-label="Main">
              <NavLinks />
            </nav>
            <div className="ml-auto flex items-center gap-4">
              <NavStatus />
              <ThemeToggle />
            </div>
          </header>
        </div>
        <div id="main" className="flex flex-1 flex-col">
          {children}
        </div>
        <footer className="page mt-20 pb-10 min-[1400px]:mt-28">
          <div className="flex flex-wrap justify-between gap-x-8 gap-y-2 border-t border-line pt-5 text-sm text-ink-muted">
            <p>
              Public chain data from{" "}
              <a href="https://zecblock.com" rel="noreferrer noopener" className="lnk">
                ZecBlock
              </a>{" "}
              and{" "}
              <a href="https://3xpl.com" rel="noreferrer noopener" className="lnk">
                3xpl
              </a>
              . No cookies, accounts or analytics.
            </p>
            <p>
              Open source under the MIT licence.{" "}
              <a href="https://github.com/Adeolu05/am-i-linkable" rel="noreferrer noopener" className="lnk">
                Code on GitHub
              </a>
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
