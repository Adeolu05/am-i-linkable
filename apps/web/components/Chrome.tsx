"use client";

// The shared chrome: links to both tools, the data status and the theme toggle
// in the header. The status reads the public stats snapshot and shows no number
// it does not have.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { STALE_MS, snapshotAge } from "@/lib/freshness";
import { useStats } from "@/lib/useStats";

const TOOLS = [
  ["/check", "Check an amount", "Amount"],
  ["/linked", "Check an address", "Address"],
] as const;

export function NavLinks() {
  const path = usePathname();
  return (
    <div className="flex items-center gap-5 text-[15px] sm:gap-7">
      {TOOLS.map(([href, full, short]) => (
        <Link key={href} href={href} prefetch={false} className="nav-lnk" aria-current={path === href ? "page" : undefined}>
          <span className="sm:hidden">{short}</span>
          <span className="hidden sm:inline">{full}</span>
        </Link>
      ))}
    </div>
  );
}

export function NavStatus() {
  const data = useStats();
  if (data.status === "loading") return <span className="label">Loading data</span>;
  if (data.status === "error") {
    return (
      <span className="risk text-sm text-risk-high">
        <i />
        Data offline
      </span>
    );
  }
  const at = data.payload.generatedAt;
  const fresh = Date.now() - Date.parse(at) < STALE_MS;
  return (
    <span className={`risk text-sm font-medium ${fresh ? "text-risk-low" : "text-risk-medium"}`} title={new Date(at).toUTCString()}>
      <i />
      <span>
        <span className="hidden sm:inline">Data </span>
        {snapshotAge(at)}
      </span>
    </span>
  );
}

type Theme = "light" | "dark";

/**
 * Light or dark. Starts from the device setting; a tap overrides it for this
 * visit by setting data-theme on <html>, which survives moving between pages.
 * Nothing is stored, so a reload goes back to the device setting.
 */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    const device = window.matchMedia("(prefers-color-scheme: light)");
    const read = (): Theme => {
      const picked = document.documentElement.dataset.theme;
      if (picked === "light" || picked === "dark") return picked;
      return device.matches ? "light" : "dark";
    };
    const sync = () => setTheme(read());
    sync();
    device.addEventListener("change", sync);
    return () => device.removeEventListener("change", sync);
  }, []);

  // Before the page knows the theme, keep the space so nothing shifts.
  if (theme === null) return <span className="inline-block size-10" aria-hidden="true" />;

  const other: Theme = theme === "light" ? "dark" : "light";
  return (
    <button
      type="button"
      onClick={() => {
        document.documentElement.dataset.theme = other;
        setTheme(other);
      }}
      aria-label={`Switch to ${other} theme`}
      title={`Switch to ${other} theme`}
      className="grid size-10 shrink-0 place-items-center rounded-full border border-line-strong text-ink transition-colors hover:border-ink"
    >
      {theme === "dark" ? (
        // A sun: tap for light.
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        // A moon: tap for dark.
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        </svg>
      )}
    </button>
  );
}
