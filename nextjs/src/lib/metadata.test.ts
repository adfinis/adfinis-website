import { describe, expect, test } from "vitest"
import { buildMetadata } from "./metadata"

describe("buildMetadata og:locale", () => {
  test.each([
    ["en", "en_US"],
    ["en-au", "en_AU"],
    ["nl", "nl_NL"],
    ["de-ch", "de_CH"],
    ["de-de", "de_DE"],
  ] as const)("maps %s → %s", (locale, expected) => {
    const metadata = buildMetadata({ data: {}, locale })
    expect(metadata.openGraph).toMatchObject({ locale: expected })
  })

  test("omits og:locale for Arabic", () => {
    const metadata = buildMetadata({ data: {}, locale: "ar" })
    expect(metadata.openGraph?.locale).toBeUndefined()
  })
})
