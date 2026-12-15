import { describe, expect, test, vi } from "vitest"

vi.mock("next/headers", () => ({
  draftMode: vi.fn(async () => ({ isEnabled: false })),
}))
vi.mock("next/navigation", () => ({ notFound: vi.fn() }))

import {
  buildContentEntries,
  buildHomepageEntries,
  buildIndexEntries,
  renderSitemapXml,
} from "./sitemap"

const PUBLISHED = ["en", "en-au", "nl", "de-ch", "de-de"]

describe("sitemap locales", () => {
  test("homepage entries list only published locales", () => {
    const entries = buildHomepageEntries()
    expect(entries).toHaveLength(PUBLISHED.length + 1)
    expect(entries.some((entry) => entry.loc.endsWith("/ar"))).toBe(false)
    expect(entries[0].alternates?.map((alt) => alt.locale)).toEqual(PUBLISHED)
  })

  test("index entries list only published locales", () => {
    const entries = buildIndexEntries((locale) => `/${locale}/news`)
    expect(entries.map((entry) => entry.loc)).toEqual(
      PUBLISHED.map((locale) => `/${locale}/news`),
    )
  })

  test("content entries drop Arabic localizations but keep the rest", () => {
    const entries = buildContentEntries(
      [
        {
          locale: "en",
          slug: "about",
          localizations: [
            { locale: "de-CH", slug: "ueber-uns" },
            { locale: "ar", slug: "about" },
          ],
        },
      ],
      (locale, slug) => `/${locale}/${slug}`,
    )
    expect(entries.map((entry) => entry.loc)).toEqual([
      "/en/about",
      "/de-ch/ueber-uns",
    ])
    expect(entries[0].alternates?.map((alt) => alt.locale)).toEqual([
      "en",
      "de-ch",
    ])
  })

  test("rendered XML has no Arabic URLs or unmapped hreflang values", () => {
    const xml = renderSitemapXml([
      ...buildHomepageEntries(),
      ...buildIndexEntries((locale) => `/${locale}/blogs`),
    ])
    expect(xml).not.toContain("/ar")
    expect(xml).not.toContain('hreflang="undefined"')
    expect(xml).toContain('hreflang="de-CH"')
    expect(xml).toContain('hreflang="x-default"')
  })
})
