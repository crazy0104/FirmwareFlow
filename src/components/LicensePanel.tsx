import licenseText from "../../LICENSE?raw";

export function LicensePanel() {
  return (
    <main className="license-page">
      <header className="license-heading">
        <div>
          <span>LEGAL</span>
          <h1>License</h1>
          <p>Apache License 2.0 terms for FirmwareFlow.</p>
        </div>
      </header>
      <section className="license-document" aria-label="Apache License 2.0">
        <pre>{licenseText}</pre>
      </section>
    </main>
  );
}
