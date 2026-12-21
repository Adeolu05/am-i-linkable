import Link from "next/link";
import { LivePool } from "@/components/LivePool";
import { StatsStrip } from "@/components/LiveStats";

const things = [
  ["Amounts are public.", "Shielding hides who sent what. The amount and time you move in or out are still visible on the chain."],
  ["Matching amounts link up.", "Withdraw the same amount you deposited, soon after, and the two can be connected by anyone watching."],
  ["Crowds protect you.", "When many recent deposits share your amount, nobody can tell which one was yours."],
] as const;

export default function Home() {
  return (
    <main>
      <LivePool />

      <div className="page">
        <StatsStrip />
      </div>

      <section aria-labelledby="know" className="page pb-20 pt-24 min-[1400px]:pt-28">
        <h2 id="know" className="serif text-[clamp(32px,3.4vw,46px)] leading-tight">
          Three things to know
        </h2>
        <ol className="mt-10 grid gap-5 md:grid-cols-3">
          {things.map(([title, body], i) => (
            <li key={title} className="rounded-[var(--radius-sheet)] border border-line bg-sheet p-7">
              <p className="serif text-[40px] leading-none text-accent">{i + 1}</p>
              <h3 className="mt-5 text-[21px] font-semibold leading-snug">{title}</h3>
              <p className="mt-2 leading-relaxed text-ink-muted">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="addr-h" className="page pb-24">
        <div className="flex flex-wrap items-center gap-x-12 gap-y-6 rounded-2xl bg-ink p-8 text-bg sm:p-10">
          <div className="min-w-0 flex-[999_1_420px]">
            <p className="text-sm font-semibold opacity-75">Already moved ZEC?</p>
            <h2 id="addr-h" className="serif mt-1.5 text-[clamp(28px,3vw,38px)] leading-tight">
              Check an address you used
            </h2>
            <p className="mt-2 max-w-[60ch] leading-relaxed opacity-80">
              See which of its deposits and withdrawals from the last 30 days stand out. Only a short code shared by over a thousand addresses ever leaves your device, or nothing at all in Paranoid mode.
            </p>
          </div>
          <Link
            href="/linked"
            prefetch={false}
            className="inline-flex min-h-12 flex-[1_1_220px] items-center justify-center rounded-[10px] bg-bg px-6 font-semibold text-ink hover:opacity-90"
          >
            Check an address
          </Link>
        </div>
      </section>

      <section id="privacy" aria-labelledby="proof-h" className="scroll-mt-6 border-y border-line">
        <div className="page flex flex-wrap items-center gap-x-16 gap-y-6 py-20">
          <p aria-hidden="true" className="serif text-[clamp(140px,16vw,220px)] leading-[0.8] text-risk-low">
            0
          </p>
          <div className="min-w-0 flex-[1_1_420px]">
            <h2 id="proof-h" className="serif text-[clamp(30px,3.2vw,42px)] leading-tight">
              Zero requests when you press Check.
            </h2>
            <p className="mt-3 max-w-[56ch] text-[17px] leading-relaxed text-ink-muted">
              Your amount never leaves your device. Every check comes with a privacy receipt: your browser&rsquo;s own list of every request the page made. No cookies, accounts or analytics.
            </p>
            <details className="explain mt-5 max-w-[56ch]">
              <summary>How can that work?</summary>
              <p className="mt-2 leading-relaxed text-ink-muted">
                Everyone downloads the same file of recent deposits, so the download says nothing about you. The matching, including the pool above, happens in your browser.
              </p>
            </details>
          </div>
        </div>
      </section>
    </main>
  );
}
