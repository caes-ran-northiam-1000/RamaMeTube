import { useState } from "react";
import { canvasApi } from "../../api/canvas";
import { Button } from "../common/Button";

export function ExportMenu({ videoId, title, onError }: { videoId: string; title: string; onError: (m: string) => void }) {
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    let url: string | null = null;
    try {
      const blob = await canvasApi.exportMarkdown(videoId);
      url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${title.replace(/[^\p{L}\p{N} _.-]/gu, "").trim() || "notes"}.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      onError("Could not export these notes.");
    } finally {
      if (url) URL.revokeObjectURL(url);
      setBusy(false);
    }
  }

  return (
    <Button variant="secondary" loading={busy} onClick={download}>
      Export as Markdown
    </Button>
  );
}
