import { expect, test } from "@playwright/test"
import { HeroPage } from "./pages/hero-page"

// The mock Strapi answers with the same Hero for every locale, so the Arabic
// decoration has to be the exact mirror image of the English one.
test("the Arabic hero mirrors its decoration, not its photo", async ({
  page,
}) => {
  const hero = new HeroPage(page)
  const measure = async (locale: "en" | "ar") => {
    await hero.open(locale)
    return {
      triangles: await hero.gaps(hero.triangles),
      cta: await hero.gaps(hero.cta),
      flips: [
        ...(await hero.styles(hero.triangles, "scale")),
        ...(await hero.styles(hero.slant, "scale")),
      ],
      overlay: (await hero.styles(hero.overlay, "background-image"))[0],
      photo: await hero.styles(hero.photo, "scale"),
    }
  }

  const english = await measure("en")
  const arabic = await measure("ar")

  for (const part of ["triangles", "cta"] as const) {
    expect(english[part], part).not.toHaveLength(0)
    expect(arabic[part], part).toEqual(
      english[part].map(({ left, right }) => ({ left: right, right: left })),
    )
  }
  expect(english.flips).toEqual(["none", "none", "none"])
  expect(arabic.flips).toEqual(["-1 1", "-1 1", "-1 1"])
  expect(english.overlay).toContain("to right")
  expect(arabic.overlay).toContain("to left")
  expect(arabic.photo).toEqual(["none"])
})

// Logo files are as wide as the triangle and carry the logo at their right end
// (here x 490 to 660 of 696), so moving the file alone is not enough.
test("the Arabic hero logo sits in the mirrored triangle, unmirrored", async ({
  page,
}) => {
  test.skip((page.viewportSize()?.width ?? 0) < 768, "hidden on mobile")
  const hero = new HeroPage(page)
  await hero.open("ar")

  const logo = await hero.box(hero.logo)
  const triangle = await hero.box(hero.triangles)
  expect(await hero.styles(hero.logo, "scale")).toEqual(["none"])
  expect(logo.left + (490 / 696) * logo.width).toBeGreaterThan(triangle.left)
  expect(logo.left + (660 / 696) * logo.width).toBeLessThan(
    triangle.left + 0.4 * triangle.width,
  )
})
