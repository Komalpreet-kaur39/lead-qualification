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
    const campaign = await prisma.campaign.update({
      where: { id },
      data: {
        status: "paused",
      },
    });

    return res.status(200).json({
      success: true,
      campaign,
    });
  } catch (error) {
    console.error("Pause campaign error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to pause campaign.",
    });
  }
}
