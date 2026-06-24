import { useState } from "react";
import { AlertTriangle, ArrowLeft, Info, Lock, MessageSquareText, Save } from "lucide-react";
import { useCampaign } from "@/lib/campaign-context";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * Edit Business Invite — modify the details of an existing invitation rather
 * than creating a new one. Business and campaign are locked; the editable
 * fields are the ones the nonprofit can legitimately change on an outgoing
 * invite (email, method, event date, giveback %, personal note).
 *
 * Two classes of edits:
 *  - SAFE edits (email, personal message) save silently.
 *  - MATERIAL changes (event date, giveback %, fundraising method) change the
 *    terms the business agreed to, so they require re-confirmation. We surface
 *    a confirmation dialog and flag the status screen to show
 *    "Updated — Awaiting Confirmation".
 */

// Methods this business supports. Sovana Bistro is a restaurant, so it can
// support Dine & Donate and Guest Bartender. Locked when only one is available.
const SUPPORTED_METHODS = ["Dine & Donate", "Guest Bartender Night"];

// Original (already-sent) invite values — used to detect material changes.
const ORIGINAL = {
  method: "Dine & Donate",
  eventDate: "2026-06-15",
  giveback: 15,
};

export function EditBusinessInvite() {
  const { goTo } = useCampaign();

  const businessName = "Sovana Bistro";
  const campaign = "Headstrong Summer Campaign";

  // When the nonprofit chose "Edit & Resend" from a change request, the
  // business-requested terms are passed through so they're visible and editable.
  const prefill = (() => {
    try {
      const raw = window.sessionStorage.getItem("forkup-invite-prefill");
      if (!raw) return null;
      window.sessionStorage.removeItem("forkup-invite-prefill");
      return JSON.parse(raw) as {
        preferredDate?: string;
        preferredGiveback?: number;
        message?: string;
      };
    } catch {
      return null;
    }
  })();

  const prefillDate =
    prefill?.preferredDate && /^\d{4}-\d{2}-\d{2}$/.test(prefill.preferredDate)
      ? prefill.preferredDate
      : ORIGINAL.eventDate;

  const [email, setEmail] = useState("owner@sovanabistro.com");
  const [method, setMethod] = useState(ORIGINAL.method);
  const [eventDate, setEventDate] = useState(prefillDate);
  const [giveback, setGiveback] = useState(
    prefill?.preferredGiveback ?? ORIGINAL.giveback,
  );
  const [note, setNote] = useState(prefill?.message ?? "");

  const [confirmOpen, setConfirmOpen] = useState(false);

  // A change is "material" when it alters the terms the business agreed to.
  const hasMaterialChange =
    method !== ORIGINAL.method ||
    eventDate !== ORIGINAL.eventDate ||
    Number(giveback) !== ORIGINAL.giveback;

  const persistAndReturn = (material: boolean) => {
    try {
      window.sessionStorage.setItem("forkup-invite-updated", "1");
      window.sessionStorage.setItem(
        "forkup-invite-update-type",
        material ? "material" : "safe",
      );
    } catch {
      /* ignore storage errors */
    }
    goTo("business-invite-flow");
  };

  const onSave = () => {
    if (hasMaterialChange) {
      setConfirmOpen(true);
      return;
    }
    persistAndReturn(false);
  };

  const field =
    "h-12 w-full rounded-xl border border-border bg-card px-4 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring/30";
  const lockedField =
    "flex h-12 w-full items-center justify-between rounded-xl border border-border bg-secondary px-4 text-sm font-medium text-muted-foreground";

  return (
    <main className="mx-auto max-w-2xl px-5 py-10 sm:px-6 sm:py-12">
      <button
        onClick={() => goTo("business-invite-flow")}
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to invite status
      </button>

      <div className="animate-rise">
        <h1 className="font-display text-3xl font-bold tracking-tight">
          Edit Business Invite
        </h1>
        <p className="mt-3 text-pretty text-muted-foreground">
          Update the details being sent to this business.
        </p>
      </div>

      {/* Helper: explains which changes require re-confirmation */}
      <div className="animate-rise mt-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900/60 dark:bg-amber-950/40">
        <Info className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="text-sm text-amber-700 dark:text-amber-300">
          Changing the date, giveback percentage, fundraising method, or
          settlement terms will require the business to confirm again.
        </p>
      </div>

      {/* Context: the business's requested changes, pre-filled below */}
      {prefill?.message && (
        <div className="animate-rise mt-4 flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-4 dark:border-blue-900/60 dark:bg-blue-950/30">
          <MessageSquareText className="mt-0.5 size-5 shrink-0 text-blue-600 dark:text-blue-400" />
          <div>
            <p className="text-sm font-semibold text-blue-800 dark:text-blue-200">
              {businessName} requested these changes
            </p>
            <p className="mt-1 text-sm text-blue-700 dark:text-blue-300">
              “{prefill.message}”
            </p>
          </div>
        </div>
      )}

      <div className="animate-rise mt-6 space-y-5 rounded-3xl border border-border bg-card p-6 sm:p-8 [animation-delay:60ms]">
        {/* Business — locked */}
        <div className="space-y-2">
          <label className="text-sm font-semibold">Business</label>
          <div className={lockedField}>
            <span className="text-foreground">{businessName}</span>
            <Lock className="size-4" />
          </div>
        </div>

        {/* Business Email — editable (safe) */}
        <div className="space-y-2">
          <label className="text-sm font-semibold">Business Email</label>
          <input
            className={field}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        {/* Campaign — locked */}
        <div className="space-y-2">
          <label className="text-sm font-semibold">Campaign</label>
          <div className={lockedField}>
            <span className="text-foreground">{campaign}</span>
            <Lock className="size-4" />
          </div>
        </div>

        {/* Fundraising Method — material */}
        <div className="space-y-2">
          <label className="text-sm font-semibold">Fundraising Method</label>
          {SUPPORTED_METHODS.length > 1 ? (
            <select
              className={field}
              value={method}
              onChange={(e) => setMethod(e.target.value)}
            >
              {SUPPORTED_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          ) : (
            <div className={lockedField}>
              <span className="text-foreground">{method}</span>
              <Lock className="size-4" />
            </div>
          )}
        </div>

        {/* Event Date — material */}
        <div className="space-y-2">
          <label className="text-sm font-semibold">Event Date</label>
          <input
            className={field}
            type="date"
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
          />
        </div>

        {/* Giveback Percentage — material */}
        <div className="space-y-2">
          <label className="text-sm font-semibold">Giveback Percentage</label>
          <div className="relative">
            <input
              className={field + " pr-10"}
              type="number"
              min={5}
              max={50}
              value={giveback}
              onChange={(e) => setGiveback(Number(e.target.value))}
            />
            <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-muted-foreground">
              %
            </span>
          </div>
        </div>

        {/* Message to Business — safe */}
        <div className="space-y-2">
          <label className="text-sm font-semibold">Message to Business (Optional)</label>
          <textarea
            className="min-h-24 w-full rounded-xl border border-border bg-card p-4 text-sm outline-none transition-shadow focus:ring-2 focus:ring-ring/30"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a personal message explaining why you’d like this business to join your campaign."
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            onClick={onSave}
            className="inline-flex h-12 items-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:bg-primary-dark active:scale-95"
          >
            <Save className="size-4" />
            Save Changes
          </button>
          <button
            onClick={() => goTo("business-invite-flow")}
            className="inline-flex h-12 items-center gap-2 rounded-full border border-border px-5 text-sm font-medium transition-colors hover:bg-secondary"
          >
            Cancel
          </button>
        </div>
      </div>

      {/* Material change confirmation */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-amber-500" />
              Business confirmation required
            </DialogTitle>
            <DialogDescription>
              This change will be sent to {businessName} for approval. They will
              not appear as confirmed on your campaign page until they accept the
              updated invitation.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              onClick={() => setConfirmOpen(false)}
              className="inline-flex h-11 items-center justify-center rounded-full border border-border px-5 text-sm font-medium transition-colors hover:bg-secondary"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                setConfirmOpen(false);
                persistAndReturn(true);
              }}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:bg-primary-dark active:scale-95"
            >
              <Save className="size-4" />
              Send Updated Invitation
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
