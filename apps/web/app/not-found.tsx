import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found",
  description: "This page does not exist.",
  alternates: {},
  robots: { index: false },
};

export default function NotFound() {
  return (
    <main className="page space-y-8 pt-10 min-[1400px]:pt-14">
      <div className="max-w-[60rem] space-y-4">
        <p className="text-[15px] text-ink-muted">Error 404</p>
        <h1 className="serif text-[clamp(32px,3.6vw,54px)] leading-[1.05] tracking-[-0.015em]">This page does not exist.</h1>
        <p className="max-w-[62ch] text-[17px] leading-relaxed text-ink-muted min-[1400px]:text-[18px]">
          The link may be old or mistyped. Nothing was checked and nothing was sent. Pick one of the two tools:
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Link href="/check" prefetch={false} className="btn btn-fill">
          Check an amount
        </Link>
        <Link href="/linked" prefetch={false} className="btn">
          Check an address
        </Link>
        <Link href="/" prefetch={false} className="btn">
          Home
        </Link>
      </div>
    </main>
  );
}
