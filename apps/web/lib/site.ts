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
