import type { Metadata } from "next";
import { SectionHead } from "@/components/Panel";
import { pageMeta } from "@/lib/site";
import { LinkedClient } from "./LinkedClient";

export const metadata: Metadata = pageMeta({
  path: "/linked",
  title: "Have I been linked?",
  description:
    "Check whether a transparent Zcash address's recent shield and unshield activity may be linkable, without telling the server which address you checked.",
});

const how = [
  ["Checked on your device", "The address is validated and hashed (SHA-256) in this page. Neither the address nor its hash is sent anywhere."],
  ["One bucket, shared by many", "Only the bucket your hash falls into is downloaded: a file with the hashes of over a thousand addresses. The server learns the bucket number, nothing more."],
  ["Or all of them", "Paranoid mode downloads every bucket, so the server cannot even tell which bucket you needed."],
  ["Counts, not counterparties", "Each event shows how many other deposits or withdrawals matched it, never who made them."],
];

export default function LinkedPage() {
  return (
    <main className="page space-y-12 pt-10 min-[1400px]:space-y-16 min-[1400px]:pt-14">
      <div className="max-w-[60rem] space-y-4">
        <p className="text-[15px] text-ink-muted">Have I been linked?</p>
        <h1 className="serif text-[clamp(32px,3.6vw,54px)] leading-[1.05] tracking-[-0.015em]">Could your past moves be linked?</h1>
        <p className="max-w-[62ch] text-[17px] leading-relaxed text-ink-muted min-[1400px]:text-[18px]">
          Paste a transparent address you used to move ZEC into or out of a shielded pool. See which of its deposits and withdrawals from the last 30 days
          stand out, without telling us which address you checked.
        </p>
      </div>

      <LinkedClient />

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
