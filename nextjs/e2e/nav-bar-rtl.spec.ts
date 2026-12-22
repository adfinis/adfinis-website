import { expect, test, type Locator } from "@playwright/test"
import { NavBarPage } from "./pages/nav-bar-page"

type Gaps = { left: number; right: number }[]

const mirror = (gaps: Gaps) =>
  gaps.map(({ left, right }) => ({ left: right, right: left }))

// The mock Strapi answers with the same menu for every locale, so the Arabic
// bar has to be the exact mirror image of the English one.
async function expectMirrored(
  navBar: NavBarPage,
  openMenu: () => Promise<void>,
  parts: Record<string, Locator>,
) {
  const measure = async () => {
    const gaps: Record<string, Gaps> = {}
    for (const [name, locator] of Object.entries(parts)) {
      gaps[name] = await navBar.gaps(locator)
      expect(gaps[name], name).not.toHaveLength(0)
    }
    return gaps
  }

  await navBar.open("en")
  await openMenu()
  const english = await measure()

  await navBar.open("ar")
  await openMenu()
  const arabic = await measure()
  for (const name of Object.keys(parts)) {
    expect(arabic[name], name).toEqual(mirror(english[name]))
  }
}

test.describe("desktop", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) < 1024)

  test("the Arabic nav bar and dropdown mirror the English ones", async ({
    page,
  }) => {
    const navBar = new NavBarPage(page)
    await expectMirrored(navBar, () => navBar.openDropdown(), {
      bar: navBar.bar,
      logo: navBar.logo,
      links: navBar.desktopLinks,
      columns: navBar.dropdownColumns,
    })

    expect(
      await navBar.styles(navBar.dropdownColumns, "border-left-width"),
    ).toEqual(["1px", "0px"])
    expect(await navBar.styles(navBar.logo, "scale")).toEqual(["none"])
  })
})

test.describe("mobile", () => {
  test.skip(({ viewport }) => (viewport?.width ?? 0) >= 1024)

  test("the Arabic submenu and its arrows mirror the English ones", async ({
    page,
  }) => {
    const navBar = new NavBarPage(page)
    const scales: string[][] = []
    await expectMirrored(
      navBar,
      async () => {
        await navBar.openMobileSubmenu()
        scales.push(await navBar.styles(navBar.mobileIcons, "scale"))
      },
      {
        bar: navBar.bar,
        logo: navBar.logo,
        icons: navBar.mobileIcons,
        link: navBar.mobileSubLink,
      },
    )

    const [english, arabic] = scales
    expect(new Set(english)).toEqual(new Set(["none"]))
    expect(new Set(arabic)).toEqual(new Set(["-1 1"]))
    expect(await navBar.styles(navBar.logo, "scale")).toEqual(["none"])
  })
})
