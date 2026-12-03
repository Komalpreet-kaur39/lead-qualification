import Link from "next/link";
import { ArrowUpRight, Trash2, ExternalLink } from "lucide-react";

export interface CampaignSummary {
  id: string;
  name: string;
  status: string;
  currentStage: string;
  importedCount: number;
  remainingLeads: number;
  companiesScoredCount: number;
  titlesScoredCount: number;
  companyFitCount: number;
  titleFitCount: number;
  finalQualifiedCount: number;
  createdAt: string;
}

interface CampaignTableProps {
  campaigns: CampaignSummary[];
  loading?: boolean;
  showViewAll?: boolean;
  onDelete?: (id: string, name: string) => void;
}

const STATUS_LABELS: Record<string, string> = {
  created: "Draft",
  prompts_ready: "Ready",
  processing: "Processing",
  paused: "Paused",
  completed: "Completed",
  failed: "Interrupted",
};

export function formatStatusBadgeClass(status: string): string {
  switch (status) {
    case "completed":
      return "completed";
    case "processing":
      return "processing";
    case "paused":
    case "failed":
      return "warning";
    case "prompts_ready":
      return "ready";
    default:
      return "draft";
  }
}

export default function CampaignTable({
  campaigns,
  loading = false,
  showViewAll = true,
  onDelete,
}: CampaignTableProps) {
  return (
    <section className="campaign-section">
      <div className="section-heading">
        <div>
          <h2>{showViewAll ? "Recent Campaigns" : "All Campaigns"}</h2>
          <p>Track and manage your qualification campaigns.</p>
        </div>

        {showViewAll && (
          <Link href="/campaigns" className="view-all-button">
            View all <ArrowUpRight size={16} />
          </Link>
        )}
      </div>

      {loading ? (
        <div className="empty-state">Loading campaigns...</div>
      ) : campaigns.length === 0 ? (
        <div className="empty-state">
          <p>No campaigns yet. Upload a leads CSV and ICP PDF to get started.</p>
          <Link href="/campaigns/new" className="primary-button">
            Create First Campaign
          </Link>
        </div>
      ) : (
        <div className="table-wrapper">
          <table className="campaign-table">
            <thead>
              <tr>
                <th>Campaign Name</th>
                <th>Leads Imported</th>
                <th>After Cleaning</th>
                <th>Qualified</th>
                <th>Status</th>
                <th>Created</th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {campaigns.map((campaign) => (
                <tr key={campaign.id}>
                  <td className="campaign-name">
                    <Link
                      href={`/campaigns/${campaign.id}`}
                      className="campaign-row-link"
                    >
                      {campaign.name}
                    </Link>
                  </td>
                  <td>{campaign.importedCount.toLocaleString()}</td>
                  <td>{campaign.remainingLeads.toLocaleString()}</td>
                  <td>{campaign.finalQualifiedCount.toLocaleString()}</td>
                  <td>
                    <span
                      className={`status-badge ${formatStatusBadgeClass(campaign.status)}`}
                    >
                      {STATUS_LABELS[campaign.status] ?? campaign.status}
                    </span>
                  </td>
                  <td>
                    {new Date(campaign.createdAt).toLocaleDateString("en-US", {
                      month: "short",
                      day: "2-digit",
                      year: "numeric",
                    })}
                  </td>
                  <td>
                    <div className="row-actions">
                      <Link
                        href={`/campaigns/${campaign.id}`}
                        className="icon-link-btn"
                        title="Open campaign"
                      >
                        <ExternalLink size={16} />
                      </Link>
                      {onDelete && (
                        <button
                          type="button"
                          className="icon-link-btn danger"
                          title={`Delete ${campaign.name}`}
                          onClick={() => onDelete(campaign.id, campaign.name)}
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
