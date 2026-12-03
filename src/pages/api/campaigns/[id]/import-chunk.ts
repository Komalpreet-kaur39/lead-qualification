import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import {
  importLeadChunk,
  MAX_ROWS_PER_CHUNK,
  sanitizeRow,
} from "@/lib/lead_import";
import type { RawLeadRow } from "@/lib/preprocess_leads";

export const config = {
  api: {
    // Serverless hosts cap bodies at ~4.5 MB; the client sends ~2 MB chunks.
    bodyParser: { sizeLimit: "4mb" },
  },
  maxDuration: 60,
};

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  const id = typeof req.query.id === "string" ? req.query.id : null;
  if (!id) {
    return res.status(400).json({ success: false, message: "Invalid campaign id." });
  }

  const rawRows: unknown = req.body?.rows;
  if (!Array.isArray(rawRows)) {
    return res.status(400).json({ success: false, message: "Body must include a rows array." });
  }
  if (rawRows.length > MAX_ROWS_PER_CHUNK) {
    return res.status(413).json({
      success: false,
      message: `Too many rows in one chunk (max ${MAX_ROWS_PER_CHUNK}).`,
    });
  }

  try {
    const campaign = await prisma.campaign.findUnique({
      where: { id },
      select: { status: true },
    });
    if (!campaign) {
      return res.status(404).json({ success: false, message: "Campaign not found." });
    }
    if (campaign.status !== "importing") {
      return res.status(409).json({
        success: false,
        message: "This campaign is no longer accepting imported leads.",
      });
    }

    const rows = rawRows
      .map(sanitizeRow)
      .filter((r): r is RawLeadRow => r !== null);

    const result = await importLeadChunk(id, rows);
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    console.error("Import chunk error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to import this batch of leads.",
    });
  }
}
