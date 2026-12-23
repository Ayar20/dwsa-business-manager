import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Record Transaction | DWSA Business Manager",
  description: "Log a new sale or expense for your store.",
};

export default function NewTransactionLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
