import { useEffect, useState, useCallback } from "react";
import Sidebar from "@/components/sidebar";
import Header from "@/components/header";
import CampaignTable, { type CampaignSummary } from "@/components/campaignTable";

export default function CampaignsPage() {
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const loadCampaigns = useCallback(async () => {
    try {
      const res = await fetch("/api/campaigns");
      const data = await res.json();
      if (data.success) {
        setCampaigns(data.campaigns);
      }
    } catch (error) {
      console.error("Failed to fetch campaigns:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/campaigns")
      .then((res) => res.json())
      .then((data) => {
        if (active && data.success) {
          setCampaigns(data.campaigns);
        }
      })
      .catch((error) => console.error("Failed to fetch campaigns:", error))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete campaign "${name}" and all its leads?`)) return;
    try {
      const res = await fetch(`/api/campaigns/${id}`, { method: "DELETE" });
      if (res.ok) {
        await loadCampaigns();
      }
    } catch (error) {
      console.error("Delete campaign failed:", error);
    }
  };

  const filtered = campaigns.filter((c) => {
    const matchesSearch =
      !search.trim() ||
      c.name.toLowerCase().includes(search.trim().toLowerCase());
    const matchesStatus = statusFilter === "all" || c.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="main-content">
        <Header
          title="Campaigns"
          subtitle="Create, run, and review lead qualification campaigns."
        />

        <div className="filter-bar">
          <input
            type="text"
            className="filter-input"
            placeholder="Search campaigns..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          <select
            className="filter-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">Status: All</option>
            <option value="completed">Completed</option>
            <option value="processing">Processing</option>
            <option value="paused">Paused</option>
            <option value="prompts_ready">Ready</option>
            <option value="created">Draft</option>
            <option value="failed">Interrupted</option>
          </select>
        </div>

        <CampaignTable
          campaigns={filtered}
          loading={loading}
          showViewAll={false}
          onDelete={handleDelete}
        />
      </main>
    </div>
  );
}
