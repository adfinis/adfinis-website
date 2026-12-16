import CardGroup from "@/components/cards/card-group"
import CardArticle from "@/components/cards/card-article"
import Container from "@/components/container"
import { CASE_STUDIES_SLUGS } from "@/lib/slugs"
import { getCaseStudiesGrid } from "@/lib/strapi"
import TagFilter from "@/components/tag-filter"
import {
  mapTagsToCardLabels,
  hasTagFilter,
  type TagFilter as TagFilterValue,
} from "@/lib/tag-filter"
import { getDictionary } from "@/lib/get-dictionary.server"
import { Locale } from "@/lib/locale"

export default async function CaseStudiesOverviewGridSection({
  locale,
  filter,
}: {
  locale: Locale
  filter?: TagFilterValue
}) {
  const [data, dictionary] = await Promise.all([
    getCaseStudiesGrid(locale, filter),
    getDictionary(locale),
  ])
  const overview = {
    text: dictionary.cardLabels.caseStudy,
    href: `/${locale}/${CASE_STUDIES_SLUGS[locale.toLowerCase() as Locale]}`,
  }
  const cards = data.map((item: any) => {
    return {
      key: `case_study_${item.id}`,
      title: item.card_title,
      subtitle: item.card_subtitle,
      description: "",
      imageUrl: item.hero?.background_image?.url,
      logoUrl: item.client_image?.url,
      categories: mapTagsToCardLabels(overview, item.tags),
      href: `${overview.href}/${item.slug}`,
    }
  })
  return (
    <>
      <TagFilter locale={locale} filter={filter} />
      <Container padding="both-padding" background="neutral">
        {hasTagFilter(filter) && cards.length === 0 && (
          <p data-testid="no-results">{dictionary.filters.noResults}</p>
        )}
        <CardGroup maxWidth="none" testId="card-grid">
          {cards.map((card: any) => (
            <CardArticle {...card} key={card.key} />
          ))}
        </CardGroup>
      </Container>
    </>
  )
}
