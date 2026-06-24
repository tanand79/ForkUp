import { Router } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { ensureInvitationToken, maybePromoteCampaignToLive } from "../lib/invitations";
import { uniqueCampaignSlug } from "../lib/slug";
import {
  METHOD_CAPABILITY,
  METHOD_LABELS,
  METHOD_REQUIRES_BUSINESS,
  requiresAnyBusiness,
} from "../lib/methods";
import { subtractCalendarDays, toDateOnlyString } from "../lib/date-only";
import { bearerToken, resolveAuthUser } from "../lib/auth";
import { pool } from "../db/pool";
import type { MethodType } from "../types/campaign";

export const builderRouter = Router();

type BusinessRow = RowDataPacket & {
  id: number;
  business_name: string;
  business_type: string;
  default_giveback_percentage: number;
  supports_dine_and_donate: number;
  supports_shop_and_donate: number;
  supports_service_giveback: number;
  supports_guest_bartending: number;
  location_id: number;
  location_name: string;
  city: string;
  state: string;
};

type CreateCampaignBody = {
  nonprofit: {
    organizationName: string;
    contactName: string;
    contactEmail: string;
    mission?: string;
    causeCategory?: string;
  };
  campaignName: string;
  campaignStory: string;
  campaignGoal: number;
  startDate: string;
  endDate: string;
  coverImage: string;
  methods: MethodType[];
  invitations?: {
    businessId: number;
    locationId: number;
    methodType: MethodType;
    givebackPercentage?: number;
    businessEmail?: string;
  }[];
  newBusinessInvites?: {
    businessName: string;
    businessEmail: string;
    methodType: MethodType;
  }[];
  termsAccepted: boolean;
  launch?: boolean;
  existingSlug?: string;
};

function formatDate(value: string | Date | null | undefined): string | null {
  return toDateOnlyString(value);
}

async function insertSuccessEngineDraft(
  connection: Awaited<ReturnType<typeof pool.getConnection>>,
  campaignId: number,
  campaignName: string,
  startDate: string,
  endDate: string,
) {
  const [existing] = await connection.query<RowDataPacket[]>(
    "SELECT id FROM success_engine_actions WHERE campaign_id = ? LIMIT 1",
    [campaignId],
  );
  if (existing.length > 0) return;

  const launchContent = `Your campaign "${campaignName}" is live. Share it with supporters and encourage them to participate at your confirmed businesses.`;
  const actions = [
    {
      action_type: "launch_email",
      title: "Campaign Launch Email",
      content: launchContent,
      scheduled_date: startDate,
    },
    {
      action_type: "one_week_reminder",
      title: "One Week Reminder",
      content:
        "One week left — remind supporters to visit participating businesses and upload receipts.",
      scheduled_date: endDate,
    },
    {
      action_type: "final_push_reminder",
      title: "Final Push Reminder",
      content: "Final days of the campaign — share progress and encourage last-minute participation.",
      scheduled_date: endDate,
    },
  ];
  for (const action of actions) {
    await connection.query(
      `INSERT INTO success_engine_actions (campaign_id, action_type, channel, scheduled_date, title, content, status)
       VALUES (?, ?, 'email', ?, ?, ?, 'ready')`,
      [campaignId, action.action_type, action.scheduled_date, action.title, action.content],
    );
  }
}

type LaunchStatus = "invitation_phase" | "ready_to_launch" | "live";

