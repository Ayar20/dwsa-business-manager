import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Stock Inventory | DWSA Business Manager",
  description: "View and manage your product stock, quantities, and pricing.",
};

export default function InventoryLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
