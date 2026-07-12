import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';

export function useBudgetExport() {
  const [exporting, setExporting] = useState(false);
  const [exportPath, setExportPath] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  async function exportToExcel(jobId: number): Promise<void> {
    setExporting(true);
    setExportPath(null);
    setExportError(null);
    try {
      const path = await invoke<string>('export_budget_to_excel', { jobId });
      setExportPath(path);
    } catch (err) {
      setExportError(String(err));
    } finally {
      setExporting(false);
    }
  }

  function clearExport() {
    setExportPath(null);
    setExportError(null);
  }

  return { exportToExcel, exporting, exportPath, exportError, clearExport };
}
