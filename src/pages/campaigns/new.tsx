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
import Papa from "papaparse";
import Sidebar from "@/components/sidebar";
import Header from "@/components/header";

type CsvRow = Record<string, string>;

interface ParseErrorInfo {
  row: number | null;
  code: string;
  message: string;
}

// Keep each request well under the ~4.5 MB serverless body limit.
const MAX_CHUNK_BYTES = 2 * 1024 * 1024;
const MAX_CHUNK_ROWS = 1500;
const MAX_PDF_BYTES = 4 * 1024 * 1024;
const MAX_REPORTED_PARSE_ERRORS = 100;

const encoder = new TextEncoder();

/** A 4xx response: retrying will not help. */
class ClientRequestError extends Error {}

/** POST JSON, retrying network failures and 5xx responses with backoff. */
async function postJson<T>(url: string, body: unknown, attempts = 3): Promise<T> {
  let lastError: Error = new Error("Request failed.");
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) return data as T;
      const message = data.message || `Request failed (${response.status}).`;
      if (response.status < 500) throw new ClientRequestError(message);
      lastError = new Error(message);
    } catch (error) {
      if (error instanceof ClientRequestError) throw error;
      lastError = error instanceof Error ? error : lastError; // network error
    }
    if (attempt < attempts) {
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  throw lastError;
}

function isNonEmptyRow(row: CsvRow): boolean {
  return Object.values(row).some((v) => (v ?? "").toString().trim() !== "");
}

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

    if (icpFile.size > MAX_PDF_BYTES) {
      setUploadError("The ICP PDF is too large (max 4 MB).");
      return;
    }

    let campaignId: string | null = null;

    try {
      setLoading(true);
      setUploadError(null);
      setStatusMessage("Reading ICP and creating campaign...");

      // 1. Create the campaign with the ICP (small request).
      const formData = new FormData();
      formData.append("campaignName", campaignName.trim());
      formData.append("pdf", icpFile);
      const createRes = await fetch("/api/campaigns/create", {
        method: "POST",
        body: formData,
      });
      const created = await createRes.json().catch(() => ({}));
      if (!createRes.ok || !created.campaignId) {
        throw new Error(created.message || "Could not create the campaign.");
      }
      const id: string = created.campaignId;
      campaignId = id;

      // 2. Stream-parse the CSV in the browser and upload it in bounded chunks.
      const totals = { imported: 0, blank: 0, invalid: 0, inserted: 0 };
      const parseErrors: ParseErrorInfo[] = [];
      let parseErrorCount = 0;
      let rowOffset = 0;

      const uploadBatch = async (batch: CsvRow[]) => {
        if (batch.length === 0) return;
        const result = await postJson<{
          blankEmailCount: number;
          invalidEmailCount: number;
          insertedCount: number;
        }>(`/api/campaigns/${id}/import-chunk`, { rows: batch });
        totals.blank += result.blankEmailCount;
        totals.invalid += result.invalidEmailCount;
        totals.inserted += result.insertedCount;
        setStatusMessage(
          `Importing leads... ${totals.imported.toLocaleString()} rows processed, ${totals.inserted.toLocaleString()} valid leads saved`
        );
      };

      const uploadRows = async (rows: CsvRow[]) => {
        let batch: CsvRow[] = [];
        let batchBytes = 2;
        for (const row of rows) {
          const rowBytes = encoder.encode(JSON.stringify(row)).length + 1;
          if (
            batch.length > 0 &&
            (batchBytes + rowBytes > MAX_CHUNK_BYTES || batch.length >= MAX_CHUNK_ROWS)
          ) {
            await uploadBatch(batch);
            batch = [];
            batchBytes = 2;
          }
          batch.push(row);
          batchBytes += rowBytes;
        }
        await uploadBatch(batch);
      };

      await new Promise<void>((resolve, reject) => {
        Papa.parse<CsvRow>(csvFile, {
          header: true,
          skipEmptyLines: true,
          transformHeader: (header) => header.replace(/^﻿/, "").trim(),
          chunkSize: 1024 * 1024,
          chunk: (results, parser) => {
            parser.pause();
            const rows = results.data.filter(isNonEmptyRow);
            for (const err of results.errors) {
              parseErrorCount++;
              if (parseErrors.length < MAX_REPORTED_PARSE_ERRORS) {
                parseErrors.push({
                  row: typeof err.row === "number" ? rowOffset + err.row + 1 : null,
                  code: err.code,
                  message: err.message,
                });
              }
            }
            rowOffset += results.data.length;
            totals.imported += rows.length;
            uploadRows(rows)
              .then(() => parser.resume())
              .catch((error) => {
                parser.abort();
                reject(error);
              });
          },
          complete: () => resolve(),
          error: (error) => reject(new Error(`Could not read the CSV: ${error.message}`)),
        });
      });

      if (totals.imported === 0) {
        throw new ClientRequestError("The CSV file contains no data rows.");
      }

      // 3. Finalize: record summary and generate prompts.
      setStatusMessage("Finalizing import and generating ICP qualification prompts...");
      await postJson(
        `/api/campaigns/${id}/import-complete`,
        {
          importedCount: totals.imported,
          blankEmailCount: totals.blank,
          invalidEmailCount: totals.invalid,
          parseErrorCount,
          parseErrors,
        },
        1
      );

      campaignId = null; // success: do not clean up
      await router.push(`/campaigns/${id}?tab=prompts`);
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : "Something went wrong."
      );
      setStatusMessage(null);
      // Best-effort cleanup of a partially imported campaign.
      if (campaignId) {
        fetch(`/api/campaigns/${campaignId}`, { method: "DELETE" }).catch(() => {});
      }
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
