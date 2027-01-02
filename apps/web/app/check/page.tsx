import type { Metadata } from "next";
import { SectionHead } from "@/components/Panel";
import { pageMeta } from "@/lib/site";
import { CheckClient } from "./CheckClient";

export const metadata: Metadata = pageMeta({
  path: "/check",
  title: "Before you move",
  description: "Check whether withdrawing an amount from a Zcash shielded pool could be linked to a recent deposit. Runs entirely in your browser.",
});

const how = [
  ["Same file for everyone", "Opening this page downloads every deposit into the shielded pools from the last 30 days. Everyone gets identical bytes, so the download says nothing about you."],
  ["Checked on your device", "Pressing Check compares your amount with those deposits in this page. Nothing is sent; the privacy receipt shows it."],
  ["Why amounts matter", "What leaves the pool, fee included, is public. A withdrawal is easiest to link when only one or two recent deposits are exactly that amount. Many exact matches means you blend in."],
  ["A risk signal, not proof", "Someone with more information, such as exchange records, may know more. A low result does not guarantee privacy."],
];

export default function CheckPage() {
  return (
    <main className="page space-y-12 pt-10 min-[1400px]:space-y-16 min-[1400px]:pt-14">
      <div className="max-w-[60rem] space-y-4">
        <p className="text-[15px] text-ink-muted">Before you move</p>
        <h1 className="serif text-[clamp(32px,3.6vw,54px)] leading-[1.05] tracking-[-0.015em]">Could this withdrawal be linked?</h1>
        <p className="max-w-[62ch] text-[17px] leading-relaxed text-ink-muted min-[1400px]:text-[18px]">
          Enter the amount you plan to move out of a shielded pool to a transparent address. See how many recent
          deposits it could be matched to. Your amount never leaves this device.
        </p>
      </div>

      <CheckClient />

      <section id="how" aria-labelledby="how-title" className="scroll-mt-6">
        <SectionHead id="how-title">How this works</SectionHead>
        <ul className="cells">
          {how.map(([title, body]) => (
            <li key={title}>
              <h3 className="serif text-[20px]">{title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">{body}</p>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
