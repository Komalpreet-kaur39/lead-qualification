
import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { generateQualificationPrompts } from "@/lib/ai/gemini";

interface ApiResponse {
  success: boolean;
  message: string;
  companyPrompt?: string;
  titlePrompt?: string;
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
    const { campaignId } = req.body;

    if (!campaignId || typeof campaignId !== "string") {
      return res.status(400).json({
        success: false,
        message: "Campaign ID is required.",
      });
    }

    // Find the campaign and its ICP
    const campaign = await prisma.campaign.findUnique({
      where: { id: campaignId },
      select: {
        id: true,
        icpText: true,
      },
    });

    if (!campaign) {
      return res.status(404).json({
        success: false,
        message: "Campaign not found.",
      });
    }

    // Generate both prompts using Gemini
    const prompts = await generateQualificationPrompts(
      campaign.icpText
    );

    // Save prompts in Neon
    const existing = await prisma.campaign.findUnique({
      where: { id: campaignId },
      select: { status: true },
    });

    await prisma.campaign.update({
      where: { id: campaignId },
      data: {
        companyPrompt: prompts.companyPrompt,
        titlePrompt: prompts.titlePrompt,
        ...(existing?.status === "created" ? { status: "prompts_ready" } : {}),
      },
    });

    return res.status(200).json({
      success: true,
      message: "Qualification prompts generated and saved.",
      companyPrompt: prompts.companyPrompt,
      titlePrompt: prompts.titlePrompt,
    });
  } catch (error) {
    console.error("Prompt generation error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to generate qualification prompts.",
    });
  }
}
