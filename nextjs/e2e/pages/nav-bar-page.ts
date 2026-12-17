import { expect, type Locator, type Page } from "@playwright/test"

export class NavBarPage {
  readonly bar: Locator
  readonly logo: Locator
  readonly desktopLinks: Locator
  readonly dropdownColumns: Locator
  readonly mobileButton: Locator
  readonly mobileIcons: Locator
  readonly mobileSubLink: Locator

  constructor(private readonly page: Page) {
    this.bar = page.locator(".w-topbar").filter({ visible: true })
    this.logo = this.bar.getByAltText("Adfinis logo").filter({ visible: true })
    this.desktopLinks = page.locator("#nav-items > div > :is(div, a)")
    this.dropdownColumns = page.locator("#nav-items .border-neutral\\/30")
    this.mobileButton = this.bar.locator("nav button").first()
    this.mobileIcons = this.bar
      .locator("nav > span svg, ul svg")
      .filter({ visible: true })
    this.mobileSubLink = this.bar.getByText("Containers")
  }

  async open(locale: "en" | "ar") {
    await this.page.goto(`/${locale}`)
    await expect(this.bar).toBeVisible()
  }

  async openDropdown() {
    await this.desktopLinks.getByText("Solutions").hover()
    await expect(this.dropdownColumns).toHaveCount(2)
    await this.settle()
  }

  async openMobileSubmenu() {
    await this.mobileButton.click()
    await this.bar.getByText("Solutions").click()
    await expect(this.mobileSubLink).toBeVisible()
    await this.settle()
  }

  /** Headless UI keeps `data-enter` on an element while it animates in. */
  async settle() {
    await expect(this.bar.locator("[data-enter]")).toHaveCount(0)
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
