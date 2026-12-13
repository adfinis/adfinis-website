import Homepage from "@/app/homepage"
import { Locale } from "@/lib/locale"
import CookieNotice from "@/components/cookie-notice"
import { Metadata } from "next"
import { getHomepage } from "@/lib/strapi"
import { buildMetadata } from "@/lib/metadata"

export const dynamic = "force-dynamic"
export async function generateMetadata(): Promise<Metadata> {
  const locale = "ar" as Locale
  const data = await getHomepage(locale)
  // Self-referencing canonical only: Arabic stays out of hreflang, og:locale
  // and the sitemap until full Arabic SEO support.
  return buildMetadata({ data, locale })
}
export default function Home() {
  const locale = "ar" as Locale
  const activeLocale = {
    href: `/${locale.toLowerCase()}`,
    locale: locale,
    isActive: true,
  }
  return (
    <div lang="ar" dir="rtl">
      <Homepage activeLocale={activeLocale} />
      <CookieNotice locale={locale} />
    </div>
  )
}
