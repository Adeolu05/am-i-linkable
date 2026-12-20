"use client";

// The shared chrome: links to both tools and the data status in the header.
// The status reads the public stats snapshot and shows no number it does not have.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { STALE_MS, snapshotAge } from "@/lib/freshness";
import { useStats } from "@/lib/useStats";

const TOOLS = [
  ["/check", "Check an amount", "Amount"],
  ["/linked", "Have I been linked?", "Address"],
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
