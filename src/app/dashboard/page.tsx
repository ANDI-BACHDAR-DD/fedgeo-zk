import type { Metadata } from "next";
import { LabView } from "@/components/lab/lab-view";
import { loadAudit } from "@/lib/audit";
import { requireUser } from "@/lib/auth";
import { tripsOf } from "@/lib/green/trips";
import { loadLab } from "@/lib/lab";
import { REGION_NAMES, regionOf, SLUGS } from "@/lib/names";

type Props = { searchParams: Promise<{ region?: string }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return { title: REGION_NAMES[regionOf((await searchParams).region)] };
}

export default async function DashboardPage({ searchParams }: Props) {
  const code = regionOf((await searchParams).region);
  await requireUser(`/dashboard?region=${SLUGS[code]}`);
  // Invented commuters, so the server may know them. A real trip would stay on the phone.
  const [lab, entries] = await Promise.all([loadLab(code), loadAudit(code)]);
  return <LabView key={code} lab={lab} trips={tripsOf(code)} entries={entries} />;
}
