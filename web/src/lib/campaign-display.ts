import type { CampaignState } from "@/lib/campaign-context";
import { assetSrc } from "@/lib/utils";
import {
  suggestedBusinesses,
  type Business,
  type BusinessCapabilities,
} from "@/data/businesses";
import bizFallback from "@/assets/biz-restaurant.jpg";

/**
 * Public Campaign Page display helpers.
 *
 * These translate the builder's `CampaignState` into the values the public
 * page renders. Every helper falls back to the original demo content when the
 * corresponding builder field is empty, so an un-built/empty campaign renders
 * exactly like the original static design.
 *
 * NOTE: This is presentation-only. It does not add or change any builder
 * business logic.
 */

// Original demo fallbacks (match the previously hardcoded design 1:1).
export const DEMO_NONPROFIT_NAME = "West Chester Youth Lacrosse";
export const DEMO_CAMPAIGN_TITLE = "Support West Chester Youth Lacrosse";
export const DEMO_STORY =
  "West Chester Youth Lacrosse is raising funds to help local young athletes with " +
  "equipment, travel, and scholarships. Your visit to a participating business supports " +
  "kids who might otherwise miss the chance to play, grow, and build lasting " +
  "friendships through the game.";
export const DEMO_DATE_LABEL = "Tuesday, April 12";

/** Campaign headline title (e.g. "Support West Chester Youth Lacrosse"). */
export function getCampaignTitle(state: CampaignState): string {
  return state.title?.trim() || DEMO_CAMPAIGN_TITLE;
}

/**
 * The nonprofit's display name. The builder collects a campaign `title`
 * (typically "Support <Nonprofit>") but not a dedicated nonprofit-name field,
 * so we derive it from the title until that field exists in the model.
 */
export function getNonprofitName(state: CampaignState): string {
  const title = state.title?.trim();
  if (title) {
    const match = title.match(/^support\s+(.+)$/i);
    return (match ? match[1] : title).trim();
  }
  return DEMO_NONPROFIT_NAME;
}

/** Two-letter initials for the nonprofit avatar (e.g. "WC"). */
export function getNonprofitInitials(state: CampaignState): string {
  const name = getNonprofitName(state);
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "WC"
  );
}

/** The campaign story / description shown in the "About the Cause" section. */
export function getCampaignStory(state: CampaignState): string {
  return state.description?.trim() || DEMO_STORY;
}

/** Cover image URL, or null to use the section's built-in fallback image. */
export function getCoverImage(state: CampaignState): string | null {
  return state.cover?.url ?? null;
}

function formatDate(iso: string): string | null {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

/**
 * Human-readable campaign date label. Returns a single formatted date, a range
 * ("April 12 – April 19"), or the demo fallback when no dates are set.
 */
export function getCampaignDateLabel(state: CampaignState): string {
  const start = formatDate(state.startDate);
  const end = formatDate(state.endDate);
  if (start && end) return start === end ? start : `${start} – ${end}`;
  if (start) return start;
  if (end) return end;
  return DEMO_DATE_LABEL;
}

// ─────────────────────────────────────────────────────────────────────────
// Participating businesses → public "Choose where to participate" cards.
//
// Only ACCEPTED businesses are surfaced publicly. Pending/declined businesses
// stay private (tracked in the nonprofit dashboard) and never appear here.
// Each accepted business is normalized into the card shape the section renders.
// ─────────────────────────────────────────────────────────────────────────
export type PublicBusinessType = "dine" | "shop" | "service" | "event" | "other";

export interface PublicLocation {
  id: number;
  sourceId: string;
  name: string;
  image: string;
  city: string;
  address: string;
  type: PublicBusinessType;
  description: string;
  actionLine: string;
  donationPercent: number;
  supporterCount: number;
  booking: {
    platform: "resy" | "opentable" | "walkin" | "store" | "appointment";
    label: string;
    url: string | null;
  };
}

function typeFromCapabilities(c?: BusinessCapabilities): PublicBusinessType {
  if (!c) return "other";
  if (c.supportsDineDonate) return "dine";
  if (c.supportsShopDonate) return "shop";
  if (c.supportsServiceGiveback) return "service";
  if (c.supportsGuestBartending) return "event";
  return "other";
}

const ACTION_LINE: Record<PublicBusinessType, string> = {
  dine: "Dine In or Takeout",
  shop: "Shop In Store",
  service: "Book an Appointment",
  event: "Attend Event",
  other: "Participate",
};

const DEFAULT_BOOKING: Record<PublicBusinessType, PublicLocation["booking"]> = {
  dine: { platform: "walkin", label: "Walk-ins Welcome", url: null },
  shop: { platform: "store", label: "Visit Store", url: null },
  service: { platform: "appointment", label: "Book Appointment", url: null },
  event: { platform: "walkin", label: "Attend Event", url: null },
  other: { platform: "walkin", label: "Participate", url: null },
};

/** True when the campaign has any business in its model (selected or invited). */
export function hasCampaignBusinesses(state: CampaignState): boolean {
  return state.selectedBusinessIds.length > 0 || state.invited.length > 0;
}

function fromSuggested(b: Business, index: number, fallbackPercent: number): PublicLocation {
  const type = typeFromCapabilities(b);
  return {
    id: index,
    sourceId: b.id,
    name: b.name,
    image: b.image,
    city: b.location,
    address: b.location,
    type,
    description: b.description,
    actionLine: ACTION_LINE[type],
    donationPercent: fallbackPercent,
    supporterCount: 0,
    booking: DEFAULT_BOOKING[type],
  };
}

function fromInvited(
  b: CampaignState["invited"][number],
  index: number,
  fallbackPercent: number,
): PublicLocation {
  const type = typeFromCapabilities(b.capabilities);
  const base = DEFAULT_BOOKING[type];
  return {
    id: index,
    sourceId: `invited-${index}`,
    name: b.name,
    image: assetSrc(bizFallback),
    city: b.location || "",
    address: b.location || "",
    type,
    description: b.note || `${b.name} is participating in this campaign.`,
    actionLine: b.participationMethod || ACTION_LINE[type],
    donationPercent: b.givebackPercent ?? fallbackPercent,
    supporterCount: b.supporterCount ?? 0,
    booking: b.bookingUrl
      ? { platform: base.platform, label: b.ctaLabel || base.label, url: b.bookingUrl }
      : b.ctaLabel
        ? { ...base, label: b.ctaLabel }
        : base,
  };
}

/**
 * The public list of participating businesses — ACCEPTED only. Returns an
 * empty array when the campaign has businesses but none are accepted yet
 * (callers render the warm empty state in that case).
 */
export function getPublicLocations(state: CampaignState): PublicLocation[] {
  const percent = state.giveback || 15;
  const acceptedSuggested = suggestedBusinesses.filter(
    (b) =>
      state.selectedBusinessIds.includes(b.id) &&
      state.businessStatuses[b.id] === "accepted",
  );
  const acceptedInvited = state.invited.filter((b) => b.status === "accepted");

  const result: PublicLocation[] = [];
  let i = 0;
  for (const b of acceptedSuggested) result.push(fromSuggested(b, i++, percent));
  for (const b of acceptedInvited) result.push(fromInvited(b, i++, percent));
  return result;
}

