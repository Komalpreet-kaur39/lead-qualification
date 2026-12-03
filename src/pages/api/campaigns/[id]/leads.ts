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

  const id = typeof req.query.id === "string" ? req.query.id : "";
  if (!id) {
    return res.status(400).json({ success: false, message: "Invalid campaign ID" });
  }

  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 50));
    const companyFit =
      typeof req.query.companyFit === "string" ? req.query.companyFit : "all";
    const titleFit =
      typeof req.query.titleFit === "string" ? req.query.titleFit : "all";
    const status =
      typeof req.query.status === "string" ? req.query.status : "all";
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";

    const where: Prisma.LeadWhereInput = {
      campaignId: id,
    };

    const qualFilter: Prisma.QualificationResultWhereInput = {};
    let hasQualFilter = false;

    if (companyFit === "fit" || companyFit === "no_fit") {
      qualFilter.companyFitStatus = companyFit;
      hasQualFilter = true;
    }

    if (titleFit === "fit" || titleFit === "no_fit") {
      qualFilter.titleFitStatus = titleFit;
      hasQualFilter = true;
    }

    if (status === "qualified") {
      qualFilter.finalQualified = true;
      hasQualFilter = true;
    } else if (status === "personal_email") {
      qualFilter.personalEmailCheck = false;
      hasQualFilter = true;
    } else if (status === "domain_mismatch") {
      qualFilter.personalEmailCheck = true;
      qualFilter.domainMatchCheck = false;
      hasQualFilter = true;
    } else if (status === "dropped") {
      qualFilter.finalQualified = false;
      hasQualFilter = true;
    }

    if (hasQualFilter) {
      where.qualification = { is: qualFilter };
    }

    if (search) {
      where.OR = [
        { email: { contains: search, mode: "insensitive" } },
        { firstName: { contains: search, mode: "insensitive" } },
        { cleanedFirstName: { contains: search, mode: "insensitive" } },
        { lastName: { contains: search, mode: "insensitive" } },
        { companyName: { contains: search, mode: "insensitive" } },
        { cleanedCompanyName: { contains: search, mode: "insensitive" } },
        { jobTitle: { contains: search, mode: "insensitive" } },
      ];
    }

    const [total, leads] = await Promise.all([
      prisma.lead.count({ where }),
      prisma.lead.findMany({
        where,
        orderBy: [{ qualification: { finalQualified: "desc" } }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          fullName: true,
          cleanedFirstName: true,
          jobTitle: true,
          seniority: true,
          department: true,
          companyName: true,
          cleanedCompanyName: true,
          companyDomain: true,
          employeeCount: true,
          companySize: true,
          industry: true,
          companyWebsite: true,
          country: true,
          state: true,
          city: true,
          qualification: {
            select: {
              companyFitStatus: true,
              companyFitReason: true,
              titleFitStatus: true,
              titleFitReason: true,
              personalEmailCheck: true,
              domainMatchCheck: true,
              postFitDetails: true,
              finalQualified: true,
              rejectionReason: true,
            },
          },
        },
      }),
    ]);

    return res.status(200).json({
      success: true,
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      leads,
    });
  } catch (error) {
    console.error("Get campaign leads error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch leads.",
    });
  }
}
