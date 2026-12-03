import Sidebar from "@/components/sidebar";
import Header from "@/components/header";

export default function HelpPage() {
  return (
    <div className="dashboard-layout">
      <Sidebar />

      <main className="main-content">
        <Header
          title="Help & Qualification Rules"
          subtitle="Reference guide for the lead qualification and cleaning pipeline."
        />

        <div className="settings-grid">
          <section className="campaign-section">
            <h2>1. Preprocessing Checks</h2>
            <ul className="info-list" style={{ marginTop: 14 }}>
              <li>
                <strong>Blank Email:</strong> Rows missing an email address are
                dropped.
              </li>
              <li>
                <strong>Malformed Email:</strong> Invalid email formats (e.g.{" "}
                <code>not-an-email</code>, <code>a@b</code>) are dropped.
              </li>
              <li>
                <strong>Duplicate Email:</strong> Case-insensitive duplicate
                emails within the CSV are removed.
              </li>
              <li>
                <strong>Parse Errors:</strong> Unparseable CSV rows are recorded
                without halting the remaining rows.
              </li>
            </ul>
          </section>

          <section className="campaign-section">
            <h2>2. AI Qualification Pipeline</h2>
            <ul className="info-list" style={{ marginTop: 14 }}>
              <li>
                <strong>Prompt Generation:</strong> Company-Fit and Title-Fit
                prompts are generated automatically from the uploaded ICP PDF
                and can be edited anytime.
              </li>
              <li>
                <strong>Company Fit:</strong> Evaluates company description,
                industry, employee count, products, and location against the ICP.
                Only Fit companies advance.
              </li>
              <li>
                <strong>Title Fit:</strong> Evaluates job titles of leads from
                Fit companies. Only Fit titles advance.
              </li>
            </ul>
          </section>

          <section className="campaign-section">
            <h2>3. Post-Fit Data Checks &amp; Cleaning</h2>
            <ul className="info-list" style={{ marginTop: 14 }}>
              <li>
                <strong>Personal Email Removal:</strong> Drops public mailbox
                domains (<code>gmail.com</code>, <code>yahoo.com</code>,{" "}
                <code>hotmail.com</code>, <code>outlook.com</code>, etc.) unless
                the company domain matches the provider.
              </li>
              <li>
                <strong>Email Domain Matching:</strong> Verifies email domain
                matches the company domain, allowing reasonable variations such
                as different TLDs (<code>pat@acme.io</code> for{" "}
                <code>acme.com</code>).
              </li>
              <li>
                <strong>First Name Cleaning:</strong> Removes prefixes (
                <code>Dr</code>, <code>Prof</code>, <code>Mr</code>,{" "}
                <code>Mrs</code>, <code>Ms</code>, <code>Miss</code>,{" "}
                <code>Sir</code>) and emojis/symbols. When a prefix or symbol is
                removed and multiple words remain, keeps only the first word.
              </li>
              <li>
                <strong>Company Name Cleaning:</strong> Strips legal suffixes (
                <code>Inc</code>, <code>LLC</code>, <code>Ltd</code>,{" "}
                <code>Pte Ltd</code>, <code>Co Ltd</code>, <code>LLP</code>) and
                extra taglines/headlines.
              </li>
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}
