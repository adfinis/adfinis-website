import { describe, expect, test } from "vitest"
import { locales } from "./locale"
import { getDictionary as getServerDictionary } from "./get-dictionary.server"
import { getDictionary as getClientDictionary } from "./get-dictionary.client"
import en from "@/dictionaries/en.json"
import ar from "@/dictionaries/ar.json"

type Tree = { [key: string]: string | Tree }

// Flattens a dictionary into { "a.b.c": "value" } so key sets can be compared.
function flatten(tree: Tree, prefix = ""): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>(
    (acc, [key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key
      return typeof value === "string"
        ? { ...acc, [path]: value }
        : { ...acc, ...flatten(value, path) }
    },
    {},
  )
}

const placeholders = (value: string) => (value.match(/\$\{\w+\}/g) ?? []).sort()

const reference = flatten(en)

describe.each(locales)("dictionary %s", (locale) => {
  test("is served by the server and client loaders", async () => {
    const server = await getServerDictionary(locale)
    expect(getClientDictionary(locale)).toEqual(server)
  })

  test("has exactly the same keys as en", async () => {
    const dictionary = flatten((await getServerDictionary(locale)) as Tree)
    expect(Object.keys(dictionary).sort()).toEqual(
      Object.keys(reference).sort(),
    )
  })

  test("keeps every interpolation placeholder", async () => {
    const dictionary = flatten((await getServerDictionary(locale)) as Tree)
    for (const [key, value] of Object.entries(reference)) {
      expect(placeholders(dictionary[key]), key).toEqual(placeholders(value))
    }
  })

  test("labels every supported locale in the language selector", async () => {
    const { languageSelector } = await getServerDictionary(locale)
    expect(Object.keys(languageSelector.languages).sort()).toEqual(
      [...locales].sort(),
    )
  })
})

describe("Arabic dictionary", () => {
  test("translates every UI string except language names", () => {
    const arabicScript = /[؀-ۿ]/
    for (const [key, value] of Object.entries(flatten(ar))) {
      if (key.startsWith("languageSelector.languages.")) continue
      expect(value, key).toMatch(arabicScript)
    }
  })
})
