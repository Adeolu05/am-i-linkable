import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, Public_Sans, Spectral } from "next/font/google";
import Link from "next/link";
import { NavLinks, NavStatus } from "@/components/Chrome";
import "./globals.css";

// next/font downloads the fonts at build time and serves them from our own
// origin, so visitors' browsers never contact a font CDN.
const serif = Spectral({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-spectral", display: "swap" });
const sans = Public_Sans({ subsets: ["latin"], variable: "--font-public-sans", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Am I Linkable?", template: "%s · Am I Linkable?" },
  description:
    "A free tool that tells Zcash users whether their transparent-to-shielded movements can be linked, without learning what they checked.",
  referrer: "no-referrer",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#edf0ee" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1412" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      {/* suppressHydrationWarning: browser extensions add attributes to <body> before React hydrates. */}
      <body className="flex min-h-dvh flex-col antialiased" suppressHydrationWarning>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:bg-ink focus:px-3 focus:py-2 focus:font-semibold focus:text-sheet"
        >
          Skip to content
        </a>
        <div className="mx-auto w-full max-w-[1120px] px-4 sm:px-7">
          <header className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b border-line py-5">
            <Link href="/" prefetch={false} className="serif shrink-0 text-[22px] leading-none text-ink">
              Am I Linkable?
            </Link>
            <nav aria-label="Main">
              <NavLinks />
            </nav>
            <div className="ml-auto">
              <NavStatus />
            </div>
          </header>
        </div>
        <div id="main" className="flex flex-1 flex-col">
          {children}
        </div>
        <footer className="mx-auto mt-20 w-full max-w-[1120px] px-4 pb-10 sm:px-7">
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
