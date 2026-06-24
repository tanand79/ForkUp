"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus,
  ArrowRight,
  Megaphone,
  PlayCircle,
  ClipboardList,
  Store,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Settings2,
  type LucideIcon,
} from "lucide-react";
import { useCampaign } from "@/lib/campaign-context";
import { loadUserSession } from "@/lib/auth-session";
import { getAuthToken } from "@/lib/auth-storage";
import {
  fetchManageCampaigns,
  fetchNonprofitPendingInvites,
  type ManageCampaignSummary,
  type NonprofitPendingInvite,
} from "@/lib/api";

type CampaignTab = "active" | "drafts" | "completed";

type StatusTone = "live" | "draft" | "completed";

const STATUS_TONE: Record<StatusTone, string> = {
  live: "bg-primary/15 text-primary",
  draft: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  completed: "bg-secondary text-secondary-foreground",
};

const dashboardCache = new Map<
  number,
  { campaigns: ManageCampaignSummary[]; invites: NonprofitPendingInvite[]; at: number }
>();
const CACHE_MS = 60_000;

function readCache(nonprofitId: number) {
  const hit = dashboardCache.get(nonprofitId);
  if (!hit || Date.now() - hit.at > CACHE_MS) return null;
  return hit;
}

function formatDateRange(start: string | null, end: string | null): string | undefined {
  const fmt = (d: string) =>
    new Date(d.includes("T") ? d : `${d}T00:00:00`).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  if (start && end) return `${fmt(start)} – ${fmt(end)}`;
  if (start) return `From ${fmt(start)}`;
  return undefined;
}

function statusTone(status: string): StatusTone {
  if (status === "live") return "live";
  if (status === "closed" || status === "settlement") return "completed";
  if (status === "ready_to_launch" || status === "invitation_phase") return "live";
  return "draft";
}

function statusLabel(status: string): string {
  const labels: Record<string, string> = {
    live: "Live",
    draft: "Draft",
    invitation_phase: "Inviting businesses",
    ready_to_launch: "Ready to launch",
    closed: "Completed",
    settlement: "Settlement",
  };
  return labels[status] ?? status;
}

function tabForStatus(status: string): CampaignTab {
  if (status === "live" || status === "invitation_phase" || status === "ready_to_launch") {
    return "active";
  }
  if (status === "closed" || status === "settlement") return "completed";
  return "drafts";
}

