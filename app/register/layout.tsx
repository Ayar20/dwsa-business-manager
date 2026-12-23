import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Register Your Store | 7-Day Free Trial | DWSA Business Manager",
  description:
    "Start your 7-day free trial on DWSA Business Manager. Register your store in 60 seconds — all-in-one POS, barcode generator, stock tracker, and customer credit ledger with zero setup fees.",
  alternates: {
    canonical: "https://www.dwsabizmanager.xyz/register",
  },
  openGraph: {
    title: "Register Your Store | 7-Day Free Trial | DWSA Business Manager",
    description:
      "Start your 7-day free trial on DWSA Business Manager. All-in-one retail POS, barcode printing, and bookkeeping for African businesses.",
    url: "https://www.dwsabizmanager.xyz/register",
    siteName: "DWSA Business Manager",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Register Your Store | 7-Day Free Trial | DWSA Business Manager",
    description:
      "Start your 7-day free trial. All-in-one retail POS, barcode printing, and bookkeeping with zero setup fees.",
  },
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
