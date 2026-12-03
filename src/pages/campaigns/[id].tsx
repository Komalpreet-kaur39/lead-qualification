import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/router";
import Link from "next/link";
import {
  ArrowLeft,
  Play,
  Pause,
  RotateCcw,
  Download,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Sparkles,
  Save,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
  FileText,
} from "lucide-react";
import Sidebar from "@/components/sidebar";
import Header from "@/components/header";
import { formatStatusBadgeClass } from "@/components/campaignTable";

interface CampaignDetail {
  id: string;
  name: string;
  icpText: string;
  companyPrompt: string | null;
  titlePrompt: string | null;
  status: string;
  currentStage: string;
  importedCount: number;
  blankEmailCount: number;
  invalidEmailCount: number;
  duplicateEmailCount: number;
  parseErrorCount: number;
  parseErrors: Array<{ row: number | null; code: string; message: string }> | null;
  remainingLeads: number;
  companiesScoredCount: number;
  titlesScoredCount: number;
  postFitCheckedCount: number;
  companyFitCount: number;
  companyNoFitCount: number;
  titleFitCount: number;
  titleNoFitCount: number;
  personalEmailDropCount: number;
  domainMismatchDropCount: number;
  finalQualifiedCount: number;
  lastError: string | null;
  createdAt: string;
}

interface LeadRow {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  fullName: string | null;
  cleanedFirstName: string | null;
  jobTitle: string | null;
  seniority: string | null;
  department: string | null;
  companyName: string | null;
  cleanedCompanyName: string | null;
  companyDomain: string | null;
  employeeCount: number | null;
  companySize: string | null;
  industry: string | null;
  companyWebsite: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  qualification: {
    companyFitStatus: string | null;
    companyFitReason: string | null;
    titleFitStatus: string | null;
    titleFitReason: string | null;
    personalEmailCheck: boolean | null;
    domainMatchCheck: boolean | null;
    postFitDetails: {
      emailDomain?: string | null;
      companyDomain?: string | null;
      personalEmailException?: boolean;
      domainMatchReason?: string;
      originalFirstName?: string;
      originalCompanyName?: string;
    } | null;
    finalQualified: boolean;
    rejectionReason: string | null;
  } | null;
}

type TabKey = "overview" | "prompts" | "leads";

function computeProgressPercent(c: CampaignDetail): number {
  if (c.status === "completed") return 100;
  if (c.remainingLeads === 0) return 0;

  const companyRatio = Math.min(1, c.companiesScoredCount / c.remainingLeads);
  const titleTarget = Math.max(1, c.companyFitCount);
  const titleRatio =
    c.companiesScoredCount >= c.remainingLeads
      ? Math.min(1, c.titlesScoredCount / titleTarget)
      : 0;
  const postTarget = Math.max(1, c.titleFitCount);
  const postRatio =
    c.companiesScoredCount >= c.remainingLeads &&
    c.titlesScoredCount >= c.companyFitCount
      ? Math.min(1, c.postFitCheckedCount / postTarget)
      : 0;

  const pct = 10 + companyRatio * 45 + titleRatio * 30 + postRatio * 15;
  return Math.min(99, Math.round(pct));
}

