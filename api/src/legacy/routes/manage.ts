import { Router } from "express";
import type { RowDataPacket } from "mysql2";
import { pool } from "../db/pool";
import type { CampaignStatus } from "../types/campaign";
import { participantsRouter } from "./participants";

export const manageRouter = Router();

manageRouter.use("/campaigns/:slug/participants", participantsRouter);

type CampaignRow = RowDataPacket & {
  id: number;
  slug: string;
  campaign_name: string;
  campaign_status: CampaignStatus;
  campaign_goal: number;
  raised: number;
  supporters_going: number;
  expected_guests: number;
  verified_visits: number;
  organization_name: string;
  campaign_start_date: string | Date | null;
  campaign_end_date: string | Date | null;
  invitation_deadline: string | Date | null;
};

manageRouter.get("/campaigns/:slug", async (req, res) => {
  try {
    const [campaigns] = await pool.query<CampaignRow[]>(
      `SELECT c.id, c.slug, c.campaign_name, c.campaign_status, c.campaign_goal,
              c.raised, c.supporters_going, c.expected_guests, c.verified_visits,
              c.campaign_start_date, c.campaign_end_date, c.invitation_deadline,
              n.organization_name
       FROM campaigns c
       JOIN nonprofits n ON n.id = c.nonprofit_id
       WHERE c.slug = ?`,
      [req.params.slug],
    );
    if (campaigns.length === 0) {
      res.status(404).json({ error: "Campaign not found" });
      return;
    }

    const campaign = campaigns[0];

    const [methods] = await pool.query<RowDataPacket[]>(
      `SELECT id, method_type, method_name, method_status
       FROM campaign_methods WHERE campaign_id = ? ORDER BY id`,
      [campaign.id],
    );

    const [invitations] = await pool.query<RowDataPacket[]>(
      `SELECT
         cbl.id,
         cbl.acceptance_status,
         cbl.giveback_percentage,
         cbl.participation_hours,
         b.business_name,
         b.contact_email,
         bl.location_name,
         bl.city,
         bl.state,
         cm.method_type,
         cm.method_name,
         it.token
       FROM campaign_business_locations cbl
       JOIN businesses b ON b.id = cbl.business_id
       JOIN business_locations bl ON bl.id = cbl.location_id
       JOIN campaign_methods cm ON cm.id = cbl.method_id
       LEFT JOIN invitation_tokens it ON it.campaign_business_location_id = cbl.id
       WHERE cbl.campaign_id = ?
       ORDER BY b.business_name, bl.location_name`,
      [campaign.id],
    );

    const [donationStats] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total
       FROM donations WHERE campaign_id = ? AND donation_type = 'virtual'`,
      [campaign.id],
    );

    res.json({
      slug: campaign.slug,
      name: campaign.campaign_name,
      nonprofit: campaign.organization_name,
      status: campaign.campaign_status,
      goal: campaign.campaign_goal,
      raised: campaign.raised,
      supportersGoing: campaign.supporters_going,
      expectedGuests: campaign.expected_guests,
      verifiedVisits: campaign.verified_visits,
      startDate: campaign.campaign_start_date,
      endDate: campaign.campaign_end_date,
      invitationDeadline: campaign.invitation_deadline,
      methods: methods.map((m) => ({
        id: m.id,
        methodType: m.method_type,
        methodName: m.method_name,
        methodStatus: m.method_status,
      })),
      invitations: invitations.map((inv) => ({
        id: inv.id,
        businessName: inv.business_name,
        businessEmail: inv.contact_email,
        locationName: inv.location_name,
        city: inv.city,
        state: inv.state,
        methodType: inv.method_type,
        methodName: inv.method_name,
        givebackPercentage: Number(inv.giveback_percentage),
        participationHours: inv.participation_hours,
        acceptanceStatus: inv.acceptance_status,
        token: inv.token,
        acceptPath: inv.token ? `/?step=business-acceptance&token=${inv.token}` : null,
      })),
      virtualDonations: {
        count: Number(donationStats[0]?.count ?? 0),
        total: Number(donationStats[0]?.total ?? 0),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch campaign dashboard" });
  }
});

manageRouter.get("/campaigns", async (req, res) => {
  try {
    const nonprofitId = Number(req.query.nonprofitId);
    const params: number[] = [];
    let where = "";
    if (nonprofitId) {
      where = "WHERE c.nonprofit_id = ?";
      params.push(nonprofitId);
    }

    const [rows] = await pool.query<CampaignRow[]>(
      `SELECT c.id, c.slug, c.campaign_name, c.campaign_status, c.campaign_goal,
              c.raised, c.supporters_going, c.verified_visits, c.campaign_start_date,
              c.campaign_end_date, n.organization_name
       FROM campaigns c
       JOIN nonprofits n ON n.id = c.nonprofit_id
       ${where}
       ORDER BY c.updated_at DESC`,
      params,
    );
    res.json(
      rows.map((r) => ({
        slug: r.slug,
        name: r.campaign_name,
        nonprofit: r.organization_name,
        status: r.campaign_status,
        goal: r.campaign_goal,
        raised: r.raised,
        supportersGoing: r.supporters_going,
        verifiedVisits: r.verified_visits,
        startDate: r.campaign_start_date,
        endDate: r.campaign_end_date,
      })),
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch campaigns" });
  }
});

manageRouter.get("/nonprofits/:nonprofitId/pending-invites", async (req, res) => {
  try {
    const nonprofitId = Number(req.params.nonprofitId);
    if (!nonprofitId) {
      res.status(400).json({ error: "Invalid nonprofit id" });
      return;
    }

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT
         nci.token,
         nci.invitation_status,
         nci.giveback_percentage,
         nci.sent_at,
         b.business_name,
         bl.location_name,
         c.campaign_name,
         c.slug AS campaign_slug,
         cm.method_name
       FROM nonprofit_campaign_invitations nci
       JOIN businesses b ON b.id = nci.business_id
       JOIN business_locations bl ON bl.id = nci.location_id
       JOIN campaigns c ON c.id = nci.campaign_id
       JOIN campaign_methods cm ON cm.id = nci.method_id
       WHERE nci.nonprofit_id = ? AND nci.invitation_status = 'pending'
       ORDER BY nci.sent_at DESC`,
      [nonprofitId],
    );

    res.json(
      rows.map((r) => ({
        token: r.token,
        businessName: r.business_name,
        locationName: r.location_name,
        campaignName: r.campaign_name,
        campaignSlug: r.campaign_slug,
        methodName: r.method_name,
        givebackPercentage: Number(r.giveback_percentage),
        sentAt: r.sent_at,
        acceptPath: `/?step=nonprofit-accepts-invite&token=${r.token}`,
      })),
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch pending invitations" });
  }
});

