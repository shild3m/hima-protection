import type { Metadata } from 'next'
import HomeContent from '@/components/HomeContent'
import { getPublicServices } from '@/lib/services'
import { isPackage } from '@/lib/package-utils'

export const metadata: Metadata = {
  title: 'عنوان الحماية | حماية سياراتك هي أولويتنا',
  description:
    'شركة متخصصة في حماية السيارات بخدمات تظليل وحماية الطلاء ونانو سيراميك بأعلى جودة وأفضل الأسعار.',
  alternates: { canonical: '/' },
  openGraph: {
    title: 'عنوان الحماية | حماية سياراتك هي أولويتنا',
    description: 'حماية سياراتك هي أولويتنا، تظليل، حماية طلاء، نانو سيراميك.',
    url: '/',
    locale: 'ar_SA',
    type: 'website',
  },
}

export default async function HomePage() {
  const allServices = await getPublicServices()
  const services = allServices.filter((s) => !isPackage(s))
  const packages = allServices.filter(isPackage)
  return <HomeContent services={services} packages={packages} />
}
