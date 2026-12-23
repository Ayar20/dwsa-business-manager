import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign In | DWSA Business Manager",
  description:
    "Sign in to your DWSA Business Manager dashboard. Fast retail POS counter, barcode scanning, stock tracking, and daily bookkeeping.",
  alternates: {
    canonical: "https://www.dwsabizmanager.xyz/login",
  },
  openGraph: {
    title: "Sign In | DWSA Business Manager",
    description:
      "Access your retail POS, stock inventory, and financial ledger on DWSA Business Manager.",
    url: "https://www.dwsabizmanager.xyz/login",
    siteName: "DWSA Business Manager",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "Sign In | DWSA Business Manager",
    description:
      "Access your retail POS counter, inventory, and bookkeeping on DWSA Business Manager.",
  },
};

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