manageRouter.get("/campaigns/:slug/success-engine", async (req, res) => {
  try {
    const [campaigns] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM campaigns WHERE slug = ?",
      [req.params.slug],
    );
    if (campaigns.length === 0) {
      res.status(404).json({ error: "Campaign not found" });
      return;
    }

    const [actions] = await pool.query<RowDataPacket[]>(
      `SELECT id, action_type, channel, scheduled_date, title, content, status, completed_at
       FROM success_engine_actions WHERE campaign_id = ? ORDER BY scheduled_date ASC, id ASC`,
      [campaigns[0].id],
    );

    res.json(
      actions.map((a) => ({
        id: a.id,
        actionType: a.action_type,
        channel: a.channel,
        scheduledDate: a.scheduled_date,
        title: a.title,
        content: a.content,
        status: a.status,
        completedAt: a.completed_at,
      })),
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch success engine actions" });
  }
});

manageRouter.patch("/success-engine/:id", async (req, res) => {
  try {
    const { content, status } = req.body as { content?: string; status?: string };
    const updates: string[] = [];
    const params: unknown[] = [];

    if (content !== undefined) {
      updates.push("content = ?");
      params.push(content);
    }
    if (status && ["scheduled", "ready", "completed"].includes(status)) {
      updates.push("status = ?");
      params.push(status);
      if (status === "completed") updates.push("completed_at = NOW()");
    }

    if (updates.length === 0) {
      res.status(400).json({ error: "No updates provided" });
      return;
    }

    params.push(req.params.id);
    await pool.query(
      `UPDATE success_engine_actions SET ${updates.join(", ")} WHERE id = ?`,
      params,
    );
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to update action" });
  }
});

