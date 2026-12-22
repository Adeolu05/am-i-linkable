# Security

Am I Linkable? is a privacy tool, so a leak is a security bug. Reports are
welcome for anything that could:

- send, log or store an amount, an address or its hash anywhere outside the
  visitor's browser;
- let the server, the host or a third party tell which amount or address a
  visitor checked (beyond the limits stated in [docs/PRIVACY.md](docs/PRIVACY.md));
- load code or data from another origin, or weaken the headers listed in
  [docs/AUDIT.md](docs/AUDIT.md);
- make the site show a wrong result (for example, "low risk" for an amount
  that matches a single recent deposit).

## How to report

Please report privately first: on the repository's **Security** tab, choose
**Report a vulnerability**. Include the page or file, what you did, and what
you saw. If a report is not sensitive (a typo in a header, a failing check on
your own fork), a normal issue is fine.

Please do not test against other people's addresses or try to disrupt the live
site or its data sources. Everything can be reproduced locally; see
[docs/RUNNING.md](docs/RUNNING.md).

## What to expect

This is a one-person project. Reports are read and answered as soon as
possible, and fixes ship to the live site as soon as they are ready. The check
anyone can run against the live site is:

```
node apps/web/scripts/privacy-audit.mjs https://am-i-linkable.vercel.app
```

## Supported version

Only the live site and the `main` branch are supported.
