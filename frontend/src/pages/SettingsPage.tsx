import { useCallback, useState } from "react";
import { AccountSection } from "../components/settings/AccountSection";
import { StorageSection } from "../components/settings/StorageSection";
import { ExportSection } from "../components/settings/ExportSection";
import { DevicesSection } from "../components/settings/DevicesSection";
import { DangerZone } from "../components/settings/DangerZone";
import { SecurityActivitySection } from "../components/settings/SecurityActivitySection";
import { SystemDiagnosticsSection } from "../components/settings/SystemDiagnosticsSection";

export default function SettingsPage() {
  // Sections that change account state tell the page to re-read it.
  const [, setRevision] = useState(0);
  const onChanged = useCallback(() => setRevision((r) => r + 1), []);

  return (
    <main className="page stack">
      <h1>Settings</h1>
      <AccountSection onChanged={onChanged} />
      <StorageSection />
      <ExportSection />
      <DevicesSection />
      <SecurityActivitySection />
      <SystemDiagnosticsSection />
      <DangerZone />
    </main>
  );
}
