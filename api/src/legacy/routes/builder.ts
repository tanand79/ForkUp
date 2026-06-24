import { Router } from "express";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { ensureInvitationToken } from "../lib/invitations";
import { uniqueCampaignSlug } from "../lib/slug";
import {
  METHOD_CAPABILITY,
  METHOD_LABELS,
  METHOD_REQUIRES_BUSINESS,
  requiresAnyBusiness,
} from "../lib/methods";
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
};

function subtractDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00`);
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function businessSupportsMethod(row: BusinessRow, methodType: MethodType): boolean {
  const cap = METHOD_CAPABILITY[methodType];
  return Boolean(row[cap as keyof BusinessRow]);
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

    const slug = await uniqueCampaignSlug(body.campaignName, async (s) => {
      const [rows] = await connection.query<RowDataPacket[]>(
        "SELECT id FROM campaigns WHERE slug = ?",
        [s],
      );
      return rows.length > 0;
    });

    const campaignStatus = body.launch
      ? hasInvitations
        ? "invitation_phase"
        : "ready_to_launch"
      : "draft";

    const invitationDeadline = subtractDays(body.startDate, 7);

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
        campaignStatus,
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
    }

    for (const invite of body.newBusinessInvites ?? []) {
      const methodId = methodIdByType.get(invite.methodType);
      if (!methodId || !invite.businessName?.trim() || !invite.businessEmail?.includes("@")) {
        continue;
      }

      const newBizSlug = invite.businessName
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
          invite.businessName.trim(),
          `${newBizSlug}-${Date.now()}`,
          invite.businessEmail.trim().toLowerCase(),
          invite.methodType === "dine_and_donate" ? 1 : 0,
          invite.methodType === "shop_and_donate" ? 1 : 0,
          invite.methodType === "service_giveback" ? 1 : 0,
          invite.methodType === "guest_bartending_event" ? 1 : 0,
        ],
      );

      const [locResult] = await connection.query<ResultSetHeader>(
        `INSERT INTO business_locations (business_id, location_name, city, state)
         VALUES (?, 'Main Location', 'TBD', 'TBD')`,
        [bizResult.insertId],
      );

      const [cblResult] = await connection.query<ResultSetHeader>(
        `INSERT INTO campaign_business_locations (
          campaign_id, method_id, business_id, location_id,
          invite_status, acceptance_status, giveback_percentage
        ) VALUES (?, ?, ?, ?, 'invited', 'invited', 10)`,
        [campaignId, methodId, bizResult.insertId, locResult.insertId],
      );
      await ensureInvitationToken(connection, cblResult.insertId);

      await connection.query(
        `INSERT INTO business_invitations (
          campaign_id, nonprofit_id, method_id, business_name, business_email,
          invitation_status, campaign_business_location_id
        ) VALUES (?, ?, ?, ?, ?, 'sent', ?)`,
        [
          campaignId,
          nonprofitId,
          methodId,
          invite.businessName.trim(),
          invite.businessEmail.trim().toLowerCase(),
          cblResult.insertId,
        ],
      );
    }

    if (body.launch) {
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
        ? "Campaign created and moved to invitation phase"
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
