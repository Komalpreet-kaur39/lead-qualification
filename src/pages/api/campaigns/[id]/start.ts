import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  const id = typeof req.query.id === "string" ? req.query.id : "";
  if (!id) {
    return res.status(400).json({ success: false, message: "Invalid campaign ID" });
  }

  try {
    const resetResults = Boolean(req.body?.resetResults);

    const campaign = await prisma.campaign.findUnique({
      where: { id },
      select: {
        id: true,
        companyPrompt: true,
        titlePrompt: true,
      },
    });

    if (!campaign) {
      return res.status(404).json({ success: false, message: "Campaign not found" });
    }

    if (!campaign.companyPrompt?.trim() || !campaign.titlePrompt?.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please generate and save both Company Fit and Title Fit prompts first.",
      });
    }

    if (resetResults) {
      await prisma.qualificationResult.deleteMany({
        where: { lead: { campaignId: id } },
      });

      const updated = await prisma.campaign.update({
        where: { id },
        data: {
          status: "processing",
          currentStage: "company_fit",
          companiesScoredCount: 0,
          titlesScoredCount: 0,
          postFitCheckedCount: 0,
          companyFitCount: 0,
          companyNoFitCount: 0,
          titleFitCount: 0,
          titleNoFitCount: 0,
          personalEmailDropCount: 0,
          domainMismatchDropCount: 0,
          finalQualifiedCount: 0,
          lastError: null,
        },
      });

      return res.status(200).json({ success: true, campaign: updated });
    }

    const updated = await prisma.campaign.update({
      where: { id },
      data: {
        status: "processing",
        lastError: null,
      },
    });

    return res.status(200).json({ success: true, campaign: updated });
  } catch (error) {
    console.error("Start campaign error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to start qualification.",
    });
  }
}
