import type { Metadata } from "next";
import { Cairo, Noto_Sans_Arabic } from "next/font/google";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ContactProvider from "@/components/ContactProvider";
import { getContactInfo } from "@/lib/contact-info";
import SiteInfoProvider from "@/components/SiteInfoProvider";
import { getSiteInfo } from "@/lib/site-info";
import { getPublicServices } from "@/lib/services";

const cairo = Cairo({
  variable: "--font-cairo",
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700", "900"],
  display: "swap",
});

const notoSansArabic = Noto_Sans_Arabic({
  variable: "--font-noto-arabic",
  subsets: ["arabic"],
  weight: ["400", "700", "900"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "عنوان الحماية | حماية سياراتك هي أولويتنا",
  description: "شركة متخصصة في حماية السيارات بخدمات تظليل وحماية الطلاء ونانو سيراميك بأعلى جودة وأفضل الأسعار.",
  metadataBase: new URL("https://www.himaprotection.com"),
  alternates: { canonical: "/" },
  openGraph: {
    title: "عنوان الحماية",
    description: "حماية سياراتك هي أولويتنا",
    locale: "ar_SA",
    type: "website",
    images: [
      {
        url: "https://www.himaprotection.com/og-image.png",
        width: 1200,
        height: 630,
        alt: "عنوان الحماية | حماية سياراتك هي أولويتنا",
      },
    ],
  },
  icons: {
    icon: "/favicon.ico",
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'عنوان الحماية',
  url: 'https://www.himaprotection.com',
  logo: 'https://www.himaprotection.com/hima-logo.png',
  description: 'شركة متخصصة في حماية السيارات بخدمات تظليل وحماية الطلاء ونانو سيراميك.',
  areaServed: {
    '@type': 'Country',
    name: 'المملكة العربية السعودية',
  },
  contactPoint: {
    '@type': 'ContactPoint',
    telephone: '+966-50-000-0000',
    contactType: 'customer service',
    availableLanguage: ['Arabic'],
  },
}

const webSiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'عنوان الحماية',
  url: 'https://www.himaprotection.com',
  potentialAction: {
    '@type': 'SearchAction',
    target: 'https://www.himaprotection.com/services?q={search_term_string}',
    'query-input': 'required name=search_term_string',
  },
}

const localBusinessJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'LocalBusiness',
  name: 'عنوان الحماية',
  description: 'شركة متخصصة في حماية السيارات بخدمات تظليل وحماية الطلاء ونانو سيراميك.',
  url: 'https://www.himaprotection.com',
  logo: 'https://www.himaprotection.com/hima-logo.png',
  image: 'https://www.himaprotection.com/og-image.png',
  telephone: '+966500000000',
  email: 'info@himaprotection.com',
  address: {
    '@type': 'PostalAddress',
    addressCountry: 'SA',
    addressLocality: 'الرياض',
    addressRegion: 'الرياض',
  },
  geo: {
    '@type': 'GeoCoordinates',
    latitude: '24.7136',
    longitude: '46.6753',
  },
  areaServed: {
    '@type': 'Country',
    name: 'المملكة العربية السعودية',
  },
  openingHoursSpecification: {
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    opens: '09:00',
    closes: '23:00',
  },
}

const PUBLIC_PATHS = ['/', '/about', '/services', '/offers', '/booking', '/contact', '/dealers', '/staff-login', '/partner-login', '/partner'];

function isPublicPath(pathname: string) {
  if (PUBLIC_PATHS.includes(pathname)) return true;
  if (pathname.startsWith('/services/')) return true;
  return false;
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [contact, siteInfo, services] = await Promise.all([getContactInfo(), getSiteInfo(), getPublicServices()]);
  const businessJsonLd = { ...localBusinessJsonLd, telephone: contact.phone };
  const organizationJsonLd = {
    ...jsonLd,
    contactPoint: { ...jsonLd.contactPoint, telephone: contact.phone },
  };

  return (
    <html lang="ar" dir="rtl" className={`${cairo.variable} ${notoSansArabic.variable} h-full antialiased`}>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(webSiteJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(businessJsonLd) }}
        />
      </head>
      <body className={`${cairo.className} min-h-full flex flex-col bg-[#0A0A0B] text-white`}>
        <ContactProvider value={contact}>
          <SiteInfoProvider value={siteInfo}>
            <Header />
            <div className="flex-1">{children}</div>
            <Footer services={services.filter((s) => s.meta_title !== 'package').map((s) => ({ id: s.id, name: s.name }))} />
          </SiteInfoProvider>
        </ContactProvider>
      </body>
    </html>
  );
}