function isStartDateReached(startDate: string): boolean {
  const start = new Date(`${startDate}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return start.getTime() <= today.getTime();
}

async function resolveLaunchStatus(
  connection: Awaited<ReturnType<typeof pool.getConnection>>,
  campaignId: number,
  startDate?: string,
): Promise<LaunchStatus> {
  const [pending] = await connection.query<RowDataPacket[]>(
    `SELECT id FROM campaign_business_locations
     WHERE campaign_id = ? AND acceptance_status NOT IN ('accepted') LIMIT 1`,
    [campaignId],
  );
  if (pending.length > 0) return "invitation_phase";
  if (startDate && isStartDateReached(startDate)) return "live";
  return "ready_to_launch";
}

function businessSupportsMethod(row: BusinessRow, methodType: MethodType): boolean {
  const cap = METHOD_CAPABILITY[methodType];
  return Boolean(row[cap as keyof BusinessRow]);
}

type NewBusinessInviteInput = {
  businessName: string;
  businessEmail: string;
  methodType: MethodType;
};

/** Reuse an existing business by email; skip duplicates already on the campaign. */
async function upsertNewBusinessInvite(
  connection: Awaited<ReturnType<typeof pool.getConnection>>,
  params: {
    campaignId: number;
    nonprofitId: number;
    methodId: number;
    invite: NewBusinessInviteInput;
    existingPartnerKeys: Set<string>;
    existingPartnerEmails: Set<string>;
  },
): Promise<boolean> {
  const { campaignId, nonprofitId, methodId, invite, existingPartnerKeys, existingPartnerEmails } =
    params;
  const email = invite.businessEmail.trim().toLowerCase();
  const name = invite.businessName.trim();
  if (!email.includes("@") || !name) return false;

  if (existingPartnerEmails.has(email)) return false;

  const [existingCbl] = await connection.query<RowDataPacket[]>(
    `SELECT cbl.id
     FROM campaign_business_locations cbl
     JOIN businesses b ON b.id = cbl.business_id
     WHERE cbl.campaign_id = ? AND LOWER(b.contact_email) = ?
     LIMIT 1`,
    [campaignId, email],
  );
  if (existingCbl.length > 0) {
    existingPartnerEmails.add(email);
    return false;
  }

  let businessId: number;
  let locationId: number;

  const [existingBiz] = await connection.query<RowDataPacket[]>(
    `SELECT b.id AS business_id, bl.id AS location_id
     FROM businesses b
     LEFT JOIN business_locations bl ON bl.business_id = b.id AND bl.active_status = 1
     WHERE LOWER(b.contact_email) = ?
     ORDER BY bl.id ASC
     LIMIT 1`,
    [email],
  );

  if (existingBiz.length > 0) {
    businessId = Number(existingBiz[0].business_id);
    locationId = Number(existingBiz[0].location_id);
    if (!locationId) {
      const [locResult] = await connection.query<ResultSetHeader>(
        `INSERT INTO business_locations (business_id, location_name, city, state)
         VALUES (?, 'Main Location', 'TBD', 'TBD')`,
        [businessId],
      );
      locationId = locResult.insertId;
    }
  } else {
    const newBizSlug = name
      .toLowerCase()
      .replace(/[^\w]+/g, "-")
      .slice(0, 200);

    const [bizResult] = await connection.query<ResultSetHeader>(
      `INSERT INTO businesses (
          business_name, slug, contact_email, business_status, claim_status,
          supports_dine_and_donate, supports_shop_and_donate,
          supports_service_giveback, supports_guest_bartending
        ) VALUES (?, ?, ?, 'invited', 'unclaimed', ?, ?, ?, ?)`,
      [
        name,
        `${newBizSlug}-${Date.now()}`,
        email,
        invite.methodType === "dine_and_donate" ? 1 : 0,
        invite.methodType === "shop_and_donate" ? 1 : 0,
        invite.methodType === "service_giveback" ? 1 : 0,
        invite.methodType === "guest_bartending_event" ? 1 : 0,
      ],
    );
    businessId = bizResult.insertId;

    const [locResult] = await connection.query<ResultSetHeader>(
      `INSERT INTO business_locations (business_id, location_name, city, state)
       VALUES (?, 'Main Location', 'TBD', 'TBD')`,
      [businessId],
    );
    locationId = locResult.insertId;
  }

  const partnerKey = `${businessId}:${locationId}`;
  if (existingPartnerKeys.has(partnerKey)) {
    existingPartnerEmails.add(email);
    return false;
  }

  const [cblResult] = await connection.query<ResultSetHeader>(
    `INSERT INTO campaign_business_locations (
      campaign_id, method_id, business_id, location_id,
      invite_status, acceptance_status, giveback_percentage
    ) VALUES (?, ?, ?, ?, 'invited', 'invited', 10)`,
    [campaignId, methodId, businessId, locationId],
  );
  await ensureInvitationToken(connection, cblResult.insertId);

  await connection.query(
    `INSERT INTO business_invitations (
      campaign_id, nonprofit_id, method_id, business_name, business_email,
      invitation_status, campaign_business_location_id
    ) VALUES (?, ?, ?, ?, ?, 'sent', ?)`,
    [campaignId, nonprofitId, methodId, name, email, cblResult.insertId],
  );

  existingPartnerKeys.add(partnerKey);
  existingPartnerEmails.add(email);
  return true;
}

async function linkUserToNonprofit(
  connection: Awaited<ReturnType<typeof pool.getConnection>>,
  userId: number,
  nonprofitId: number,
) {
  await connection.query(
    `INSERT IGNORE INTO organization_users (organization_type, organization_id, user_id, role)
     VALUES ('nonprofit', ?, ?, 'admin')`,
    [nonprofitId, userId],
  );
}

builderRouter.get("/businesses", async (req, res) => {
  try {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const params: string[] = [];
    let where = "WHERE bl.active_status = 1";
    if (q) {
      where += " AND (b.business_name LIKE ? OR bl.city LIKE ? OR bl.location_name LIKE ?)";
      const like = `%${q}%`;
      params.push(like, like, like);
    }

    const [rows] = await pool.query<BusinessRow[]>(
      `SELECT
         b.id,
         b.business_name,
         b.business_type,
         b.default_giveback_percentage,
         b.supports_dine_and_donate,
         b.supports_shop_and_donate,
         b.supports_service_giveback,
         b.supports_guest_bartending,
         bl.id AS location_id,
         bl.location_name,
         bl.city,
         bl.state
       FROM businesses b
       JOIN business_locations bl ON bl.business_id = b.id
       ${where}
       ORDER BY b.business_name, bl.location_name`,
      params,
    );

    const grouped = new Map<
      number,
      {
        id: number;
        businessName: string;
        businessType: string;
        defaultGivebackPercentage: number;
        capabilities: MethodType[];
        locations: { id: number; locationName: string; city: string; state: string }[];
      }
    >();

    for (const row of rows) {
      const capabilities = (Object.keys(METHOD_CAPABILITY) as MethodType[]).filter((m) =>
        businessSupportsMethod(row, m),
      );

      if (!grouped.has(row.id)) {
        grouped.set(row.id, {
          id: row.id,
          businessName: row.business_name,
          businessType: row.business_type ?? "Business",
          defaultGivebackPercentage: Number(row.default_giveback_percentage ?? 10),
          capabilities,
          locations: [],
        });
      }

      grouped.get(row.id)!.locations.push({
        id: row.location_id,
        locationName: row.location_name,
        city: row.city ?? "",
        state: row.state ?? "",
      });
    }

    res.json([...grouped.values()]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch businesses" });
  }
});

builderRouter.get("/campaigns/:slug", async (req, res) => {
  try {
    const slug = req.params.slug.replace(/\/+$/, "");
    const [campaigns] = await pool.query<RowDataPacket[]>(
      `SELECT c.id, c.slug, c.campaign_name, c.campaign_story, c.campaign_goal,
              c.campaign_start_date, c.campaign_end_date, c.cover_image_url, c.campaign_status
       FROM campaigns c WHERE c.slug = ?`,
      [slug],
    );
    if (campaigns.length === 0) {
      res.status(404).json({ error: "Campaign not found" });
      return;
    }
    const campaign = campaigns[0];

    const [methods] = await pool.query<RowDataPacket[]>(
      `SELECT method_type FROM campaign_methods WHERE campaign_id = ? ORDER BY id`,
      [campaign.id],
    );

    const [partners] = await pool.query<RowDataPacket[]>(
      `SELECT
         cbl.business_id, cbl.location_id, cbl.giveback_percentage, cbl.acceptance_status,
         b.business_name, b.contact_email AS business_email,
         bl.location_name, bl.city, bl.state,
         cm.method_type
       FROM campaign_business_locations cbl
       JOIN businesses b ON b.id = cbl.business_id
       JOIN business_locations bl ON bl.id = cbl.location_id
       JOIN campaign_methods cm ON cm.id = cbl.method_id
       WHERE cbl.campaign_id = ?
       ORDER BY b.business_name, bl.location_name`,
      [campaign.id],
    );

    const [originRows] = await pool.query<RowDataPacket[]>(
      `SELECT id FROM nonprofit_campaign_invitations
       WHERE campaign_id = ? AND invitation_status = 'accepted' LIMIT 1`,
      [campaign.id],
    );

    res.json({
      slug: campaign.slug,
      campaignName: campaign.campaign_name,
      campaignStory: campaign.campaign_story,
      campaignGoal: Number(campaign.campaign_goal ?? 0),
      startDate: formatDate(campaign.campaign_start_date),
      endDate: formatDate(campaign.campaign_end_date),
      coverImageUrl: campaign.cover_image_url,
      status: campaign.campaign_status,
      origin: originRows.length > 0 ? "business_invite" : "nonprofit",
      methods: methods.map((m) => m.method_type),
      partners: partners.map((p) => ({
        businessId: p.business_id,
        locationId: p.location_id,
        businessName: p.business_name,
        businessEmail: p.business_email,
        locationName: p.location_name,
        city: p.city,
        state: p.state,
        methodType: p.method_type,
        givebackPercentage: Number(p.giveback_percentage),
        acceptanceStatus: p.acceptance_status,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch campaign" });
  }
});

builderRouter.patch("/campaigns/:slug", async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const body = req.body as CreateCampaignBody;
    const slug = req.params.slug.replace(/\/+$/, "");

    if (!body.campaignName?.trim()) {
      res.status(400).json({ error: "Campaign name is required" });
      return;
    }
    if (!body.campaignStory?.trim()) {
      res.status(400).json({ error: "Campaign story is required" });
      return;
    }
    if (!body.startDate || !body.endDate) {
      res.status(400).json({ error: "Campaign dates are required" });
      return;
    }
    if (!Array.isArray(body.methods) || body.methods.length === 0) {
      res.status(400).json({ error: "Select at least one fundraising method" });
      return;
    }
    if (!body.coverImage?.trim()) {
      res.status(400).json({ error: "Campaign cover image is required" });
      return;
    }
    if (body.launch && !body.termsAccepted) {
      res.status(400).json({ error: "Terms must be accepted before launch" });
      return;
    }

    await connection.beginTransaction();

    const [campaigns] = await connection.query<RowDataPacket[]>(
      "SELECT id, campaign_status, nonprofit_id FROM campaigns WHERE slug = ?",
      [slug],
    );
    if (campaigns.length === 0) {
      await connection.rollback();
      res.status(404).json({ error: "Campaign not found" });
      return;
    }
    const campaignId = Number(campaigns[0].id);
    const nonprofitId = Number(campaigns[0].nonprofit_id);
    const currentStatus = campaigns[0].campaign_status;

    const authUser = await resolveAuthUser(bearerToken(req));
    if (authUser) await linkUserToNonprofit(connection, authUser.id, nonprofitId);

    if (!["draft", "ready_to_launch"].includes(currentStatus) && !body.launch) {
      res.status(400).json({ error: "This campaign can no longer be edited" });
      return;
    }

    const needsBusiness = requiresAnyBusiness(body.methods);
    const [existingPartners] = await connection.query<RowDataPacket[]>(
      `SELECT cbl.business_id, cbl.location_id, LOWER(b.contact_email) AS contact_email
       FROM campaign_business_locations cbl
       JOIN businesses b ON b.id = cbl.business_id
       WHERE cbl.campaign_id = ?`,
      [campaignId],
    );
    const existingPartnerKeys = new Set(
      existingPartners.map((p) => `${p.business_id}:${p.location_id}`),
    );
    const existingPartnerEmails = new Set(
      existingPartners
        .map((p) => (p.contact_email ? String(p.contact_email) : ""))
        .filter(Boolean),
    );
    const newInvitationCount =
      (body.invitations?.filter(
        (inv) => !existingPartnerKeys.has(`${inv.businessId}:${inv.locationId}`),
      ).length ?? 0) + (body.newBusinessInvites?.length ?? 0);

    if (needsBusiness && body.launch && existingPartners.length === 0 && newInvitationCount === 0) {
      res.status(400).json({
        error: "At least one business location must be invited for the selected methods",
      });
      return;
    }

    const invitationDeadline = subtractCalendarDays(body.startDate, 7);
    let nextStatus = body.launch
      ? await resolveLaunchStatus(connection, campaignId, body.startDate)
      : currentStatus === "ready_to_launch"
        ? "ready_to_launch"
        : "draft";

    await connection.query(
      `UPDATE campaigns SET
        campaign_name = ?,
        campaign_story = ?,
        campaign_goal = ?,
        campaign_start_date = ?,
        campaign_end_date = ?,
        cover_image_url = ?,
        invitation_deadline = ?,
        campaign_status = ?,
        terms_accepted = ?,
        terms_accepted_at = CASE WHEN ? THEN NOW() ELSE terms_accepted_at END,
        updated_at = NOW()
       WHERE id = ?`,
      [
        body.campaignName.trim(),
        body.campaignStory.trim(),
        body.campaignGoal ?? 0,
        body.startDate,
        body.endDate,
        body.coverImage,
        invitationDeadline,
        nextStatus,
        body.termsAccepted ? 1 : 0,
        body.termsAccepted ? 1 : 0,
        campaignId,
      ],
    );

    const [existingMethods] = await connection.query<RowDataPacket[]>(
      "SELECT id, method_type FROM campaign_methods WHERE campaign_id = ?",
      [campaignId],
    );
    const methodIdByType = new Map<MethodType, number>(
      existingMethods.map((m) => [m.method_type as MethodType, Number(m.id)]),
    );

    for (const methodType of body.methods) {
      if (methodIdByType.has(methodType)) continue;
      const [methodResult] = await connection.query<ResultSetHeader>(
        `INSERT INTO campaign_methods (
          campaign_id, method_type, method_name, method_status, requires_business_acceptance
        ) VALUES (?, ?, ?, ?, ?)`,
        [
          campaignId,
          methodType,
          METHOD_LABELS[methodType],
          body.launch ? "invited" : "draft",
          METHOD_REQUIRES_BUSINESS[methodType] ? 1 : 0,
        ],
      );
      methodIdByType.set(methodType, methodResult.insertId);
    }

    for (const invite of body.invitations ?? []) {
      const key = `${invite.businessId}:${invite.locationId}`;
      if (existingPartnerKeys.has(key)) continue;

      const methodId = methodIdByType.get(invite.methodType);
      if (!methodId) continue;

      const [bizRows] = await connection.query<BusinessRow[]>(
        `SELECT b.*, bl.id AS location_id
         FROM businesses b
         JOIN business_locations bl ON bl.business_id = b.id
         WHERE b.id = ? AND bl.id = ?`,
        [invite.businessId, invite.locationId],
      );
      if (bizRows.length === 0) continue;

      const biz = bizRows[0];
      if (!businessSupportsMethod(biz, invite.methodType)) continue;

      const [cblResult] = await connection.query<ResultSetHeader>(
        `INSERT INTO campaign_business_locations (
          campaign_id, method_id, business_id, location_id,
          invite_status, acceptance_status, giveback_percentage
        ) VALUES (?, ?, ?, ?, 'invited', 'invited', ?)`,
        [
          campaignId,
          methodId,
          invite.businessId,
          invite.locationId,
          invite.givebackPercentage ?? biz.default_giveback_percentage ?? 10,
        ],
      );
      await ensureInvitationToken(connection, cblResult.insertId);
      existingPartnerKeys.add(key);
    }

    for (const invite of body.newBusinessInvites ?? []) {
      const methodId = methodIdByType.get(invite.methodType);
      if (!methodId) continue;
      await upsertNewBusinessInvite(connection, {
        campaignId,
        nonprofitId,
        methodId,
        invite,
        existingPartnerKeys,
        existingPartnerEmails,
      });
    }

    if (body.launch) {
      await insertSuccessEngineDraft(
        connection,
        campaignId,
        body.campaignName.trim(),
        body.startDate,
        body.endDate,
      );
      await maybePromoteCampaignToLive(connection, campaignId);
      const [statusRows] = await connection.query<RowDataPacket[]>(
        "SELECT campaign_status FROM campaigns WHERE id = ?",
        [campaignId],
      );
      nextStatus = String(statusRows[0]?.campaign_status ?? nextStatus) as LaunchStatus;
    }

    await connection.commit();

    const [inviteRows] = await connection.query<RowDataPacket[]>(
      `SELECT it.token, b.business_name, bl.location_name, cbl.acceptance_status
       FROM campaign_business_locations cbl
       JOIN invitation_tokens it ON it.campaign_business_location_id = cbl.id
       JOIN businesses b ON b.id = cbl.business_id
       JOIN business_locations bl ON bl.id = cbl.location_id
       WHERE cbl.campaign_id = ?`,
      [campaignId],
    );

    res.json({
      slug,
      campaignStatus: nextStatus,
      campaignName: body.campaignName,
      message: body.launch
        ? nextStatus === "invitation_phase"
          ? "Campaign updated and moved to invitation phase"
          : nextStatus === "live"
            ? "Campaign is now live"
            : "Campaign is scheduled and will appear publicly on the start date"
        : "Campaign saved",
      invitationLinks: inviteRows.map((row) => ({
        businessName: row.business_name,
        locationName: row.location_name,
        token: row.token,
        acceptanceStatus: row.acceptance_status,
        acceptPath: `/?step=business-acceptance&token=${row.token}`,
      })),
    });
  } catch (err) {
    await connection.rollback();
    console.error(err);
    res.status(500).json({ error: "Failed to update campaign" });
  } finally {
    connection.release();
  }
});

builderRouter.post("/campaigns", async (req, res) => {
  const connection = await pool.getConnection();
  try {
    const body = req.body as CreateCampaignBody;

    if (!body.nonprofit?.organizationName?.trim()) {
      res.status(400).json({ error: "Organization name is required" });
      return;
    }
    if (!body.nonprofit.contactEmail?.includes("@")) {
      res.status(400).json({ error: "Valid contact email is required" });
      return;
    }
    if (!body.campaignName?.trim()) {
      res.status(400).json({ error: "Campaign name is required" });
      return;
    }
    if (!body.campaignStory?.trim()) {
      res.status(400).json({ error: "Campaign story is required" });
      return;
    }
    if (!body.startDate || !body.endDate) {
      res.status(400).json({ error: "Campaign dates are required" });
      return;
    }
    if (!Array.isArray(body.methods) || body.methods.length === 0) {
      res.status(400).json({ error: "Select at least one fundraising method" });
      return;
    }
    if (!body.coverImage?.trim()) {
      res.status(400).json({ error: "Campaign cover image is required" });
      return;
    }
    if (body.launch && !body.termsAccepted) {
      res.status(400).json({ error: "Terms must be accepted before launch" });
      return;
    }

    const needsBusiness = requiresAnyBusiness(body.methods);
    const hasInvitations =
      (body.invitations?.length ?? 0) + (body.newBusinessInvites?.length ?? 0) > 0;

    if (needsBusiness && body.launch && !hasInvitations) {
      res.status(400).json({
        error: "At least one business location must be invited for the selected methods",
      });
      return;
    }

    await connection.beginTransaction();

    const email = body.nonprofit.contactEmail.trim().toLowerCase();
    const orgSlug = body.nonprofit.organizationName
      .toLowerCase()
      .replace(/[^\w]+/g, "-")
      .replace(/^-|-$/g, "");

    const [existingNp] = await connection.query<RowDataPacket[]>(
      "SELECT id FROM nonprofits WHERE contact_email = ? OR slug = ?",
      [email, orgSlug],
    );

    let nonprofitId: number;
    if (existingNp.length > 0) {
      nonprofitId = Number(existingNp[0].id);
      await connection.query(
        `UPDATE nonprofits SET
          organization_name = ?,
          contact_name = ?,
          contact_email = ?,
          mission = COALESCE(?, mission),
          cause_category = COALESCE(?, cause_category),
          claim_status = 'claimed',
          updated_at = NOW()
         WHERE id = ?`,
        [
          body.nonprofit.organizationName.trim(),
          body.nonprofit.contactName?.trim() ?? body.nonprofit.organizationName.trim(),
          email,
          body.nonprofit.mission ?? null,
          body.nonprofit.causeCategory ?? null,
          nonprofitId,
        ],
      );
    } else {
      const [npResult] = await connection.query<ResultSetHeader>(
        `INSERT INTO nonprofits (
          organization_name, slug, mission, cause_category,
          contact_name, contact_email, verification_status, claim_status
        ) VALUES (?, ?, ?, ?, ?, ?, 'unclaimed', 'claimed')`,
        [
          body.nonprofit.organizationName.trim(),
          orgSlug,
          body.nonprofit.mission ?? null,
          body.nonprofit.causeCategory ?? null,
          body.nonprofit.contactName?.trim() ?? body.nonprofit.organizationName.trim(),
          email,
        ],
      );
      nonprofitId = npResult.insertId;
    }

    const authUser = await resolveAuthUser(bearerToken(req));
    if (authUser) await linkUserToNonprofit(connection, authUser.id, nonprofitId);

    const slug = await uniqueCampaignSlug(body.campaignName, async (s) => {
      const [rows] = await connection.query<RowDataPacket[]>(
        "SELECT id FROM campaigns WHERE slug = ?",
        [s],
      );
      return rows.length > 0;
    });

    let campaignStatus: LaunchStatus | "draft" = body.launch ? "draft" : "draft";

    const invitationDeadline = subtractCalendarDays(body.startDate, 7);

    const [campResult] = await connection.query<ResultSetHeader>(
      `INSERT INTO campaigns (
        slug, nonprofit_id, campaign_name, campaign_story, campaign_goal,
        campaign_start_date, campaign_end_date, campaign_status, cover_image_url,
        invitation_deadline, terms_accepted, terms_accepted_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        slug,
        nonprofitId,
        body.campaignName.trim(),
        body.campaignStory.trim(),
        body.campaignGoal ?? 0,
        body.startDate,
        body.endDate,
        "draft",
        body.coverImage,
        invitationDeadline,
        body.termsAccepted ? 1 : 0,
        body.termsAccepted ? new Date() : null,
      ],
    );
    const campaignId = campResult.insertId;

    const methodIdByType = new Map<MethodType, number>();
    for (const methodType of body.methods) {
      const [methodResult] = await connection.query<ResultSetHeader>(
        `INSERT INTO campaign_methods (
          campaign_id, method_type, method_name, method_status, requires_business_acceptance
        ) VALUES (?, ?, ?, ?, ?)`,
        [
          campaignId,
          methodType,
          METHOD_LABELS[methodType],
          body.launch ? "invited" : "draft",
          METHOD_REQUIRES_BUSINESS[methodType] ? 1 : 0,
        ],
      );
      methodIdByType.set(methodType, methodResult.insertId);
    }

    const existingPartnerKeys = new Set<string>();
    const existingPartnerEmails = new Set<string>();

    for (const invite of body.invitations ?? []) {
      const methodId = methodIdByType.get(invite.methodType);
      if (!methodId) continue;

      const [bizRows] = await connection.query<BusinessRow[]>(
        `SELECT b.*, bl.id AS location_id
         FROM businesses b
         JOIN business_locations bl ON bl.business_id = b.id
         WHERE b.id = ? AND bl.id = ?`,
        [invite.businessId, invite.locationId],
      );
      if (bizRows.length === 0) continue;

      const biz = bizRows[0];
      if (!businessSupportsMethod(biz, invite.methodType)) continue;

      const [cblResult] = await connection.query<ResultSetHeader>(
        `INSERT INTO campaign_business_locations (
          campaign_id, method_id, business_id, location_id,
          invite_status, acceptance_status, giveback_percentage
        ) VALUES (?, ?, ?, ?, 'invited', 'invited', ?)`,
        [
          campaignId,
          methodId,
          invite.businessId,
          invite.locationId,
          invite.givebackPercentage ?? biz.default_giveback_percentage ?? 10,
        ],
      );
      await ensureInvitationToken(connection, cblResult.insertId);
      existingPartnerKeys.add(`${invite.businessId}:${invite.locationId}`);
      if (biz.contact_email) {
        existingPartnerEmails.add(String(biz.contact_email).trim().toLowerCase());
      }
    }

    for (const invite of body.newBusinessInvites ?? []) {
      const methodId = methodIdByType.get(invite.methodType);
      if (!methodId) continue;
      await upsertNewBusinessInvite(connection, {
        campaignId,
        nonprofitId,
        methodId,
        invite,
        existingPartnerKeys,
        existingPartnerEmails,
      });
    }

    if (body.launch) {
      campaignStatus = await resolveLaunchStatus(connection, campaignId, body.startDate);
      await connection.query(
        `UPDATE campaigns SET campaign_status = ?, updated_at = NOW() WHERE id = ?`,
        [campaignStatus, campaignId],
      );
      await maybePromoteCampaignToLive(connection, campaignId);
      const [statusRows] = await connection.query<RowDataPacket[]>(
        "SELECT campaign_status FROM campaigns WHERE id = ?",
        [campaignId],
      );
      campaignStatus = String(statusRows[0]?.campaign_status ?? campaignStatus) as LaunchStatus;

      const launchContent = `Your campaign "${body.campaignName}" is live. Share it with supporters and encourage them to participate at your confirmed businesses.`;
      const actions: {
        action_type: string;
        title: string;
        content: string;
        scheduled_date: string;
      }[] = [
        {
          action_type: "launch_email",
          title: "Campaign Launch Email",
          content: launchContent,
          scheduled_date: body.startDate,
        },
        {
          action_type: "one_week_reminder",
          title: "One Week Reminder",
          content:
            "One week left — remind supporters to visit participating businesses and upload receipts.",
          scheduled_date: body.endDate,
        },
        {
          action_type: "final_push_reminder",
          title: "Final Push Reminder",
          content: "Final days of the campaign — share progress and encourage last-minute participation.",
          scheduled_date: body.endDate,
        },
      ];
      for (const action of actions) {
        await connection.query(
          `INSERT INTO success_engine_actions (campaign_id, action_type, channel, scheduled_date, title, content, status)
           VALUES (?, ?, 'email', ?, ?, ?, 'ready')`,
          [
            campaignId,
            action.action_type,
            action.scheduled_date,
            action.title,
            action.content,
          ],
        );
      }
    }

    await connection.commit();

    const [inviteRows] = await connection.query<RowDataPacket[]>(
      `SELECT it.token, b.business_name, bl.location_name, cbl.acceptance_status
       FROM campaign_business_locations cbl
       JOIN invitation_tokens it ON it.campaign_business_location_id = cbl.id
       JOIN businesses b ON b.id = cbl.business_id
       JOIN business_locations bl ON bl.id = cbl.location_id
       WHERE cbl.campaign_id = ?`,
      [campaignId],
    );

    res.status(201).json({
      slug,
      campaignStatus,
      campaignName: body.campaignName,
      message: body.launch
        ? campaignStatus === "invitation_phase"
          ? "Campaign created — waiting on business partners"
          : campaignStatus === "live"
            ? "Campaign created and is now live"
            : "Campaign created — it will appear publicly on the start date"
        : "Campaign saved as draft",
      invitationLinks: inviteRows.map((row) => ({
        businessName: row.business_name,
        locationName: row.location_name,
        token: row.token,
        acceptanceStatus: row.acceptance_status,
        acceptPath: `/?step=business-acceptance&token=${row.token}`,
      })),
    });
  } catch (err) {
    await connection.rollback();
    console.error(err);
    res.status(500).json({ error: "Failed to create campaign" });
  } finally {
    connection.release();
  }
});
