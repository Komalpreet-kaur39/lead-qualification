import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import { cleanCompanyName, cleanFirstName } from "@/lib/post_fit_checks";

export const config = {
  api: {
    responseLimit: false,
  },
};

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  const id = typeof req.query.id === "string" ? req.query.id : "";
  if (!id) {
    return res.status(400).json({ success: false, message: "Invalid campaign ID" });
  }

  try {
    const campaign = await prisma.campaign.findUnique({
      where: { id },
      select: { id: true, name: true },
    });

    if (!campaign) {
      return res.status(404).json({ success: false, message: "Campaign not found" });
    }

    const safeName =
      campaign.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "qualified-leads";

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeName}-qualified-leads.csv"`
    );

    const headers = [
      "First Name",
      "Last Name",
      "Full Name",
      "Email",
      "Title",
      "Company Name",
      "Company Domain",
      "Company Website",
      "Company Industry",
      "Company Size",
      "Employee Count",
      "Country",
      "State",
      "City",
      "Company Fit",
      "Title Fit",
      "Company Fit Reason",
      "Title Fit Reason",
    ];

    res.write(`${headers.map(escapeCsvCell).join(",")}\r\n`);

    const BATCH_SIZE = 1000;
    let cursorId: string | undefined;

    while (true) {
      const rows = await prisma.lead.findMany({
        where: {
          campaignId: id,
          qualification: {
            is: {
              finalQualified: true,
            },
          },
        },
        orderBy: { id: "asc" },
        take: BATCH_SIZE,
        ...(cursorId ? { skip: 1, cursor: { id: cursorId } } : {}),
        select: {
          id: true,
          firstName: true,
          lastName: true,
          fullName: true,
          cleanedFirstName: true,
          email: true,
          jobTitle: true,
          companyName: true,
          cleanedCompanyName: true,
          companyDomain: true,
          companyWebsite: true,
          industry: true,
          companySize: true,
          employeeCount: true,
          country: true,
          state: true,
          city: true,
          qualification: {
            select: {
              companyFitStatus: true,
              titleFitStatus: true,
              companyFitReason: true,
              titleFitReason: true,
            },
          },
        },
      });

      if (rows.length === 0) break;

      const lines = rows.map((lead) => {
        const exportFirstName =
          lead.cleanedFirstName || cleanFirstName(lead.firstName);
        const exportCompanyName =
          lead.cleanedCompanyName || cleanCompanyName(lead.companyName);

        return [
          exportFirstName,
          lead.lastName ?? "",
          lead.fullName ?? "",
          lead.email,
          lead.jobTitle ?? "",
          exportCompanyName,
          lead.companyDomain ?? "",
          lead.companyWebsite ?? "",
          lead.industry ?? "",
          lead.companySize ?? "",
          lead.employeeCount ?? "",
          lead.country ?? "",
          lead.state ?? "",
          lead.city ?? "",
          lead.qualification?.companyFitStatus ?? "",
          lead.qualification?.titleFitStatus ?? "",
          lead.qualification?.companyFitReason ?? "",
          lead.qualification?.titleFitReason ?? "",
        ]
          .map(escapeCsvCell)
          .join(",");
      });

      res.write(`${lines.join("\r\n")}\r\n`);
      cursorId = rows[rows.length - 1].id;

      if (rows.length < BATCH_SIZE) break;
    }

    res.end();
  } catch (error) {
    console.error("Export CSV error:", error);
    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: "Failed to export qualified leads.",
      });
    }
    res.end();
  }
}
