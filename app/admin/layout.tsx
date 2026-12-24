import React from "react";
import type { Metadata } from "next";
import { getSession } from "@/lib/auth/session";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "Super Admin Control Center | DWSA Platform",
  description: "Multi-tenant SaaS management, network metrics, tenant health, and security controls.",
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  if (!session?.userId) {
    redirect("/login");
  }

  // Role only: matching SUPERADMIN_EMAIL alone must not grant platform
  // access to a tenant account registered with that email. Server actions
  // additionally re-check the role in the database.
  const isSuperAdmin = session.role === "superadmin";

  if (!isSuperAdmin) {
    redirect("/");
  }

  return <div className="min-h-screen bg-slate-50 dark:bg-slate-950">{children}</div>;
}
