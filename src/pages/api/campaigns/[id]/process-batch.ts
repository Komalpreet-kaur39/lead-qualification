import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { processNextBatch } from "@/lib/qualification_runner";

export const config = {
  maxDuration: 60,
};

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
    const result = await processNextBatch(id);
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error("Process batch error:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Batch processing failed.";

    try {
      await prisma.campaign.update({
        where: { id },
        data: {
          status: "failed",
          lastError: errorMessage,
        },
      });
    } catch {
      // ignore secondary error
    }

    return res.status(500).json({
      success: false,
      message: errorMessage,
    });
  }
}
