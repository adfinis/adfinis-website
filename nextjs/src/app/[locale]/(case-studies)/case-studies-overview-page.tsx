import { LinkedLocale } from "@/components/nav-bar/linked-locales-provider"
import { getCaseStudiesOverview } from "@/lib/strapi"
import { NavProvider } from "@/components/nav-bar/nav-context"
import NavBar from "@/components/nav-bar/nav-bar"
import HeroWrapper from "@/components/stapi/hero-wrapper"
import Intro from "@/components/intro"
import Text from "@/components/text"
import { renderSections } from "@/components/dynamic-zone/render-sections"
import Footer from "@/components/stapi/footer"
import { CASE_STUDIES_SLUGS } from "@/lib/slugs"
import CaseStudiesOverviewGridSection from "@/components/stapi/case-studies-overview-grid-section"
import { Locale } from "@/lib/locale"
import { parseTagFilter } from "@/lib/tag-filter"

export default async function CaseStudiesOverviewPage({
  activeLocale,
  searchParams,
}: {
  activeLocale: LinkedLocale
  searchParams?: Awaited<PageProps<"/[locale]/case-studies">["searchParams"]>
}) {
  const data = await getCaseStudiesOverview(activeLocale.locale)
  const locales = data.localizations.map((item: { locale: Locale }) => {
    return {
      href: `/${item.locale.toLowerCase()}/${CASE_STUDIES_SLUGS[item.locale.toLowerCase() as Locale]}`,
      locale: item.locale,
      isActive: false,
    }
  })
  locales.push(activeLocale)
  const filter = parseTagFilter(searchParams)

  const { hero, intro, sections } = data

  return (
    <>
      <NavProvider>
        <NavBar items={locales} />
        {hero && <HeroWrapper hero={hero} />}
      </NavProvider>
      {intro && (
        <Intro>
          <Text markdown={intro} />
        </Intro>
      )}
      <CaseStudiesOverviewGridSection
        locale={activeLocale.locale}
        filter={filter}
      />
      {sections &&
        sections.length > 0 &&
        sections.map((section: any, index: number) =>
          renderSections(section, index, activeLocale.locale),
        )}

      <Footer locale={activeLocale.locale} />
    </>
  )
}
