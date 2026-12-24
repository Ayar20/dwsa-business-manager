import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Register Your Store | 7-Day Free Trial | DWSA Business Manager",
  description:
    "Start a 7-day free trial on DWSA Business Manager (Starter ₦4,500/month after trial). POS, barcode labels, stock tracker and customer credit book. No card required for the trial.",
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
      "Start a 7-day free trial. POS, barcode printing, stock tracking and bookkeeping. No card required for the trial.",
  },
};

export default function RegisterLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
