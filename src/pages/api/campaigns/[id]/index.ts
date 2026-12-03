import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const id = typeof req.query.id === "string" ? req.query.id : "";
  if (!id) {
    return res.status(400).json({ success: false, message: "Invalid campaign ID" });
  }

  if (req.method === "GET") {
    try {
      const campaign = await prisma.campaign.findUnique({
        where: { id },
      });

      if (!campaign) {
        return res.status(404).json({ success: false, message: "Campaign not found" });
      }

      return res.status(200).json({ success: true, campaign });
    } catch (error) {
      console.error("Get campaign error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to fetch campaign.",
      });
    }
  }

  if (req.method === "DELETE") {
    try {
      await prisma.campaign.delete({ where: { id } });
      return res.status(200).json({ success: true, message: "Campaign deleted." });
    } catch (error) {
      console.error("Delete campaign error:", error);
      return res.status(500).json({
        success: false,
        message: "Failed to delete campaign.",
      });
    }
  }

  return res.status(405).json({ success: false, message: "Method not allowed" });
}
