import {
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/router";
import {
  ArrowLeft,
  FileSpreadsheet,
  FileText,
  X,
  CheckCircle,
  Loader2,
} from "lucide-react";
import Link from "next/link";
import Sidebar from "@/components/sidebar";
import Header from "@/components/header";

export default function NewCampaign() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [campaignName, setCampaignName] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [icpFile, setIcpFile] = useState<File | null>(null);
  const [dragTarget, setDragTarget] = useState<"csv" | "pdf" | null>(null);

  const [uploadError, setUploadError] = useState<string | null>(null);

  const validateAndSetFile = (file: File, type: "csv" | "pdf") => {
    setUploadError(null);
    if (type === "csv") {
      if (!file.name.toLowerCase().endsWith(".csv")) {
        setUploadError("Please upload a valid .csv file for leads.");
        return;
      }
      setCsvFile(file);
    } else {
      if (
        file.type !== "application/pdf" &&
        !file.name.toLowerCase().endsWith(".pdf")
      ) {
        setUploadError("Please upload a valid .pdf file for the ICP.");
        return;
      }
      setIcpFile(file);
    }
  };

  const handleFileChange = (
    event: ChangeEvent<HTMLInputElement>,
    type: "csv" | "pdf"
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    validateAndSetFile(file, type);
  };

  const handleDrop = (event: DragEvent<HTMLLabelElement>, type: "csv" | "pdf") => {
    event.preventDefault();
    setDragTarget(null);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      validateAndSetFile(file, type);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!campaignName.trim() || !csvFile || !icpFile) {
      setUploadError("Please complete the campaign name and upload both files.");
      return;
    }

    try {
      setLoading(true);
      setUploadError(null);
      setStatusMessage(
        "Uploading files, cleaning leads, and generating ICP qualification prompts..."
      );

      const formData = new FormData();
      formData.append("campaignName", campaignName.trim());
      formData.append("csv", csvFile);
      formData.append("pdf", icpFile);

      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const result = await response.json();

      if (!response.ok || !result.campaignId) {
        throw new Error(result.message || "Upload failed.");
      }

      await router.push(`/campaigns/${result.campaignId}?tab=prompts`);
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : "Something went wrong."
      );
      setStatusMessage(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="main-content">
        <Header
          title="Create Campaign"
          subtitle="Upload your leads CSV and Ideal Customer Profile PDF."
          action={<span />}
        />

        <div className="form-heading">
          <Link href="/campaigns" className="back-link">
            <ArrowLeft size={17} />
            Back to Campaigns
          </Link>
        </div>

        <form className="campaign-form" onSubmit={handleSubmit}>
          <div className="form-section">
            <h3>Campaign Name</h3>
            <p>Give your qualification campaign a descriptive name.</p>

            <label htmlFor="campaignName">Campaign Name *</label>
            <input
              id="campaignName"
              type="text"
              placeholder="e.g. Honeybadger - Tech Companies"
              value={campaignName}
              onChange={(event) => setCampaignName(event.target.value)}
              disabled={loading}
              required
            />
          </div>

          <div className="form-section">
            <h3>Upload Leads CSV</h3>
            <p>
              Import your prospect CSV. Blank, malformed, and duplicate emails
              are cleaned automatically during import.
            </p>

            <label
              className={`upload-box ${dragTarget === "csv" ? "dragging" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget("csv");
              }}
              onDragLeave={() => setDragTarget(null)}
              onDrop={(e) => handleDrop(e, "csv")}
            >
              <input
                type="file"
                accept=".csv,text/csv"
                hidden
                disabled={loading}
                onChange={(event) => handleFileChange(event, "csv")}
              />

              <FileSpreadsheet size={32} />
              <strong>
                {csvFile ? csvFile.name : "Drag and drop your CSV here, or click to choose file"}
              </strong>
              <span>
                {csvFile
                  ? `${(csvFile.size / 1024).toFixed(1)} KB`
                  : "Supports large CSV files (up to 50 MB / tens of thousands of rows)"}
              </span>
              <small>CSV format only</small>
            </label>

            {csvFile && !loading && (
              <button
                type="button"
                className="remove-file"
                onClick={() => setCsvFile(null)}
              >
                <X size={14} /> Remove CSV
              </button>
            )}
          </div>

          <div className="form-section">
            <h3>Upload ICP (PDF)</h3>
            <p>
              Upload the PDF describing your target companies and decision-makers.
            </p>

            <label
              className={`upload-box ${dragTarget === "pdf" ? "dragging" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget("pdf");
              }}
              onDragLeave={() => setDragTarget(null)}
              onDrop={(e) => handleDrop(e, "pdf")}
            >
              <input
                type="file"
                accept=".pdf,application/pdf"
                hidden
                disabled={loading}
                onChange={(event) => handleFileChange(event, "pdf")}
              />

              <FileText size={32} />
              <strong>
                {icpFile ? icpFile.name : "Drag and drop your ICP PDF here, or click to choose file"}
              </strong>
              <span>
                {icpFile
                  ? `${(icpFile.size / 1024).toFixed(1)} KB`
                  : "AI will automatically extract criteria to generate Company-Fit & Title-Fit prompts"}
              </span>
              <small>PDF format only</small>
            </label>

            {icpFile && !loading && (
              <button
                type="button"
                className="remove-file"
                onClick={() => setIcpFile(null)}
              >
                <X size={14} /> Remove PDF
              </button>
            )}
          </div>

          {uploadError && <p className="error-message">{uploadError}</p>}
          {statusMessage && (
            <div className="info-banner">
              <Loader2 size={18} className="spin" />
              <span>{statusMessage}</span>
            </div>
          )}

          <div className="form-footer">
            <button
              type="button"
              className="secondary-button"
              onClick={() => router.push("/campaigns")}
              disabled={loading}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="primary-button"
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader2 size={17} className="spin" />
                  Importing &amp; Generating Prompts...
                </>
              ) : (
                <>
                  <CheckCircle size={17} />
                  Create Campaign
                </>
              )}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
