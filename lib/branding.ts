import clientConfig from "@/client.config.json";

export interface ClientBranding {
  clientName: string;
  shortName: string;
  businessType: string;
  address: string;
  phone: string;
  email: string;
  currency: string;
  logoPath: string;
  description: string;
}

/**
 * Returns active client branding metadata.
 * Environment variables override client.config.json for dynamic container/cloud deployments.
 */
export function getClientBranding(): ClientBranding {
  return {
    clientName:
      process.env.NEXT_PUBLIC_CLIENT_NAME ||
      clientConfig.clientName ||
      "DWSA Business Manager",
    shortName:
      process.env.NEXT_PUBLIC_CLIENT_SHORT_NAME ||
      clientConfig.shortName ||
      "DWSA Store",
    businessType:
      process.env.NEXT_PUBLIC_CLIENT_BUSINESS_TYPE ||
      clientConfig.businessType ||
      "provision",
    address:
      process.env.NEXT_PUBLIC_CLIENT_ADDRESS ||
      clientConfig.address ||
      "Commercial Avenue, Lagos, Nigeria",
    phone:
      process.env.NEXT_PUBLIC_CLIENT_PHONE ||
      clientConfig.phone ||
      "+234 800 000 0000",
    email:
      process.env.NEXT_PUBLIC_CLIENT_EMAIL ||
      clientConfig.email ||
      "contact@store.com",
    currency:
      process.env.NEXT_PUBLIC_CLIENT_CURRENCY ||
      clientConfig.currency ||
      "NGN",
    logoPath:
      process.env.NEXT_PUBLIC_CLIENT_LOGO ||
      clientConfig.logoPath ||
      "/icon-192.png",
    description:
      process.env.NEXT_PUBLIC_CLIENT_DESCRIPTION ||
      clientConfig.description ||
      "Retail stock management and live bookkeeping suite.",
  };
}
