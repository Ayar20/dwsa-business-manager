import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Store Settings | DWSA Business Manager",
  description: "Configure your store profile, currency, and staff access.",
};

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
