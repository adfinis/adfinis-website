import { expect, type Locator, type Page } from "@playwright/test"

export class HeroPage {
  readonly photo: Locator
  readonly overlay: Locator
  readonly heading: Locator
  readonly cta: Locator
  readonly triangles: Locator
  readonly logo: Locator
  readonly slant: Locator

  constructor(private readonly page: Page) {
    this.photo = page.getByAltText("Hero Image")
    const hero = page.locator("div").filter({ has: this.photo }).last()
    this.overlay = hero.locator("> .bg-linear-to-r")
    this.heading = hero.getByRole("heading", { level: 1 })
    this.cta = hero.locator("section a")
    this.triangles = hero.locator('svg[viewBox="0 0 696 150"]')
    this.logo = hero.locator("> div > img")
    this.slant = hero.locator('svg[viewBox="0 0 1000 105"]')
  }

  async open(locale: "en" | "ar") {
    await this.page.goto(`/${locale}`)
    await expect(this.heading).toBeVisible()
  }

  async box(locator: Locator) {
    return locator.first().evaluate((element) => {
      const { left, right } = element.getBoundingClientRect()
      return { left, right, width: right - left }
    })
  }

  /** Distance of each element to the left and right edge of the viewport. */
  async gaps(locator: Locator) {
    return locator.evaluateAll((elements) =>
      elements.map((element) => {
        const { left, right } = element.getBoundingClientRect()
        return {
          left: Math.round(left),
          right: Math.round(document.documentElement.clientWidth - right),
        }
      }),
    )
  }

  async styles(locator: Locator, property: string) {
    return locator.evaluateAll(
      (elements, name) =>
        elements.map((element) =>
          getComputedStyle(element).getPropertyValue(name),
        ),
      property,
    )
  }
}
