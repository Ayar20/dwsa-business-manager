import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Daily Bookkeeping | DWSA Business Manager",
  description: "Log and review daily income and expense transactions.",
};

export default function TransactionsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
