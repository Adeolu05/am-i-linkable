# Matching: how "Before you move" scores an amount

Status: v2, 2027-01-02 (v1: 2026-10-14; what changed and why is under
[Why only exact matches count](#why-only-exact-matches-count)). Code:
`packages/core/src/match.ts` (pure, no I/O, runs in the browser). Results are a **risk indicator, not proof**: they say a withdrawal
*may be linkable*, never that anyone *is linked*.

## The question

You plan to withdraw (unshield) **P** ZEC from a shielded pool to a transparent
address. Could someone pair that withdrawal with the deposit (shield) that
funded it, using only public amounts and timing?

## Inputs

- **P**, as typed. It is converted to zatoshis with exact string arithmetic
  (`parseZecToZat`): no floating point, at most 8 decimal places, never above
  the 21M ZEC supply.
- **F**, optional: the network fee the wallet shows for this withdrawal
  (`parseFeeToZat`). Empty means unknown. Zero means P already includes the
  fee. Above 0.01 ZEC it is refused as a slip: the largest fee in the sample
  below was 0.002 ZEC. Like P, it never leaves the browser.
- **Now**, the current time.
- **Recent deposits**: every non-dust shield event from the last 30 days
  (`GET /api/v2/shields`; identical for every visitor). P itself never leaves
  the browser.

Each deposit carries its time, amount, pool and the **first 12 hex characters
of its transaction id** (48 bits). Full ids were 85% of the payload, which
dropped from about 2.0 MB to about 0.65 MB gzipped (0.55 MB brotli); 12
characters are plenty to compare with the id your wallet shows. The page never
links to a block explorer, because opening one would tell that site which
transaction you are interested in.

## What the chain shows

Every amount in the data is what crossed a pool's turnstile. A deposit is what
entered the pool. A withdrawal is **everything that left it, the fee
included**: if 2.5 ZEC arrives at a transparent address and the fee was
0.00003 ZEC, the chain shows 2.50003 ZEC leaving the pool, and that is the
amount the collector stores (`indexer/src/turnstile.ts`; checked on 1 January
2027 against six mainnet withdrawals read from a block explorer's API: all six
are stored as arrived plus fee).

So someone who deposits X and later withdraws all of it takes **exactly X**
out of the pool, whatever the fee was. The fee only decides how much of X
arrives. An observer pairing withdrawals with deposits looks for equal
amounts.

## Signals

1. **Pool-side amounts**: what this withdrawal may take out of the pool.
   - F given: one amount, `P + F`.
   - F not given: P as typed (in case it already includes the fee), and P plus
     each **usual fee**: 3,000, 4,000 and 15,000 zat. Each is one *reading* of
     the plan.
2. **Matches**, per reading: deposits of exactly that pool-side amount.
3. **Anonymity set**, per reading: the number of matches. This is the crowd
   the withdrawal blends into, if that reading is the true one.
4. **Recency**, per reading: how long ago the newest match happened.

Each reading is scored by the table below, and **the riskiest reading decides
the result**: the tool cannot know which one is true, and a result is only as
safe as its riskiest reading. Between equally risky readings the smaller crowd
is shown, then the newer deposit. The result names the reading that decided
it, lists every reading in a table, and when another reading has a crowd of 10
or more it says so, because sending that exact total is something the person
can act on. Giving F removes the guessing: one reading, one exact answer.

### The usual fees

From every 15th block over the 15 days to 1 January 2027 (blocks 3,722,335 to
3,739,600; 1,151 blocks read, one failed to load), the fee on the 442 non-dust
withdrawals was:

| Fee (zat) | Withdrawals | Share |
|---:|---:|---:|
| 3,000 | 257 | 58% |
| 15,000 | 73 | 17% |
| 4,000 | 31 | 7% |
| 5,000 | 19 | 4% |
| 6,000 | 16 | 4% |
| 20,000 | 9 | 2% |
| 16 other values | 37 | 8% |

Median 3,000, 95th percentile 20,000, 99th 62,000, largest 200,000. A usual
fee is one that paid for at least 1 in 20 of them: the first three rows, 82%
together. Each extra fee is one more reading in which somebody else's deposit
can raise the result by coincidence, so the list stops there; anyone whose
wallet shows another fee can enter it and get an exact answer. The sample is
small and fees change with wallets and network upgrades: re-measure before
trusting the list for long.

Checking against the usual fees, instead of a band, was proposed by
skazistp-cpu in ZecHub/zechub-wiki#1623.

### Why only exact matches count

Version 1 counted every deposit X with `0 <= X - P <= 100,000 zat` as a match,
on the reasoning that the pool pays out P plus a fee, so a deposit a little
larger than P could have funded it. That reasoning treated the stored
withdrawal amount as what arrives. It is what leaves the pool, fee included,
so the band added deposits that an observer can rule out, and it made crowds
look larger than they are.

Measured on the live data of 1 January 2027 (28,286 deposits and 30,616
withdrawals in 30 days), pairing every withdrawal with every earlier deposit
within 100,000 zat either way:

- A difference of **exactly 0** occurs 177,136 times. The next most common
  positive difference (6,000 zat) occurs 30,342 times.
- Differences **below zero**, where the deposit is smaller than the withdrawal
  and no fee can explain the pair, are as common as those above: 2,170,346
  pairs against 1,868,900. The most common of them (-6,000 zat) occurs 41,380
  times. These are coincidences between amounts on a common grid, not links.
- Timing says the same. Of the 23,766 withdrawals with at least 7 days of
  data before them, 16.7% have a deposit of exactly their amount in the hour
  before them. For a deposit 3,000 zat larger it is 0.05%, and for one 15,000
  zat larger 0.03%.
- Of the 1,127 withdrawals of the last 24 hours, the band rated 685 as
  blended in. 117 of those had only one or two deposits of exactly their
  amount, and 427 had none at all. Going the other way, 249 that the band
  showed with a small crowd had no exact match.

## Scoring

| Anonymity set | Newest match within 7 days | Older than 7 days |
|---|---|---|
| 0 | low | low |
| 1–2 | **high** | medium |
| 3–9 | medium | medium |
| 10 or more | low | low |

- 10 or more deposits of exactly the amount: the withdrawal blends in, and an
  observer cannot tell which deposit funded it.
- 3–9 deposits: a small crowd. If one of them paid for the withdrawal, a blind
  guess is right at least 1 time in 9, so this is never low. A time gap weakens
  the link but adds nobody to hide among. (Until 1 January 2027 this was low once
  every match was older than 7 days.)
- 1–2 deposits: an amount match narrows it to one or two candidates.
- 7 days: timing correlation weakens as the gap grows, but it does not vanish.

## Suggestions

Suggestions are shown only when the risk is medium or high.

- **Wait**: the same rule re-applied to every reading 1, 3, 7, 14 and 30 days
  from now (the matching deposits are kept; only their age changes). Shown
  only if waiting changes the level.
- **Use a common amount instead**: pool-side amounts from half the plan up to
  the plan that 10 or more deposits share exactly. A suggestion is a **total
  to take out of the pool, fee included**, because an exact crowd can only be
  promised for a total. With F given it is shown as the amount to enter (the
  total less F). Without F it is shown as the total, and trying it checks that
  total with a fee of 0. The three largest crowds are shown, the one closest
  to the plan first among equals.
- **Split**: up to three such totals, each with an anonymity set of at least 10,
  together covering at least 95% of P (the remainder stays shielded). Offered
  only if no single common amount within 5% of P exists, because one common
  amount is simpler and leaks less. Parts should be sent hours or days apart,
  to different addresses; parts sent together can be added back up.

**Dust** (P at or below 0.001 ZEC) returns: *"This amount is too small and
common to match meaningfully."*

## Limits (please read)

- **Only 30 days of deposits.** Someone with full chain history can match a
  unique amount from months ago. Waiting weakens *timing* links, not *amount*
  links.
- **Amounts and timing only.** It ignores other signals: address reuse, wallet
  fingerprints (fees, output counts, expiry heights), network-level
  observation, exchange records, and any knowledge an observer has about you.
- **Deposits only.** It does not model chains of shielded hops, pool
  migrations, or withdrawals split across several transactions.
- **Fees paid inside the pool are not followed.** Someone who deposits X, makes
  a shielded transfer whose fee comes out of those funds, and then withdraws
  everything takes a little less than X out of the pool. Only an exact match
  is counted, so that pair is missed. In the 1 January data such pairs are
  hard to tell from coincidence: a deposit 2,000 zat larger than the
  withdrawal in the hour before it shows up for 0.6% of withdrawals, and one
  2,000 zat smaller, which no fee explains, for 0.2%.
- **The fee is a guess unless you give it.** Without F, a withdrawal whose fee
  is not one of the three usual ones (about 1 in 5) is only checked as typed.
- **No user-specific knowledge.** It cannot know which deposit was yours. A high
  result may come from someone else's deposit that happens to match.
- **Fixed thresholds.** The usual fees, the crowd size (10) and the recency
  cut-off (7 days) are simple, documented choices, not statistical
  guarantees.

A low result does not guarantee privacy. A high result means a public pattern
exists, not that anyone has linked you.

## Network stats (home page)

`computeLinkStats` (packages/core) applies the checker's rule to every
non-dust withdrawal and publishes **counts only** at `GET /api/v1/stats`.
Here the pool-side amount of each withdrawal is known, so there is nothing to
read two ways: a match is an earlier deposit of exactly the withdrawal's
amount. The same holds for the per-address numbers behind "Have I been
linked?" (`computeLinkInfo`). Files written under this rule carry
`"rule": "exact"`; the pages word their notes by it, so a page never describes
numbers counted the old way as exact.

- **stood out**: only 1 or 2 matching deposits in the withdrawal's lookback.
  These may be linkable; this is the headline.
- **blended in**: 10 or more matching deposits.
- **matched**: at least one matching deposit. Kept in the data, never used as
  a headline, because it counts withdrawals that blended into large crowds and
  so overstates risk.

### Why a fixed lookback

We hold exactly the last 30 days of deposits. If every withdrawal were simply
compared with "all earlier deposits we have", a withdrawal from 28 days ago
would be compared with 2 days of history and one from yesterday with 29.
Older withdrawals would then find fewer matches and "stand out" more often,
only because their history is missing. That inflates the stood-out count.

So every withdrawal is compared with a **fixed lookback that lies entirely
inside our data**, and withdrawals that do not have that full lookback are not
counted:

| View | Withdrawals counted | Each compared with |
|---|---|---|
| Headline: last 24 hours | all withdrawals of the last 24 hours | the **29 days** before it |
| Long view (tiles) | withdrawals of the last **23 days** | the **7 days** before it |

29 days is the longest lookback every last-24-hour withdrawal fully has: one
made 24 hours ago reaches back exactly to the start of the 30-day window. The
long view uses 7 days so that 23 days of withdrawals can all be judged the same
way. A shorter lookback finds fewer matches than the checker's 30 days, so the
long view's stood-out share is not directly comparable with the headline; the
site labels it "vs the 7 days before them".

Tests (`stats.test.ts`) include a steady stream of identical deposits and
withdrawals: the naive method flags the oldest withdrawals as standing out;
the fixed-lookback view flags none.
