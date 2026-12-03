import { useEffect, useState, useCallback } from "react";
import { FolderKanban, Users, CheckCircle, Target } from "lucide-react";

import Sidebar from "@/components/sidebar";
import Header from "@/components/header";
import StatCard from "@/components/statCard";
import CampaignTable, { type CampaignSummary } from "@/components/campaignTable";

interface DashboardStats {
  totalCampaigns: number;
  totalImported: number;
  totalRemaining: number;
  totalQualified: number;
  qualificationRate: number;
}

export default function Home() {
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<CampaignSummary[]>([]);
  const [stats, setStats] = useState<DashboardStats>({
    totalCampaigns: 0,
    totalImported: 0,
    totalRemaining: 0,
    totalQualified: 0,
    qualificationRate: 0,
  });

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/campaigns");
      const data = await res.json();
      if (data.success) {
        setCampaigns(data.campaigns);
        setStats(data.stats);
      }
    } catch (error) {
      console.error("Failed to fetch dashboard:", error);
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
          setStats(data.stats);
        }
      })
      .catch((error) => console.error("Failed to fetch dashboard:", error))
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
        await loadDashboard();
      }
    } catch (error) {
      console.error("Delete campaign failed:", error);
    }
  };

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="main-content">
        <Header />

        <section className="stats-grid">
          <StatCard
            title="Total Campaigns"
            value={stats.totalCampaigns.toLocaleString()}
            description="Campaigns created"
            icon={FolderKanban}
          />

          <StatCard
            title="Leads Imported"
            value={stats.totalImported.toLocaleString()}
            description="Across all campaigns"
            icon={Users}
          />

          <StatCard
            title="Qualified Leads"
            value={stats.totalQualified.toLocaleString()}
            description="Passed all qualification checks"
            icon={CheckCircle}
          />

          <StatCard
            title="Qualification Rate"
            value={`${stats.qualificationRate}%`}
            description="Qualified / imported"
            icon={Target}
          />
        </section>

        <CampaignTable
          campaigns={campaigns.slice(0, 10)}
          loading={loading}
          showViewAll={true}
          onDelete={handleDelete}
        />
      </main>
    </div>
  );
}
