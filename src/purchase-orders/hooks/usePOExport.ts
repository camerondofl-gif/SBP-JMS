import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

export interface POExportResult {
  path: string;
  isPdf: boolean;
}

export function usePOExport() {
  const [exporting, setExporting] = useState(false);
  const [exportResult, setExportResult] = useState<POExportResult | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  async function exportPO(poId: number): Promise<void> {
    setExporting(true);
    setExportResult(null);
    setExportError(null);

    try {
      // All template filling (including header XML) and PDF conversion run
      // Rust-side in a single command — no JS templating needed.
      const path = await invoke<string>('export_po_to_pdf', { poId });
      setExportResult({ path, isPdf: true });
    } catch (err) {
      // Word conversion failures surface as Err strings from Rust.
      // The .docx is already open as a fallback in that case.
      setExportError(String(err));
    } finally {
      setExporting(false);
    }
  }

  function clearExport() {
    setExportResult(null);
    setExportError(null);
  }

  return { exportPO, exporting, exportResult, exportError, clearExport };
}