manageRouter.get("/campaigns/:slug/settlement", async (req, res) => {
  try {
    const [campaigns] = await pool.query<RowDataPacket[]>(
      `SELECT id, campaign_name, campaign_status, campaign_start_date, campaign_end_date
       FROM campaigns WHERE slug = ?`,
      [req.params.slug],
    );
    if (campaigns.length === 0) {
      res.status(404).json({ error: "Campaign not found" });
      return;
    }

    const campaign = campaigns[0];

    const [settlements] = await pool.query<RowDataPacket[]>(
      `SELECT s.*, b.business_name, bl.location_name
       FROM settlements s
       LEFT JOIN businesses b ON b.id = s.business_id
       LEFT JOIN business_locations bl ON bl.id = s.location_id
       WHERE s.campaign_id = ?
       ORDER BY b.business_name, bl.location_name`,
      [campaign.id],
    );

    const [receiptStats] = await pool.query<RowDataPacket[]>(
      `SELECT
         COUNT(*) AS total_receipts,
         SUM(CASE WHEN review_status = 'approved' THEN 1 ELSE 0 END) AS approved_receipts,
         SUM(CASE WHEN review_status = 'pending' THEN 1 ELSE 0 END) AS pending_receipts
       FROM receipts WHERE campaign_id = ?`,
      [campaign.id],
    );

    const businessReports = settlements.map((s) => ({
      id: s.id,
      businessName: s.business_name ?? "Campaign total",
      locationName: s.location_name ?? "—",
      eligibleSales: Number(s.eligible_sales),
      donationPercentage: Number(s.donation_percentage),
      donationPool: Number(s.donation_pool),
      forkupFee: Number(s.forkup_fee),
      netNonprofitAmount: Number(s.net_nonprofit_amount),
      paymentStatus: s.payment_status,
      lockedAt: s.locked_at,
    }));

    const totals = businessReports.reduce(
      (acc, r) => ({
        eligibleSales: acc.eligibleSales + r.eligibleSales,
        donationPool: acc.donationPool + r.donationPool,
        forkupFee: acc.forkupFee + r.forkupFee,
        netNonprofitAmount: acc.netNonprofitAmount + r.netNonprofitAmount,
      }),
      { eligibleSales: 0, donationPool: 0, forkupFee: 0, netNonprofitAmount: 0 },
    );

    const [donationRows] = await pool.query<RowDataPacket[]>(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS total
       FROM donations
       WHERE campaign_id = ? AND donation_type = 'virtual'`,
      [campaign.id],
    );

    res.json({
      campaign: {
        name: campaign.campaign_name,
        status: campaign.campaign_status,
        startDate: campaign.campaign_start_date,
        endDate: campaign.campaign_end_date,
        isLocked: campaign.campaign_status === "settlement",
      },
      receiptStats: {
        total: Number(receiptStats[0]?.total_receipts ?? 0),
        approved: Number(receiptStats[0]?.approved_receipts ?? 0),
        pending: Number(receiptStats[0]?.pending_receipts ?? 0),
      },
      businessReports,
      nonprofitReport: totals,
      onlineDonations: {
        count: Number(donationRows[0]?.cnt ?? 0),
        total: Number(donationRows[0]?.total ?? 0),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch settlement report" });
  }
});

manageRouter.post("/campaigns/:slug/lock", async (req, res) => {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [campaigns] = await connection.query<RowDataPacket[]>(
      "SELECT id, campaign_status FROM campaigns WHERE slug = ?",
      [req.params.slug],
    );
    if (campaigns.length === 0) {
      res.status(404).json({ error: "Campaign not found" });
      return;
    }

    const campaignId = Number(campaigns[0].id);
    if (campaigns[0].campaign_status === "settlement") {
      res.status(400).json({ error: "Campaign is already locked for settlement" });
      return;
    }

    await connection.query(
      `UPDATE campaigns SET campaign_status = 'settlement', updated_at = NOW() WHERE id = ?`,
      [campaignId],
    );

    await connection.query(
      `UPDATE settlements SET locked_at = NOW(), report_generated_at = NOW() WHERE campaign_id = ?`,
      [campaignId],
    );

    await connection.commit();
    res.json({ success: true, status: "settlement" });
  } catch (err) {
    await connection.rollback();
    console.error(err);
    res.status(500).json({ error: "Failed to lock campaign" });
  } finally {
    connection.release();
  }
});
