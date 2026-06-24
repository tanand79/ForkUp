import CampaignPageClient from "./CampaignPageClient";
import type { CampaignDetail } from "@/lib/campaign-types";

async function fetchCampaignServer(slug: string): Promise<CampaignDetail | null> {
  const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
  try {
    const res = await fetch(`${base}/api/campaigns/${encodeURIComponent(slug)}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as CampaignDetail;
  } catch {
    return null;
  }
}

export async function generateStaticParams() {
  const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

  try {
    const res = await fetch(`${base}/api/campaigns`);
    if (!res.ok) return [{ slug: "_" }];
    const campaigns = (await res.json()) as { slug?: string }[];
    const slugs = campaigns.map((c) => c.slug).filter((s): s is string => Boolean(s));
    return slugs.length > 0 ? slugs.map((slug) => ({ slug })) : [{ slug: "_" }];
  } catch {
    return [{ slug: "_" }];
  }
}

export default async function CampaignPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug: rawSlug } = await params;
  const slug = rawSlug === "_" ? "" : decodeURIComponent(rawSlug);
  const initialCampaign = slug ? await fetchCampaignServer(slug) : null;

  return <CampaignPageClient initialCampaign={initialCampaign} />;
}
