// The site's public address and the text used for link previews, robots.txt
// and the sitemap. One place, so a move to another domain is a one-line change.

import type { Metadata } from "next";

export const SITE_URL = "https://am-i-linkable.vercel.app";
export const SITE_NAME = "Am I Linkable?";
export const SITE_DESCRIPTION =
  "A free tool that tells Zcash users whether their transparent-to-shielded movements can be linked, without learning what they checked.";

/** The card shown when a link to the site is shared (public/og.png, 1200 x 630). */
const PREVIEW_IMAGE = {
  url: "/og.png",
  width: 1200,
  height: 630,
  type: "image/png",
  alt: 'Am I Linkable? Every deposit leaves a trace. Does yours stand out? A field of deposits with one matching deposit joined to "You", marked high risk.',
};

/** Link-preview and canonical tags for one page. Every page carries the same preview image. */
export function pageMeta(page: { path: string; title?: string; description?: string }): Metadata {
  const description = page.description ?? SITE_DESCRIPTION;
  const shown = page.title ? `${page.title} · ${SITE_NAME}` : SITE_NAME;
  return {
    ...(page.title ? { title: page.title } : {}),
    description,
    alternates: { canonical: page.path },
    openGraph: { type: "website", siteName: SITE_NAME, title: shown, description, url: page.path, images: [PREVIEW_IMAGE] },
    twitter: { card: "summary_large_image", title: shown, description, images: [PREVIEW_IMAGE] },
  };
}

/**
 * The tab icon (public/icon.svg), written into the page itself as a data URL.
 * As a file, the browser fetched it again each time the address changed (home
 * to the check page), and that fetch landed in the privacy receipt as a
 * request made after the check. Written inline, showing it needs no request.
 * A test keeps this in step with the file.
 */
export const ICON_DATA_URL =
  "data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20viewBox=%220%200%2064%2064%22%3E%3Crect%20width=%2264%22%20height=%2264%22%20rx=%2214%22%20fill=%22%230c110f%22/%3E%3Ccircle%20cx=%2214%22%20cy=%2232%22%20r=%228%22%20fill=%22%23e8eee9%22/%3E%3Ccircle%20cx=%2250%22%20cy=%2232%22%20r=%228%22%20fill=%22%23ff7a8c%22/%3E%3Cpath%20d=%22M22%2032%20C31%2018%2C%2033%2046%2C%2042%2032%22%20fill=%22none%22%20stroke=%22%23ff7a8c%22%20stroke-width=%224%22%20stroke-linecap=%22round%22/%3E%3C/svg%3E";
