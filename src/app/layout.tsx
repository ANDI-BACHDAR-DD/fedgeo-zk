import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const metadata: Metadata = {
  metadataBase: new URL(production ? `https://${production}` : "http://localhost:3000"),
  title: { default: "FedGeo-ZK: federated mobility learning without shared records", template: "%s | FedGeo-ZK" },
  description: "Rail, bike and road operators of Zurich and Yogyakarta train one traffic forecast without handing over their records. Synthetic data, measured benchmarks, differential privacy and a defence against a poisoned operator.",
};
export const viewport: Viewport = { themeColor: "#05070c", colorScheme: "dark" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
