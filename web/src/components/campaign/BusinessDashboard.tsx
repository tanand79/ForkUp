"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  Loader2,
  Plus,
  Send,
  Settings2,
  Store,
} from "lucide-react";
import { useCampaign } from "@/lib/campaign-context";
import { fetchCurrentUser } from "@/lib/api";

export function BusinessDashboard() {
  const { goTo, state } = useCampaign();
  const biz = state.businessProfile;
  const [accountName, setAccountName] = useState<string | null>(null);

  useEffect(() => {
    void fetchCurrentUser()
      .then((user) => setAccountName(user.fullName?.trim() || user.email.split("@")[0]))
      .catch(() => setAccountName(null));
  }, []);

  if (!biz) {
    return (
      <main className="mx-auto max-w-lg px-5 py-12 text-center">
        <Store className="mx-auto size-10 text-primary" />
        <h1 className="mt-4 text-2xl font-bold">Set up your business</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Claim your business profile to accept campaign invitations and partner with nonprofits.
        </p>
        <button
          type="button"
          onClick={() => goTo("business-claim")}
          className="btn-primary mt-6 rounded-full px-6 py-3 text-sm font-semibold"
        >
          Claim business profile
        </button>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-10 pb-24 sm:px-6 sm:py-12">
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Business partner home
          </p>
          <h1 className="font-display mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Welcome back{accountName ? `, ${accountName}` : ""}
          </h1>
          <p className="mt-1 text-base font-medium">{biz.businessName}</p>
          <p className="mt-2 max-w-xl text-muted-foreground">
            Manage your business profile, respond to campaign invitations, and invite nonprofits to
            partner with you.
          </p>
          <button
            type="button"
            onClick={() => goTo("business-claim")}
            className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:text-primary-dark"
          >
            <Settings2 className="size-4" />
            Edit business profile
          </button>
        </div>
        <button
          type="button"
          onClick={() => goTo("business-invites-nonprofit")}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary-dark"
        >
          <Plus className="size-4" />
          Invite a nonprofit
        </button>
      </div>

      <section className="mt-10 grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => goTo("business-invites-nonprofit")}
          className="rounded-2xl border border-border bg-card p-6 text-left transition-colors hover:border-primary/40"
        >
          <Send className="size-6 text-primary" />
          <p className="mt-3 font-semibold">Start a campaign invitation</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Invite a nonprofit to run a Dine &amp; Donate, Shop &amp; Donate, or other method at your
            location.
          </p>
          <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary">
            Get started <ArrowRight className="size-4" />
          </span>
        </button>
        <div className="rounded-2xl border border-dashed border-border bg-card/50 p-6">
          <Store className="size-6 text-muted-foreground" />
          <p className="mt-3 font-semibold">Campaign invitations</p>
          <p className="mt-1 text-sm text-muted-foreground">
            When a nonprofit invites you to a campaign, open the invitation link from your email to
            review and accept.
          </p>
        </div>
      </section>
    </main>
  );
}
