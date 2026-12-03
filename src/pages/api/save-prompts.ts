
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";

interface ApiResponse {
  success: boolean;
  message: string;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method !== "POST") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed",
    });
  }

  try {
    const { campaignId, companyPrompt, titlePrompt } = req.body;

    if (
      typeof campaignId !== "string" ||
      typeof companyPrompt !== "string" ||
      typeof titlePrompt !== "string" ||
      !companyPrompt.trim() ||
      !titlePrompt.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: "Campaign ID and both prompts are required.",
      });
    }

    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { id: true, status: true },
    });

    if (!campaign) {
      return res.status(404).json({
        success: false,
        message: "Campaign not found.",
      });
    }

    await prisma.campaign.update({
      where: { id: campaignId },
      data: {
        companyPrompt: companyPrompt.trim(),
        titlePrompt: titlePrompt.trim(),
        ...(campaign.status === "created" ? { status: "prompts_ready" } : {}),
      },
    });

    return res.status(200).json({
      success: true,
      message: "Edited prompts saved successfully.",
    });
  } catch (error) {
    console.error("Saving prompts error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to save prompts.",
    });
  }
}
