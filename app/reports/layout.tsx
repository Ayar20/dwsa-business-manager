import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Profit & Loss Reports | DWSA Business Manager",
  description: "Analyse weekly, monthly, and custom period profit and loss.",
};

export default function ReportsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