export default function CampaignDetailPage() {
  const router = useRouter();
  const campaignId = typeof router.query.id === "string" ? router.query.id : "";

  const [campaign, setCampaign] = useState<CampaignDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTab, setSelectedTab] = useState<TabKey | null>(null);

  const queryTab = router.query.tab;
  const activeTab: TabKey =
    selectedTab ??
    (queryTab === "overview" || queryTab === "prompts" || queryTab === "leads"
      ? queryTab
      : "overview");
  const setActiveTab = (tab: TabKey) => setSelectedTab(tab);

  // Prompts editor state
  const [companyPrompt, setCompanyPrompt] = useState("");
  const [titlePrompt, setTitlePrompt] = useState("");
  const [savingPrompts, setSavingPrompts] = useState(false);
  const [regeneratingPrompts, setRegeneratingPrompts] = useState(false);
  const [promptMessage, setPromptMessage] = useState<string | null>(null);

  // Batch runner state
  const [isRunning, setIsRunning] = useState(false);
  const [interruptedDetected, setInterruptedDetected] = useState(false);
  const [runnerError, setRunnerError] = useState<string | null>(null);
  const isRunningRef = useRef(false);
  const pauseRequestedRef = useRef(false);

  // Leads table state
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [totalLeads, setTotalLeads] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [companyFitFilter, setCompanyFitFilter] = useState("all");
  const [titleFitFilter, setTitleFitFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedLead, setSelectedLead] = useState<LeadRow | null>(null);

  const fetchCampaign = useCallback(async () => {
    if (!campaignId) return null;
    const res = await fetch(`/api/campaigns/${campaignId}`);
    const data = await res.json();
    if (data.success && data.campaign) {
      setCampaign(data.campaign);
      setCompanyPrompt((prev) =>
        prev === "" ? data.campaign.companyPrompt ?? "" : prev
      );
      setTitlePrompt((prev) =>
        prev === "" ? data.campaign.titlePrompt ?? "" : prev
      );
      return data.campaign as CampaignDetail;
    }
    return null;
  }, [campaignId]);

  useEffect(() => {
    if (!campaignId) return;
    let active = true;
    fetch(`/api/campaigns/${campaignId}`)
      .then((res) => res.json())
      .then((data) => {
        if (!active || !data.success || !data.campaign) return;
        const c = data.campaign as CampaignDetail;
        setCampaign(c);
        setCompanyPrompt(c.companyPrompt ?? "");
        setTitlePrompt(c.titlePrompt ?? "");
        if (c.status === "processing" && !isRunningRef.current) {
          setInterruptedDetected(true);
        }
      })
      .catch((error) => console.error("Failed to fetch campaign:", error))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [campaignId]);

  const fetchLeads = useCallback(async () => {
    if (!campaignId) return;
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "50",
        companyFit: companyFitFilter,
        titleFit: titleFitFilter,
        status: statusFilter,
        search: searchQuery,
      });
      const res = await fetch(`/api/campaigns/${campaignId}/leads?${params}`);
      const data = await res.json();
      if (data.success) {
        setLeads(data.leads);
        setTotalLeads(data.total);
        setTotalPages(data.totalPages);
      }
    } catch (error) {
      console.error("Failed to fetch leads:", error);
    } finally {
      setLeadsLoading(false);
    }
  }, [campaignId, page, companyFitFilter, titleFitFilter, statusFilter, searchQuery]);

  useEffect(() => {
    if (activeTab !== "leads" || !campaignId) return;
    let active = true;
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "50",
      companyFit: companyFitFilter,
      titleFit: titleFitFilter,
      status: statusFilter,
      search: searchQuery,
    });
    fetch(`/api/campaigns/${campaignId}/leads?${params}`)
      .then((res) => res.json())
      .then((data) => {
        if (active && data.success) {
          setLeads(data.leads);
          setTotalLeads(data.total);
          setTotalPages(data.totalPages);
        }
      })
      .catch((error) => console.error("Failed to fetch leads:", error))
      .finally(() => {
        if (active) setLeadsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    activeTab,
    campaignId,
    page,
    companyFitFilter,
    titleFitFilter,
    statusFilter,
    searchQuery,
  ]);

  // Stop background loop cleanly if user navigates away
  useEffect(() => {
    return () => {
      pauseRequestedRef.current = true;
    };
  }, []);

  const runBatchLoop = async () => {
    if (!campaignId || isRunningRef.current) return;
    isRunningRef.current = true;
    pauseRequestedRef.current = false;
    setIsRunning(true);
    setInterruptedDetected(false);
    setRunnerError(null);

    try {
      while (!pauseRequestedRef.current) {
        const res = await fetch(`/api/campaigns/${campaignId}/process-batch`, {
          method: "POST",
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
          throw new Error(data.message || "Batch processing failed.");
        }

        if (data.campaign) {
          setCampaign(data.campaign);
        }

        if (data.done || data.paused) {
          break;
        }
      }
    } catch (error) {
      setRunnerError(
        error instanceof Error ? error.message : "Processing interrupted."
      );
      await fetchCampaign();
    } finally {
      isRunningRef.current = false;
      setIsRunning(false);
      if (activeTab === "leads") {
        fetchLeads();
      }
    }
  };

  const handleStartQualification = async (resetResults = false) => {
    if (!campaignId) return;
    if (
      resetResults &&
      !confirm(
        "Re-running will clear existing AI fit scores and re-score all leads using the current prompts. Continue?"
      )
    ) {
      return;
    }

    try {
      setRunnerError(null);
      const res = await fetch(`/api/campaigns/${campaignId}/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resetResults }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Unable to start qualification.");
      }
      setCampaign(data.campaign);
      await runBatchLoop();
    } catch (error) {
      setRunnerError(
        error instanceof Error ? error.message : "Failed to start qualification."
      );
    }
  };

  const handlePauseQualification = async () => {
    if (!campaignId) return;
    pauseRequestedRef.current = true;
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/pause`, {
        method: "POST",
      });
      const data = await res.json();
      if (data.success && data.campaign) {
        setCampaign(data.campaign);
      }
    } catch (error) {
      console.error("Failed to pause:", error);
    }
  };

  const handleSavePrompts = async (): Promise<boolean> => {
    if (!campaignId) return false;
    try {
      setSavingPrompts(true);
      setPromptMessage(null);
      const res = await fetch("/api/save-prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          campaignId,
          companyPrompt,
          titlePrompt,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to save prompts.");
      }
      setPromptMessage("Prompts saved successfully.");
      await fetchCampaign();
      return true;
    } catch (error) {
      setPromptMessage(
        error instanceof Error ? error.message : "Failed to save prompts."
      );
      return false;
    } finally {
      setSavingPrompts(false);
    }
  };

  const handleRegeneratePrompts = async () => {
    if (!campaignId) return;
    try {
      setRegeneratingPrompts(true);
      setPromptMessage(null);
      const res = await fetch("/api/generate-prompts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || "Failed to regenerate prompts.");
      }
      setCompanyPrompt(data.companyPrompt);
      setTitlePrompt(data.titlePrompt);
      setPromptMessage("New prompts generated from ICP and saved.");
      await fetchCampaign();
    } catch (error) {
      setPromptMessage(
        error instanceof Error ? error.message : "Prompt regeneration failed."
      );
    } finally {
      setRegeneratingPrompts(false);
    }
  };

  if (loading) {
    return (
      <div className="dashboard-layout">
        <Sidebar />
        <main className="main-content">
          <div className="empty-state">Loading campaign details...</div>
        </main>
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="dashboard-layout">
        <Sidebar />
        <main className="main-content">
          <div className="empty-state">
            <p>Campaign not found.</p>
            <Link href="/campaigns" className="primary-button">
              Back to Campaigns
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const progressPercent = computeProgressPercent(campaign);
  const showProgressCard =
    isRunning ||
    campaign.status === "processing" ||
    campaign.status === "paused" ||
    campaign.status === "failed" ||
    campaign.status === "prompts_ready" ||
    campaign.status === "created";

  const stepState = (stepIndex: number): "done" | "active" | "pending" => {
    if (campaign.status === "completed") return "done";
    // Steps: 0=Import, 1=Clean, 2=Company Fit, 3=Title Fit, 4=Finalize
    if (stepIndex <= 1) return "done";
    if (stepIndex === 2) {
      if (
        campaign.remainingLeads > 0 &&
        campaign.companiesScoredCount >= campaign.remainingLeads
      ) {
        return "done";
      }
      if (campaign.status === "processing" || campaign.companiesScoredCount > 0) {
        return "active";
      }
      return "pending";
    }
    if (stepIndex === 3) {
      const companiesDone =
        campaign.remainingLeads > 0 &&
        campaign.companiesScoredCount >= campaign.remainingLeads;
      if (!companiesDone) return "pending";
      if (campaign.titlesScoredCount >= campaign.companyFitCount) return "done";
      return "active";
    }
    if (stepIndex === 4) {
      const companiesDone =
        campaign.remainingLeads > 0 &&
        campaign.companiesScoredCount >= campaign.remainingLeads;
      const titlesDone =
        companiesDone && campaign.titlesScoredCount >= campaign.companyFitCount;
      if (!titlesDone) return "pending";
      return "active";
    }
    return "pending";
  };

  const hasPrompts = Boolean(
    campaign.companyPrompt?.trim() && campaign.titlePrompt?.trim()
  );

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="main-content">
        <div className="campaign-breadcrumb">
          <Link href="/campaigns" className="back-link">
            <ArrowLeft size={16} />
            Back to Campaigns
          </Link>
        </div>

        <Header
          title={campaign.name}
          subtitle={`Created ${new Date(campaign.createdAt).toLocaleDateString(
            "en-US",
            { month: "short", day: "numeric", year: "numeric" }
          )} · ${campaign.remainingLeads.toLocaleString()} valid leads after cleaning`}
          action={
            <div className="header-btn-group">
              <span
                className={`status-badge ${formatStatusBadgeClass(campaign.status)}`}
              >
                {campaign.status === "prompts_ready"
                  ? "Ready to Run"
                  : campaign.status === "failed"
                    ? "Interrupted"
                    : campaign.status.charAt(0).toUpperCase() +
                      campaign.status.slice(1)}
              </span>

              {isRunning ? (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={handlePauseQualification}
                >
                  <Pause size={16} />
                  Pause
                </button>
              ) : campaign.status === "paused" ||
                campaign.status === "failed" ||
                interruptedDetected ? (
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => handleStartQualification(false)}
                >
                  <Play size={16} />
                  Resume Qualification
                </button>
              ) : campaign.status === "completed" ? (
                <>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => handleStartQualification(true)}
                  >
                    <RotateCcw size={16} />
                    Re-run
                  </button>
                  <a
                    href={`/api/campaigns/${campaign.id}/export`}
                    className="primary-button"
                  >
                    <Download size={16} />
                    Export CSV
                  </a>
                </>
              ) : (
                <button
                  type="button"
                  className="primary-button"
                  disabled={!hasPrompts}
                  onClick={() => handleStartQualification(false)}
                >
                  <Play size={16} />
                  Start Qualification
                </button>
              )}
            </div>
          }
        />

        {interruptedDetected && !isRunning && (
          <div className="alert-banner warning">
            <AlertTriangle size={18} />
            <div>
              <strong>Interrupted job detected:</strong> Qualification stopped
              partway through. Progress up to the last completed batch is saved in
              the database. Click <strong>Resume Qualification</strong> to
              continue without re-scoring completed leads.
            </div>
          </div>
        )}

        {(runnerError || campaign.lastError) && (
          <div className="alert-banner error">
            <XCircle size={18} />
            <div>
              <strong>Processing issue:</strong>{" "}
              {runnerError || campaign.lastError}. You can safely click{" "}
              <strong>Resume Qualification</strong> to continue from the last
              completed batch.
            </div>
          </div>
        )}

        {/* Progress Stepper Card (Wireframe Screen 3) */}
        {showProgressCard && (
          <section className="progress-card">
            <div className="stepper">
              {["Import", "Clean", "Company Fit", "Title Fit", "Finalize"].map(
                (label, idx) => {
                  const state = stepState(idx);
                  return (
                    <div key={label} className={`step-item ${state}`}>
                      <div className="step-circle">
                        {state === "done" ? (
                          <CheckCircle size={16} />
                        ) : state === "active" && isRunning ? (
                          <Loader2 size={16} className="spin" />
                        ) : (
                          idx + 1
                        )}
                      </div>
                      <span>{label}</span>
                    </div>
                  );
                }
              )}
            </div>

            <div className="progress-bar-row">
              <div className="progress-label-row">
                <span>
                  {isRunning
                    ? `Processing ${campaign.currentStage.replace("_", " ")}...`
                    : campaign.status === "paused"
                      ? "Job paused — ready to resume from last completed batch"
                      : hasPrompts
                        ? "Prompts ready — click Start Qualification to evaluate leads"
                        : "Generate AI prompts in the Prompts & ICP tab to begin"}
                </span>
                <strong>{progressPercent}%</strong>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <div className="mini-stats-grid">
              <div className="mini-stat">
                <span>Leads Imported</span>
                <strong>{campaign.importedCount.toLocaleString()}</strong>
              </div>
              <div className="mini-stat">
                <span>After Cleaning</span>
                <strong>{campaign.remainingLeads.toLocaleString()}</strong>
              </div>
              <div className="mini-stat">
                <span>Companies Scored</span>
                <strong>
                  {campaign.companiesScoredCount.toLocaleString()} /{" "}
                  {campaign.remainingLeads.toLocaleString()}
                </strong>
              </div>
              <div className="mini-stat">
                <span>Titles Scored</span>
                <strong>
                  {campaign.titlesScoredCount.toLocaleString()} /{" "}
                  {campaign.companyFitCount.toLocaleString()}
                </strong>
              </div>
            </div>
          </section>
        )}

        {/* Navigation Tabs */}
        <div className="tabs-bar">
          <button
            type="button"
            className={`tab-btn ${activeTab === "overview" ? "active" : ""}`}
            onClick={() => setActiveTab("overview")}
          >
            Overview
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "prompts" ? "active" : ""}`}
            onClick={() => setActiveTab("prompts")}
          >
            Prompts &amp; ICP
          </button>
          <button
            type="button"
            className={`tab-btn ${activeTab === "leads" ? "active" : ""}`}
            onClick={() => setActiveTab("leads")}
          >
            Leads ({campaign.remainingLeads.toLocaleString()})
          </button>
        </div>

        {/* Tab 1: Overview / Summary (Wireframe Screen 6) */}
        {activeTab === "overview" && (
          <div className="tab-panel">
            <div className="summary-cards-row">
              <div className="summary-stat-box">
                <span>Total Imported</span>
                <strong>{campaign.importedCount.toLocaleString()}</strong>
              </div>
              <div className="summary-stat-box">
                <span>After Cleaning</span>
                <strong>{campaign.remainingLeads.toLocaleString()}</strong>
              </div>
              <div className="summary-stat-box">
                <span>Company Fit</span>
                <strong className="text-green">
                  {campaign.companyFitCount.toLocaleString()}
                </strong>
              </div>
              <div className="summary-stat-box">
                <span>Title Fit</span>
                <strong className="text-green">
                  {campaign.titleFitCount.toLocaleString()}
                </strong>
              </div>
              <div className="summary-stat-box">
                <span>Dropped - Personal Email</span>
                <strong className="text-amber">
                  {campaign.personalEmailDropCount.toLocaleString()}
                </strong>
              </div>
              <div className="summary-stat-box">
                <span>Dropped - Domain Mismatch</span>
                <strong className="text-amber">
                  {campaign.domainMismatchDropCount.toLocaleString()}
                </strong>
              </div>
              <div className="summary-stat-box highlight">
                <span>Final Qualified Leads</span>
                <strong>{campaign.finalQualifiedCount.toLocaleString()}</strong>
              </div>
            </div>

            <section className="campaign-section">
              <div className="section-heading">
                <div>
                  <h2>Processing Breakdown</h2>
                  <p>
                    Complete funnel metrics across preprocessing, AI fit scoring,
                    and post-fit data checks.
                  </p>
                </div>
                {campaign.finalQualifiedCount > 0 && (
                  <a
                    href={`/api/campaigns/${campaign.id}/export`}
                    className="primary-button"
                  >
                    <Download size={16} />
                    Export Qualified CSV ({campaign.finalQualifiedCount})
                  </a>
                )}
              </div>

              <div className="breakdown-list">
                <div className="breakdown-row">
                  <span>Total imported leads</span>
                  <strong>{campaign.importedCount.toLocaleString()}</strong>
                </div>
                <div className="breakdown-row">
                  <span>Blank emails (dropped)</span>
                  <strong>{campaign.blankEmailCount.toLocaleString()}</strong>
                </div>
                <div className="breakdown-row">
                  <span>Malformed emails (dropped)</span>
                  <strong>{campaign.invalidEmailCount.toLocaleString()}</strong>
                </div>
                <div className="breakdown-row">
                  <span>Duplicate emails (dropped)</span>
                  <strong>
                    {campaign.duplicateEmailCount.toLocaleString()}
                  </strong>
                </div>
                <div className="breakdown-row">
                  <span>CSV parse warnings / errors recorded</span>
                  <strong>{campaign.parseErrorCount.toLocaleString()}</strong>
                </div>
                <div className="breakdown-row strong-row">
                  <span>Leads remaining after preprocessing</span>
                  <strong>{campaign.remainingLeads.toLocaleString()}</strong>
                </div>
                <div className="breakdown-row">
                  <span>Company fit / Company no fit</span>
                  <strong>
                    {campaign.companyFitCount.toLocaleString()} /{" "}
                    {campaign.companyNoFitCount.toLocaleString()}
                  </strong>
                </div>
                <div className="breakdown-row">
                  <span>Title fit / Title no fit</span>
                  <strong>
                    {campaign.titleFitCount.toLocaleString()} /{" "}
                    {campaign.titleNoFitCount.toLocaleString()}
                  </strong>
                </div>
                <div className="breakdown-row">
                  <span>Leads dropped due to personal email addresses</span>
                  <strong>
                    {campaign.personalEmailDropCount.toLocaleString()}
                  </strong>
                </div>
                <div className="breakdown-row">
                  <span>Leads dropped due to domain mismatches</span>
                  <strong>
                    {campaign.domainMismatchDropCount.toLocaleString()}
                  </strong>
                </div>
                <div className="breakdown-row total-row">
                  <span>Final qualified leads</span>
                  <strong>
                    {campaign.finalQualifiedCount.toLocaleString()}
                  </strong>
                </div>
              </div>

              {campaign.parseErrorCount > 0 && campaign.parseErrors && (
                <div className="parse-errors-box">
                  <h4>Recorded CSV Parse Errors ({campaign.parseErrorCount})</h4>
                  <ul>
                    {campaign.parseErrors.slice(0, 10).map((err, i) => (
                      <li key={i}>
                        Row {err.row ?? "?"}: {err.message} ({err.code})
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>
        )}

        {/* Tab 2: Prompts & ICP (Wireframe Screen 4) */}
        {activeTab === "prompts" && (
          <div className="tab-panel">
            <section className="campaign-section">
              <div className="section-heading">
                <div>
                  <h2>ICP Qualification Prompts</h2>
                  <p>
                    Auto-generated from your Ideal Customer Profile PDF. Edit
                    them as needed before running qualification.
                  </p>
                </div>

                <div className="header-btn-group">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={handleRegeneratePrompts}
                    disabled={regeneratingPrompts || isRunning}
                  >
                    <Sparkles size={16} />
                    {regeneratingPrompts
                      ? "Regenerating..."
                      : "Regenerate from ICP"}
                  </button>

                  <button
                    type="button"
                    className="secondary-button"
                    onClick={handleSavePrompts}
                    disabled={savingPrompts || isRunning}
                  >
                    <Save size={16} />
                    {savingPrompts ? "Saving..." : "Save Prompts"}
                  </button>

                  <button
                    type="button"
                    className="primary-button"
                    disabled={savingPrompts || isRunning || !companyPrompt.trim() || !titlePrompt.trim()}
                    onClick={async () => {
                      const saved = await handleSavePrompts();
                      if (saved) {
                        await handleStartQualification(
                          campaign.status === "completed"
                        );
                      }
                    }}
                  >
                    <Play size={16} />
                    {campaign.status === "completed"
                      ? "Save & Re-run"
                      : "Save & Run Qualification"}
                  </button>
                </div>
              </div>

              {promptMessage && (
                <div className="info-banner" style={{ marginBottom: 18 }}>
                  <span>{promptMessage}</span>
                </div>
              )}

              <div className="prompts-grid">
                <div className="prompt-card">
                  <h3>Company-Fit Prompt</h3>
                  <p>
                    Instructions used to classify whether a company matches the
                    ICP.
                  </p>
                  <textarea
                    className="prompt-textarea"
                    rows={14}
                    value={companyPrompt}
                    onChange={(e) => setCompanyPrompt(e.target.value)}
                    placeholder="Enter or generate the Company-Fit prompt..."
                  />
                </div>

                <div className="prompt-card">
                  <h3>Title-Fit Prompt</h3>
                  <p>
                    Instructions used to classify whether a lead&apos;s job title
                    matches target decision-makers.
                  </p>
                  <textarea
                    className="prompt-textarea"
                    rows={14}
                    value={titlePrompt}
                    onChange={(e) => setTitlePrompt(e.target.value)}
                    placeholder="Enter or generate the Title-Fit prompt..."
                  />
                </div>
              </div>

              <details className="icp-details">
                <summary>
                  <FileText size={16} />
                  View Extracted ICP PDF Text
                </summary>
                <pre className="icp-text-pre">{campaign.icpText}</pre>
              </details>
            </section>
          </div>
        )}

        {/* Tab 3: Leads Results Table (Wireframe Screen 5) */}
        {activeTab === "leads" && (
          <div className="tab-panel">
            <section className="campaign-section">
              <div className="leads-toolbar">
                <div className="leads-filters">
                  <select
                    className="filter-select"
                    value={companyFitFilter}
                    onChange={(e) => {
                      setPage(1);
                      setCompanyFitFilter(e.target.value);
                    }}
                  >
                    <option value="all">Company Fit: All</option>
                    <option value="fit">Company Fit: Fit</option>
                    <option value="no_fit">Company Fit: No Fit</option>
                  </select>

                  <select
                    className="filter-select"
                    value={titleFitFilter}
                    onChange={(e) => {
                      setPage(1);
                      setTitleFitFilter(e.target.value);
                    }}
                  >
                    <option value="all">Title Fit: All</option>
                    <option value="fit">Title Fit: Fit</option>
                    <option value="no_fit">Title Fit: No Fit</option>
                  </select>

                  <select
                    className="filter-select"
                    value={statusFilter}
                    onChange={(e) => {
                      setPage(1);
                      setStatusFilter(e.target.value);
                    }}
                  >
                    <option value="all">Status: All</option>
                    <option value="qualified">Qualified</option>
                    <option value="personal_email">
                      Dropped: Personal Email
                    </option>
                    <option value="domain_mismatch">
                      Dropped: Domain Mismatch
                    </option>
                    <option value="dropped">All Dropped / Not Qualified</option>
                  </select>

                  <div className="search-input-wrap">
                    <Search size={15} />
                    <input
                      type="text"
                      placeholder="Search email, name, company, title..."
                      value={searchQuery}
                      onChange={(e) => {
                        setPage(1);
                        setSearchQuery(e.target.value);
                      }}
                    />
                  </div>
                </div>

                <a
                  href={`/api/campaigns/${campaign.id}/export`}
                  className="primary-button"
                >
                  <Download size={16} />
                  Export CSV
                </a>
              </div>

              {leadsLoading ? (
                <div className="empty-state">Loading leads...</div>
              ) : leads.length === 0 ? (
                <div className="empty-state">
                  No leads match the selected filters.
                </div>
              ) : (
                <>
                  <div className="table-wrapper">
                    <table className="campaign-table clickable-rows">
                      <thead>
                        <tr>
                          <th>Email</th>
                          <th>First Name</th>
                          <th>Company</th>
                          <th>Job Title</th>
                          <th>Company Fit</th>
                          <th>Title Fit</th>
                          <th>Final Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {leads.map((lead) => {
                          const q = lead.qualification;
                          const displayFirst =
                            lead.cleanedFirstName || lead.firstName || "—";
                          const displayCompany =
                            lead.cleanedCompanyName || lead.companyName || "—";
                          const firstChanged =
                            lead.firstName &&
                            lead.cleanedFirstName &&
                            lead.firstName !== lead.cleanedFirstName;
                          const companyChanged =
                            lead.companyName &&
                            lead.cleanedCompanyName &&
                            lead.companyName !== lead.cleanedCompanyName;

                          return (
                            <tr
                              key={lead.id}
                              onClick={() => setSelectedLead(lead)}
                            >
                              <td className="campaign-name">{lead.email}</td>
                              <td>
                                <div>{displayFirst}</div>
                                {firstChanged && (
                                  <small className="cleaned-diff">
                                    was: {lead.firstName}
                                  </small>
                                )}
                              </td>
                              <td>
                                <div>{displayCompany}</div>
                                {companyChanged && (
                                  <small className="cleaned-diff">
                                    was: {lead.companyName}
                                  </small>
                                )}
                              </td>
                              <td className="truncate-cell">
                                {lead.jobTitle || "—"}
                              </td>
                              <td>
                                {q?.companyFitStatus ? (
                                  <span
                                    className={`fit-pill ${
                                      q.companyFitStatus === "fit"
                                        ? "fit"
                                        : "no-fit"
                                    }`}
                                  >
                                    {q.companyFitStatus === "fit"
                                      ? "Fit"
                                      : "No Fit"}
                                  </span>
                                ) : (
                                  <span className="fit-pill pending">
                                    Pending
                                  </span>
                                )}
                              </td>
                              <td>
                                {q?.titleFitStatus ? (
                                  <span
                                    className={`fit-pill ${
                                      q.titleFitStatus === "fit"
                                        ? "fit"
                                        : "no-fit"
                                    }`}
                                  >
                                    {q.titleFitStatus === "fit"
                                      ? "Fit"
                                      : "No Fit"}
                                  </span>
                                ) : q?.companyFitStatus === "no_fit" ? (
                                  <span className="fit-pill skipped">—</span>
                                ) : (
                                  <span className="fit-pill pending">
                                    Pending
                                  </span>
                                )}
                              </td>
                              <td>
                                {q?.finalQualified ? (
                                  <span className="status-badge completed">
                                    Qualified
                                  </span>
                                ) : q?.rejectionReason ? (
                                  <span className="status-badge warning">
                                    {q.rejectionReason}
                                  </span>
                                ) : (
                                  <span className="status-badge draft">
                                    Pending
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="pagination-bar">
                    <span>
                      Showing {(page - 1) * 50 + 1}–
                      {Math.min(page * 50, totalLeads)} of{" "}
                      {totalLeads.toLocaleString()}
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
                        onClick={() =>
                          setPage((p) => Math.min(totalPages, p + 1))
                        }
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        )}

        {/* Lead Detail Inspector Modal */}
        {selectedLead && (
          <div
            className="modal-backdrop"
            onClick={() => setSelectedLead(null)}
          >
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div>
                  <h3>
                    {selectedLead.fullName ||
                      selectedLead.cleanedFirstName ||
                      selectedLead.email}
                  </h3>
                  <p>
                    {selectedLead.jobTitle || "No title"} ·{" "}
                    {selectedLead.cleanedCompanyName ||
                      selectedLead.companyName ||
                      "No company"}
                  </p>
                </div>
                <button
                  type="button"
                  className="icon-link-btn"
                  onClick={() => setSelectedLead(null)}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="modal-body">
                <div className="detail-grid">
                  <div>
                    <label>Email</label>
                    <p>{selectedLead.email}</p>
                  </div>
                  <div>
                    <label>Company Domain</label>
                    <p>{selectedLead.companyDomain || "—"}</p>
                  </div>
                  <div>
                    <label>Industry</label>
                    <p>{selectedLead.industry || "—"}</p>
                  </div>
                  <div>
                    <label>Headcount / Size</label>
                    <p>
                      {selectedLead.employeeCount ?? "—"} (
                      {selectedLead.companySize || "—"})
                    </p>
                  </div>
                  <div>
                    <label>Location</label>
                    <p>
                      {[selectedLead.city, selectedLead.state, selectedLead.country]
                        .filter(Boolean)
                        .join(", ") || "—"}
                    </p>
                  </div>
                  <div>
                    <label>Name Cleaning</label>
                    <p>
                      First: {selectedLead.firstName || "—"} →{" "}
                      <strong>{selectedLead.cleanedFirstName || "—"}</strong>
                      <br />
                      Company: {selectedLead.companyName || "—"} →{" "}
                      <strong>{selectedLead.cleanedCompanyName || "—"}</strong>
                    </p>
                  </div>
                </div>

                {selectedLead.qualification && (
                  <div className="reason-cards">
                    <div className="reason-box">
                      <h4>
                        Company Fit:{" "}
                        {selectedLead.qualification.companyFitStatus === "fit"
                          ? "FIT"
                          : selectedLead.qualification.companyFitStatus ===
                              "no_fit"
                            ? "NO FIT"
                            : "PENDING"}
                      </h4>
                      <p>
                        {selectedLead.qualification.companyFitReason ||
                          "Not evaluated yet."}
                      </p>
                    </div>

                    <div className="reason-box">
                      <h4>
                        Title Fit:{" "}
                        {selectedLead.qualification.titleFitStatus === "fit"
                          ? "FIT"
                          : selectedLead.qualification.titleFitStatus ===
                              "no_fit"
                            ? "NO FIT"
                            : "SKIPPED / PENDING"}
                      </h4>
                      <p>
                        {selectedLead.qualification.titleFitReason ||
                          "Only evaluated when Company Fit passes."}
                      </p>
                    </div>

                    {selectedLead.qualification.postFitDetails && (
                      <div className="reason-box">
                        <h4>Post-Fit Data Checks</h4>
                        <p>
                          Personal Email Check:{" "}
                          <strong>
                            {selectedLead.qualification.personalEmailCheck
                              ? "Passed"
                              : "Dropped (Public mailbox)"}
                          </strong>
                          {selectedLead.qualification.postFitDetails
                            .personalEmailException && " (Company domain exception)"}
                          <br />
                          Domain Match Check:{" "}
                          <strong>
                            {selectedLead.qualification.domainMatchCheck
                              ? "Passed"
                              : "Dropped"}
                          </strong>{" "}
                          —{" "}
                          {
                            selectedLead.qualification.postFitDetails
                              .domainMatchReason
                          }
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
