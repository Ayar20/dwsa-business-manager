import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://www.dwsabizmanager.xyz";

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/welcome", "/pricing", "/terms", "/privacy", "/login", "/register", "/r/"],
        disallow: [
          "/api/",
          "/admin",
          "/settings",
          "/inventory",
          "/pos",
          "/reports",
          "/debtors",
          "/transactions",
          "/customers",
          "/suppliers",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
