import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "GET") {
    return res.status(405).json({ success: false, message: "Method not allowed" });
  }

  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 50));
    const campaignId =
      typeof req.query.campaignId === "string" ? req.query.campaignId : "all";
    const qualifiedOnly = req.query.qualifiedOnly !== "false";
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    const where: Prisma.LeadWhereInput = {};

    if (campaignId && campaignId !== "all") {
      where.campaignId = campaignId;
    }

    if (qualifiedOnly) {
      where.qualification = {
        is: { finalQualified: true },
      };
    }

    if (search) {
      where.OR = [
        { email: { contains: search, mode: "insensitive" } },
        { cleanedFirstName: { contains: search, mode: "insensitive" } },
        { firstName: { contains: search, mode: "insensitive" } },
        { cleanedCompanyName: { contains: search, mode: "insensitive" } },
        { companyName: { contains: search, mode: "insensitive" } },
        { jobTitle: { contains: search, mode: "insensitive" } },
      ];
    }

    const [total, leads, campaigns] = await Promise.all([
      prisma.lead.count({ where }),
      prisma.lead.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          campaignId: true,
          email: true,
          firstName: true,
          cleanedFirstName: true,
          lastName: true,
          jobTitle: true,
          companyName: true,
          cleanedCompanyName: true,
          companyDomain: true,
          industry: true,
          employeeCount: true,
          companySize: true,
          campaign: {
            select: { name: true },
          },
          qualification: {
            select: {
              companyFitStatus: true,
              titleFitStatus: true,
              finalQualified: true,
              rejectionReason: true,
            },
          },
        },
      }),
      prisma.campaign.findMany({
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true },
      }),
    ]);

    return res.status(200).json({
      success: true,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      leads,
      campaigns,
    });
  } catch (error) {
    console.error("Global leads error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch leads.",
    });
  }
}
