import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";
import { ThemeProvider, ThemeScript } from "@/components/theme/ThemeProvider";
import { getSession } from "@/lib/auth/session";
import DwsaAssistWidget from "@/components/support/DwsaAssistWidget";

// DWSA standard typeface: Inter for headings and body text.
// Self-hosted by Next.js at build time (no runtime Google Fonts request);
// globals.css falls back to system-ui if the webfont is unavailable.
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz"),
  title: {
    default: "DWSA Business Manager | POS, Inventory & Daily Bookkeeping Software",
    template: "%s | DWSA Business Manager",
  },
  description:
    "POS, inventory, customer credit book and bookkeeping for shops, supermarkets and service businesses in Nigeria. Starter ₦4,500/month, Growth ₦9,500/month, Enterprise ₦24,500/month, with a 7-day free trial.",
  keywords: [
    "POS software Nigeria",
    "inventory management software",
    "retail POS system",
    "offline POS app",
    "supermarket billing software",
    "thermal receipt printer app",
    "barcode generator and printer",
    "customer credit tracker",
    "Owo Onigbese debt ledger",
    "daily bookkeeping app",
    "Paystack POS",
    "provision store management",
    "DWSA Business Manager",
  ],
  authors: [{ name: "DWSA Business Solutions", url: "https://www.dwsabizmanager.xyz" }],
  creator: "DWSA Business Solutions",
  publisher: "DWSA Business Solutions",
  alternates: {
    canonical: "https://www.dwsabizmanager.xyz",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    title: "DWSA Business Manager | POS, Stock & Bookkeeping System",
    description:
      "POS checkout, thermal receipts, barcode printing, stock tracking and a customer credit book for retail and service businesses. 7-day free trial, no card required.",
    url: "https://www.dwsabizmanager.xyz",
    siteName: "DWSA Business Manager",
    locale: "en_NG",
    type: "website",
    images: [
      {
        url: "/icon-512.png",
        width: 512,
        height: 512,
        alt: "DWSA Business Manager Logo",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "DWSA Business Manager | POS, Inventory & Bookkeeping",
    description:
      "POS counter, stock tracking, thermal & WhatsApp receipts, and a customer credit book for retail businesses.",
    images: ["/icon-512.png"],
  },
  category: "business",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32", type: "image/x-icon" },
      { url: "/icon.png", sizes: "180x180", type: "image/png" },
    ],
    apple: { url: "/icon.png", sizes: "180x180", type: "image/png" },
    shortcut: "/favicon.ico",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      name: "DWSA Business Manager",
      url: "https://www.dwsabizmanager.xyz",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, Android, iOS, Windows, macOS",
      description:
        "All-in-one POS, barcode generator, inventory tracker, and financial accounting software for retail stores, supermarkets, and service businesses in Nigeria.",
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "NGN",
        name: "7-Day Free Trial",
        availability: "https://schema.org/InStock",
      },
      featureList: [
        "Offline-Ready Point of Sale (POS)",
        "Bluetooth & RawBT Thermal Receipt Printing",
        "WhatsApp Digital Invoices & Receipts",
        "Custom Barcode and QR Code Label Generator",
        "Customer Debtors Book (Owo Onigbese Tracker)",
        "Shift Cashier Register & Z-Report Audit",
        "Daily Net Profit & Loss Calculation",
        "Paystack Multi-Channel Checkout",
      ],
    },
    {
      "@type": "Organization",
      name: "DWSA Business Solutions",
      url: "https://www.dwsabizmanager.xyz",
      logo: "https://www.dwsabizmanager.xyz/icon-512.png",
    },
  ],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, headerList] = await Promise.all([getSession(), headers()]);
  const nonce = headerList.get("x-nonce") || undefined;

  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <ThemeScript nonce={nonce} />
        <script
          nonce={nonce}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className="min-h-full flex flex-col font-sans bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-150">
        <ThemeProvider>
          <ServiceWorkerRegister />
          {session ? (
            <AppShell
              storeName={session.storeName}
              businessType={session.businessType}
              currency={session.currency}
              userName={session.fullName}
              userRole={session.role}
              address={session.address}
              logoUrl={session.logoUrl}
            >
              {children}
            </AppShell>
          ) : (
            <main className="flex-1 flex flex-col">{children}</main>
          )}
        <DwsaAssistWidget />
        </ThemeProvider>
      </body>
    </html>
  );
}
