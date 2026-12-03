import { useState } from "react";
import { CheckCircle, XCircle, Cpu, Database } from "lucide-react";
import Sidebar from "@/components/sidebar";
import Header from "@/components/header";

export default function SettingsPage() {
  const [testing, setTesting] = useState(false);
  const [geminiResult, setGeminiResult] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  const handleTestGemini = async () => {
    try {
      setTesting(true);
      setGeminiResult(null);
      const res = await fetch("/api/test-gemini");
      const data = await res.json();
      setGeminiResult({
        success: Boolean(data.success),
        message: data.message || "Unknown response",
      });
    } catch {
      setGeminiResult({
        success: false,
        message: "Failed to reach /api/test-gemini",
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="main-content">
        <Header
          title="Settings"
          subtitle="Verify AI provider connectivity and pipeline configuration."
        />

        <div className="settings-grid">
          <section className="campaign-section">
            <div className="section-heading">
              <div>
                <h2>
                  <Cpu size={18} style={{ verticalAlign: "middle", marginRight: 8 }} />
                  Gemini AI Connection
                </h2>
                <p>
                  Used for ICP prompt generation, Company Fit, and Title Fit
                  evaluation.
                </p>
              </div>
            </div>

            <button
              type="button"
              className="primary-button"
              onClick={handleTestGemini}
              disabled={testing}
            >
              {testing ? "Testing Connection..." : "Test Gemini Connection"}
            </button>

            {geminiResult && (
              <div
                className={`alert-banner ${
                  geminiResult.success ? "success" : "error"
                }`}
                style={{ marginTop: 16 }}
              >
                {geminiResult.success ? (
                  <CheckCircle size={18} />
                ) : (
                  <XCircle size={18} />
                )}
                <span>{geminiResult.message}</span>
              </div>
            )}
          </section>

          <section className="campaign-section">
            <div className="section-heading">
              <div>
                <h2>
                  <Database size={18} style={{ verticalAlign: "middle", marginRight: 8 }} />
                  Scalability &amp; Batch Engine
                </h2>
                <p>How Roister processes large CSV datasets efficiently.</p>
              </div>
            </div>

            <ul className="info-list">
              <li>
                <strong>Chunked Ingestion:</strong> Leads are inserted into
                PostgreSQL (Neon) in batches of 1,000 records.
              </li>
              <li>
                <strong>Company &amp; Title Deduplication:</strong> Duplicate
                companies and identical titles within a campaign share AI
                evaluations to minimize latency and token cost.
              </li>
              <li>
                <strong>Resumable Batching:</strong> Every batch commits to the
                database immediately, supporting Pause, Resume, and Crash
                Recovery.
              </li>
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}
