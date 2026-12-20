import Link from "next/link";
import { HomePrompt } from "@/components/HomePrompt";
import { StatsStrip, StatsWindow } from "@/components/LiveStats";
import { SectionHead } from "@/components/Panel";

// Three steps in order: download, match, read.
const steps = [
  ["The same file for everyone", "Your browser downloads every deposit into the shielded pools from the last 30 days. Everyone gets identical bytes."],
  ["On your machine", "You type an amount. It is compared with those deposits right here in the page. Nothing is sent."],
  ["Stand out or blend in", "You get a risk level, the matching deposits, and ways to lower the risk. A risk signal, not proof."],
];

const promises = ["Your amount never leaves your device", "No cookies, accounts or analytics", "No third-party requests, fonts or scripts", "Public chain data only"];

export default function Home() {
  return (
    <main className="page space-y-20 pt-14 min-[1400px]:space-y-28 min-[1400px]:pt-20">
      <section className="grid items-start gap-12 lg:grid-cols-[1.05fr_0.95fr] min-[1400px]:grid-cols-[1.15fr_0.85fr] min-[1400px]:gap-20" aria-labelledby="hero">
        <div className="min-w-0 space-y-7">
          <p className="text-[15px] text-ink-muted">A Zcash privacy check that runs in your browser</p>
          <h1 id="hero" className="serif text-[clamp(40px,5.4vw,84px)] leading-[1.02] tracking-[-0.015em]">
            Checked here.
            <br />
            Sent nowhere.
          </h1>
          <p className="max-w-[52ch] text-[17px] leading-relaxed text-ink-muted min-[1400px]:text-[18px]">
            Before you move ZEC out of a shielded pool, see whether the amount could be matched to a recent deposit. The
            match runs on this machine; the privacy receipt on the check page proves it.
          </p>
          <HomePrompt />
        </div>
        <div className="min-w-0">
          <StatsWindow />
        </div>
      </section>

      <StatsStrip />

      <section id="how" aria-labelledby="how-title" className="scroll-mt-6">
        <SectionHead id="how-title">How it works</SectionHead>
        <ol className="cells">
          {steps.map(([title, body], i) => (
            <li key={title}>
              <p className="label">Step {i + 1}</p>
              <h3 className="serif mt-1.5 text-[21px]">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-10 lg:grid-cols-[1.25fr_1fr] min-[1400px]:gap-16">
        <div aria-labelledby="promise">
          <SectionHead id="promise">The privacy promise</SectionHead>
          <p className="max-w-[60ch] text-[17px] leading-relaxed min-[1400px]:text-[18px]">
            A privacy tool should not become a new leak. This site is built so its operators cannot learn what you check.
          </p>
          <ul className="mt-5 divide-y divide-line border-y border-line">
            {promises.map((p) => (
              <li key={p} className="flex items-baseline gap-3 py-3 text-[15px]">
                <span className="text-risk-low" aria-hidden="true">
                  ✓
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <Link
          href="/linked"
          prefetch={false}
          className="sheet group flex flex-col justify-between gap-6 p-6 transition-colors hover:border-line-strong"
          aria-labelledby="linked-card"
        >
          <div>
            <h2 id="linked-card" className="serif text-[26px] leading-tight">
              Have I been linked?
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-muted">
              Check a transparent address you already used, with a k-anonymous lookup: only a short hash prefix leaves
              your device, and you get back a whole bucket of addresses to search locally.
            </p>
          </div>
          <p className="text-[15px] font-semibold underline decoration-line-strong underline-offset-4 group-hover:decoration-ink">Check an address</p>
        </Link>
      </section>
    </main>
  );
}
