import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Download,
  Search,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import Sidebar from "@/components/sidebar";
import Header from "@/components/header";

interface GlobalLead {
  id: string;
  campaignId: string;
  email: string;
  firstName: string | null;
  cleanedFirstName: string | null;
  jobTitle: string | null;
  companyName: string | null;
  cleanedCompanyName: string | null;
  industry: string | null;
  campaign: { name: string };
  qualification: {
    companyFitStatus: string | null;
    titleFitStatus: string | null;
    finalQualified: boolean;
    rejectionReason: string | null;
  } | null;
}

export default function LeadsPage() {
  const [loading, setLoading] = useState(true);
  const [leads, setLeads] = useState<GlobalLead[]>([]);
  const [campaigns, setCampaigns] = useState<Array<{ id: string; name: string }>>([]);
  const [campaignId, setCampaignId] = useState("all");
  const [qualifiedOnly, setQualifiedOnly] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "50",
      campaignId,
      qualifiedOnly: String(qualifiedOnly),
      search,
    });

    fetch(`/api/leads?${params}`)
      .then((res) => res.json())
      .then((data) => {
        if (active && data.success) {
          setLeads(data.leads);
          setCampaigns(data.campaigns);
          setTotal(data.total);
          setTotalPages(data.totalPages);
        }
      })
      .catch((error) => console.error("Failed to fetch leads:", error))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, campaignId, qualifiedOnly, search]);

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="main-content">
        <Header
          title="Qualified Leads"
          subtitle="Browse and inspect leads across all campaigns."
          action={
            campaignId !== "all" ? (
              <a
                href={`/api/campaigns/${campaignId}/export`}
                className="primary-button"
              >
                <Download size={16} />
                Export Campaign CSV
              </a>
            ) : undefined
          }
        />

        <section className="campaign-section">
          <div className="leads-toolbar">
            <div className="leads-filters">
              <select
                className="filter-select"
                value={campaignId}
                onChange={(e) => {
                  setPage(1);
                  setCampaignId(e.target.value);
                }}
              >
                <option value="all">Campaign: All</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                className="filter-select"
                value={qualifiedOnly ? "qualified" : "all"}
                onChange={(e) => {
                  setPage(1);
                  setQualifiedOnly(e.target.value === "qualified");
                }}
              >
                <option value="qualified">Show: Final Qualified Only</option>
                <option value="all">Show: All Imported Valid Leads</option>
              </select>

              <div className="search-input-wrap">
                <Search size={15} />
                <input
                  type="text"
                  placeholder="Search email, name, company, title..."
                  value={search}
                  onChange={(e) => {
                    setPage(1);
                    setSearch(e.target.value);
                  }}
                />
              </div>
            </div>
          </div>

          {loading ? (
            <div className="empty-state">Loading leads...</div>
          ) : leads.length === 0 ? (
            <div className="empty-state">
              No leads found for the current filters.
            </div>
          ) : (
            <>
              <div className="table-wrapper">
                <table className="campaign-table">
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>First Name</th>
                      <th>Company</th>
                      <th>Job Title</th>
                      <th>Campaign</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {leads.map((lead) => (
                      <tr key={lead.id}>
                        <td className="campaign-name">{lead.email}</td>
                        <td>{lead.cleanedFirstName || lead.firstName || "—"}</td>
                        <td>
                          {lead.cleanedCompanyName || lead.companyName || "—"}
                        </td>
                        <td className="truncate-cell">{lead.jobTitle || "—"}</td>
                        <td>
                          <Link
                            href={`/campaigns/${lead.campaignId}`}
                            className="campaign-row-link"
                          >
                            {lead.campaign.name}
                          </Link>
                        </td>
                        <td>
                          {lead.qualification?.finalQualified ? (
                            <span className="status-badge completed">
                              Qualified
                            </span>
                          ) : lead.qualification?.rejectionReason ? (
                            <span className="status-badge warning">
                              {lead.qualification.rejectionReason}
                            </span>
                          ) : (
                            <span className="status-badge draft">Pending</span>
                          )}
                        </td>
                        <td>
                          <Link
                            href={`/campaigns/${lead.campaignId}?tab=leads`}
                            className="icon-link-btn"
                            title="View in campaign"
                          >
                            <ExternalLink size={15} />
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pagination-bar">
                <span>
                  Showing {(page - 1) * 50 + 1}–{Math.min(page * 50, total)} of{" "}
                  {total.toLocaleString()}
                </span>
                <div className="pagination-controls">
                  <button
                    type="button"
                    className="page-btn"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="page-indicator">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="page-btn"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
