import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  try {
    const campaigns = await prisma.campaign.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        status: true,
        currentStage: true,
        importedCount: true,
        remainingLeads: true,
        companiesScoredCount: true,
        titlesScoredCount: true,
        companyFitCount: true,
        titleFitCount: true,
        finalQualifiedCount: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    const totals = campaigns.reduce(
      (acc, c) => {
        acc.totalImported += c.importedCount;
        acc.totalRemaining += c.remainingLeads;
        acc.totalQualified += c.finalQualifiedCount;
        return acc;
      },
      { totalImported: 0, totalRemaining: 0, totalQualified: 0 }
    );

    const qualificationRate =
      totals.totalImported > 0
        ? Number(((totals.totalQualified / totals.totalImported) * 100).toFixed(1))
        : 0;

    return res.status(200).json({
      success: true,
      stats: {
        totalCampaigns: campaigns.length,
        totalImported: totals.totalImported,
        totalRemaining: totals.totalRemaining,
        totalQualified: totals.totalQualified,
        qualificationRate,
      },
      campaigns,
    });
  } catch (error) {
    console.error("List campaigns error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to load campaigns.",
    });
  }
}