function StatusPill({ label, tone }: { label: string; tone: StatusTone }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_TONE[tone]}`}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

function accountDisplayName(): string | null {
  const session = loadUserSession();
  if (!session?.email) return null;
  return session.email.split("@")[0];
}

export function NonprofitDashboard() {
  const {
    goTo,
    resumeDraft,
    nonprofitName,
    state,
    update,
    hasDraft,
    startNewCampaign,
  } = useCampaign();
  const [tab, setTab] = useState<CampaignTab>("active");
  const [campaigns, setCampaigns] = useState<ManageCampaignSummary[]>([]);
  const [pendingInvites, setPendingInvites] = useState<NonprofitPendingInvite[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nonprofitId = state.nonprofitProfile?.id;
  const isSignedIn = Boolean(getAuthToken());
  const accountName = accountDisplayName();
  const orgName = nonprofitName || state.nonprofitProfile?.organizationName || "Your organization";
  const greetingName =
    accountName ?? (state.nonprofitProfile?.contactName?.trim() || orgName);

  useEffect(() => {
    if (!nonprofitId) {
      setCampaigns([]);
      setPendingInvites([]);
      setLoading(false);
      setError(null);
      return;
    }

    const cached = readCache(nonprofitId);
    if (cached) {
      setCampaigns(cached.campaigns);
      setPendingInvites(cached.invites);
      setLoading(false);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    void fetchManageCampaigns(nonprofitId)
      .then((camps) => {
        if (cancelled) return;
        setCampaigns(camps);
        setLoading(false);
        dashboardCache.set(nonprofitId, {
          campaigns: camps,
          invites: [],
          at: Date.now(),
        });

        void fetchNonprofitPendingInvites(nonprofitId)
          .then((invites) => {
            if (cancelled) return;
            setPendingInvites(invites);
            dashboardCache.set(nonprofitId, {
              campaigns: camps,
              invites,
              at: Date.now(),
            });
          })
          .catch(() => {
            if (!cancelled) setPendingInvites([]);
          });
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Failed to load campaigns");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [nonprofitId]);

  const openCampaign = useCallback(
    (slug: string, step: "dashboard" | "reporting" = "dashboard") => {
      update({ campaignSlug: slug });
      goTo(step);
    },
    [update, goTo],
  );

  const grouped = useMemo(() => {
    const active: ManageCampaignSummary[] = [];
    const drafts: ManageCampaignSummary[] = [];
    const completed: ManageCampaignSummary[] = [];
    for (const c of campaigns) {
      tabForStatus(c.status) === "active"
        ? active.push(c)
        : tabForStatus(c.status) === "completed"
          ? completed.push(c)
          : drafts.push(c);
    }
    return { active, drafts, completed };
  }, [campaigns]);

  const summary = useMemo(
    () => [
      { label: "Active Campaigns", value: String(grouped.active.length), icon: PlayCircle },
      { label: "Draft Campaigns", value: String(grouped.drafts.length), icon: ClipboardList },
      {
        label: "Pending Invites",
        value: String(pendingInvites.length),
        icon: Store,
      },
    ],
    [grouped, pendingInvites.length],
  );

  const nextSteps = useMemo(() => {
    const items: {
      icon: LucideIcon;
      campaign: string;
      label: string;
      cta: string;
      action: () => void;
    }[] = [];

    for (const inv of pendingInvites.slice(0, 2)) {
      items.push({
        icon: Store,
        campaign: inv.campaignName,
        label: `${inv.businessName} invited you to ${inv.methodName}`,
        cta: "Review invitation",
        action: () => {
          window.location.href = inv.acceptPath;
        },
      });
    }

    if (hasDraft && items.length < 3) {
      items.push({
        icon: ClipboardList,
        campaign: "Your campaign draft",
        label: "Finish your in-progress campaign setup",
        cta: "Continue setup",
        action: () => resumeDraft(),
      });
    }

    const preLaunch = grouped.active.find(
      (c) => c.status === "invitation_phase" || c.status === "ready_to_launch",
    );
    if (preLaunch && items.length < 3) {
      items.push({
        icon: Megaphone,
        campaign: preLaunch.name,
        label:
          preLaunch.status === "invitation_phase"
            ? "Waiting on business partners to accept"
            : "Campaign is ready — it will appear publicly when live",
        cta: preLaunch.status === "invitation_phase" ? "Track partners" : "Open campaign",
        action: () => openCampaign(preLaunch.slug, "dashboard"),
      });
    }

    const draftCamp = grouped.drafts[0];
    if (draftCamp && items.length < 3) {
      items.push({
        icon: Megaphone,
        campaign: draftCamp.name,
        label: "Complete campaign details and launch",
        cta: "Open draft",
        action: () => openCampaign(draftCamp.slug, "dashboard"),
      });
    }

    return items.slice(0, 3);
  }, [pendingInvites, hasDraft, grouped.drafts, grouped.active, resumeDraft, goTo, openCampaign]);

  const cards = grouped[tab];

  if (!nonprofitId) {
    return (
      <main className="mx-auto max-w-lg px-5 py-12 text-center">
        <p className="text-muted-foreground">
          {isSignedIn
            ? accountName
              ? `Hi ${accountName} — set up your nonprofit organization to see your dashboard.`
              : "Set up your nonprofit organization to see your dashboard."
            : "Sign in and set up your nonprofit profile to see your dashboard."}
        </p>
        <button
          type="button"
          onClick={() => goTo(isSignedIn ? "nonprofit-claim" : "auth-login")}
          className="mt-4 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground"
        >
          {isSignedIn ? "Set up organization" : "Sign in"}
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-10 pb-24 sm:px-6 sm:py-12">
      <div className="animate-rise flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Your fundraising home base
          </p>
          <h1 className="font-display mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Welcome back, {greetingName}
          </h1>
          {accountName && orgName && orgName !== greetingName && (
            <p className="mt-1 text-base font-medium text-foreground/80">{orgName}</p>
          )}
          <p className="mt-2 max-w-xl text-muted-foreground">
            {accountName && orgName !== greetingName
              ? `Track campaigns for ${orgName}, respond to business invitations, and keep momentum moving.`
              : "Track your campaigns, respond to business invitations, and keep momentum moving."}
          </p>
          <div className="mt-4 flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-2">
            <button
              type="button"
              onClick={() => goTo("nonprofit-claim")}
              className="inline-flex items-center gap-2 text-sm font-semibold text-primary transition-colors hover:text-primary-dark"
            >
              <Settings2 className="size-4 shrink-0" />
              Edit organization profile
            </button>
            <span className="hidden h-4 w-px bg-border sm:block" aria-hidden />
            <button
              type="button"
              onClick={() => goTo("account-hub")}
              className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-primary"
            >
              Switch role — add business or supporter
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            startNewCampaign();
          }}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary-dark active:scale-95"
        >
          <Plus className="size-4" />
          Create New Campaign
        </button>
      </div>

      {loading && (
        <div className="mt-12 flex justify-center py-8">
          <Loader2 className="size-8 animate-spin text-primary" />
        </div>
      )}

      {error && <p className="mt-6 text-sm text-destructive">{error}</p>}

      {!loading && (
        <>
          {pendingInvites.length > 0 && (
            <section className="animate-rise mt-8 rounded-3xl border border-primary/30 bg-primary/5 p-6">
              <h2 className="font-display text-lg font-bold tracking-tight">Business invitations</h2>
              <ul className="mt-4 space-y-3">
                {pendingInvites.map((inv) => (
                  <li
                    key={inv.token}
                    className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="font-semibold">{inv.campaignName}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {inv.businessName} · {inv.methodName} · {inv.givebackPercentage}% giveback
                      </p>
                    </div>
                    <a
                      href={inv.acceptPath}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
                    >
                      Review <ArrowRight className="size-3.5" />
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="animate-rise mt-8 rounded-3xl border border-border bg-card p-6">
            <h2 className="font-display text-lg font-bold tracking-tight">Next Steps</h2>
            {nextSteps.length > 0 ? (
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                {nextSteps.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.campaign + item.label}
                      className="flex flex-col rounded-2xl border border-border bg-background p-4"
                    >
                      <span className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                        <Icon className="size-4" />
                      </span>
                      <p className="mt-3 text-sm font-semibold leading-snug">{item.label}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{item.campaign}</p>
                      <button
                        type="button"
                        onClick={item.action}
                        className="mt-3 inline-flex items-center gap-1.5 self-start text-sm font-semibold text-primary transition-colors hover:text-primary-dark"
                      >
                        {item.cta} <ArrowRight className="size-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary">
                <CheckCircle2 className="size-4" />
                You&apos;re all caught up.
              </p>
            )}
          </section>

          <section className="animate-rise mt-10">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-2xl font-extrabold tracking-tight">My Campaigns</h2>
              <div className="inline-flex rounded-full border border-border bg-card p-1">
                {(
                  [
                    { id: "active" as const, label: "Active" },
                    { id: "drafts" as const, label: "Drafts" },
                    { id: "completed" as const, label: "Completed" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                      tab === t.id
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {cards.map((c) => {
                const tone = statusTone(c.status);
                const dates = formatDateRange(c.startDate, c.endDate);
                const isCompleted = tone === "completed";
                return (
                  <div key={c.slug} className="flex flex-col rounded-2xl border border-border bg-card p-5">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display text-base font-bold leading-snug">{c.name}</h3>
                      <StatusPill label={statusLabel(c.status)} tone={tone} />
                    </div>
                    {dates && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <CalendarClock className="size-3.5" />
                        {dates}
                      </p>
                    )}
                    <p className="mt-3 text-sm">
                      <span className="text-muted-foreground">Raised: </span>
                      <span className="font-extrabold text-primary">
                        ${Number(c.raised).toLocaleString()}
                      </span>
                      {c.goal > 0 && (
                        <span className="text-muted-foreground">
                          {" "}
                          / ${Number(c.goal).toLocaleString()} goal
                        </span>
                      )}
                    </p>
                    <button
                      type="button"
                      onClick={() => openCampaign(c.slug, isCompleted ? "reporting" : "dashboard")}
                      className="mt-4 inline-flex h-10 items-center justify-center gap-1.5 self-start rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary-dark active:scale-95"
                    >
                      {isCompleted ? "View results" : "View dashboard"}{" "}
                      <ArrowRight className="size-4" />
                    </button>
                  </div>
                );
              })}
              {cards.length === 0 && (
                <div className="rounded-2xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground sm:col-span-2">
                  No campaigns in this tab yet.{" "}
                  <button
                    type="button"
                    onClick={() => startNewCampaign()}
                    className="font-semibold text-primary"
                  >
                    Create one
                  </button>
                </div>
              )}
            </div>
          </section>

          <section className="animate-rise mt-10">
            <h2 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
              At a Glance
            </h2>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {summary.map(({ label, value, icon: Icon }) => (
                <div
                  key={label}
                  className="flex items-center gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5"
                >
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="text-base font-bold leading-tight">{value}</p>
                    <p className="truncate text-[11px] font-medium text-muted-foreground">{label}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </main>
  );
}
