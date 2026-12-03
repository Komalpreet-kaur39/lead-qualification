import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { generateQualificationPrompts } from "@/lib/ai/gemini";

export const config = {
  api: {
    bodyParser: { sizeLimit: "1mb" },
  },
  maxDuration: 60,
};

interface ParseErrorInput {
  row?: number | null;
  code?: string;
  message?: string;
}

function toCount(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

/**
 * Final step of the chunked import: records the preprocessing summary,
 * marks the campaign ready, and auto-generates the ICP prompts.
 *
 * Totals for blank/invalid emails come from the server's per-chunk responses
 * (aggregated client-side exactly once per chunk). The duplicate count is
 * derived from the authoritative number of rows actually stored.
 */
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

  const body = req.body ?? {};
  const importedCount = toCount(body.importedCount);
  const blankEmailCount = toCount(body.blankEmailCount);
  const invalidEmailCount = toCount(body.invalidEmailCount);
  const parseErrorsInput: ParseErrorInput[] = Array.isArray(body.parseErrors)
    ? body.parseErrors
    : [];
  const parseErrorCount = Math.max(
    toCount(body.parseErrorCount),
    parseErrorsInput.length
  );

  try {
    const campaign = await prisma.campaign.findUnique({
      where: { id },
      select: { status: true, icpText: true },
    });
    if (!campaign) {
      return res.status(404).json({ success: false, message: "Campaign not found." });
    }
    if (campaign.status !== "importing") {
      return res.status(409).json({
        success: false,
        message: "This campaign import has already been completed.",
      });
    }

    const remainingLeads = await prisma.lead.count({ where: { campaignId: id } });

    if (remainingLeads === 0) {
      await prisma.campaign.delete({ where: { id } });
      return res.status(400).json({
        success: false,
        message: "The CSV file does not contain any valid leads after preprocessing.",
      });
    }

    const duplicateEmailCount = Math.max(
      0,
      importedCount - blankEmailCount - invalidEmailCount - remainingLeads
    );

    const parseErrors = parseErrorsInput.slice(0, 100).map((e) => ({
      row: typeof e.row === "number" ? e.row : null,
      code: String(e.code ?? "").slice(0, 50),
      message: String(e.message ?? "").slice(0, 300),
    }));

    await prisma.campaign.update({
      where: { id },
      data: {
        status: "created",
        importedCount,
        blankEmailCount,
        invalidEmailCount,
        duplicateEmailCount,
        parseErrorCount,
        parseErrors:
          parseErrors.length > 0 ? (parseErrors as Prisma.InputJsonValue) : undefined,
        remainingLeads,
      },
    });

    let promptsGenerated = false;
    let promptWarning: string | undefined;
    try {
      const prompts = await generateQualificationPrompts(campaign.icpText);
      await prisma.campaign.update({
        where: { id },
        data: {
          companyPrompt: prompts.companyPrompt,
          titlePrompt: prompts.titlePrompt,
          status: "prompts_ready",
        },
      });
      promptsGenerated = true;
    } catch (promptErr) {
      console.error("Auto prompt generation error:", promptErr);
      promptWarning =
        "Campaign created, but automatic prompt generation failed. You can generate prompts on the campaign page.";
    }

    return res.status(200).json({
      success: true,
      campaignId: id,
      promptsGenerated,
      promptWarning,
      preprocessingStats: {
        importedCount,
        blankEmailCount,
        invalidEmailCount,
        duplicateEmailCount,
        parseErrorCount,
        remainingLeads,
      },
    });
  } catch (error) {
    console.error("Import complete error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to finalize the import. Please try again.",
    });
  }
}
