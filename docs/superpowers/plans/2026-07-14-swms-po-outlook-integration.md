# SWMS / Purchase Order Outlook Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Auto-populate the Subcontractor SWMS list from issued Purchase Orders, add a "Send Purchase Order" Outlook action (with PDF attachment) that flips PO status to Issued, fix a spacing bug in the Subcontractor SWMS panel, and add checkbox-based bulk Request/Follow-up SWMS emails.

**Architecture:** All new behavior builds on existing patterns in this codebase: Rust `#[tauri::command]` functions in `src-tauri/src/commands/`, `mailto:`/`osascript` shell-outs to Outlook (already used by `open_swms_request_email`), and the existing `.docx` template fill + PDF conversion pipeline (`export.rs`). No new tables — only a startup-time idempotent backfill query and small Rust helper functions. Frontend changes follow existing hook + component conventions (`use*` hooks in `hooks/`, feature API modules in `api.ts`).

**Tech Stack:** Tauri 2 (Rust/rusqlite), React 18 + TypeScript, Vitest + @testing-library/react, `osascript` (AppleScript) for Outlook automation, existing docx/PDF template pipeline.

**Spec:** `docs/superpowers/specs/2026-07-14-swms-po-outlook-design.md`

---

## Task 1: Auto-add subcontractors to SWMS from issued POs

**Files:**
- Modify: `src-tauri/src/commands/swms.rs` (add helper)
- Modify: `src-tauri/src/commands/purchase_orders.rs` (call helper from create/update)
- Modify: `src-tauri/src/db/connection.rs` (one-time backfill for already-issued POs)

### Step 1: Add the dedupe-and-insert helper in `swms.rs`

Add this function near the "Subcontractor SWMS" section of `src-tauri/src/commands/swms.rs` (after `delete_subcontractor_swms`, before the "Review checklist template" section, i.e. after line 483):

```rust
/// Ensure a `subcontractor_swms` row exists for this job+supplier (used when a
/// PO is issued to a supplier). No-op if one already exists — either added
/// manually or from an earlier PO to the same supplier on this job.
pub(crate) fn ensure_subcontractor_swms_for_supplier(
    conn: &Connection,
    job_id: i64,
    supplier_id: i64,
) -> rusqlite::Result<()> {
    let exists: i64 = conn.query_row(
        "SELECT COUNT(*) FROM subcontractor_swms WHERE job_id = ?1 AND supplier_id = ?2",
        params![job_id, supplier_id],
        |row| row.get(0),
    )?;
    if exists == 0 {
        conn.execute(
            "INSERT INTO subcontractor_swms (job_id, supplier_id, status) VALUES (?1, ?2, 'requested')",
            params![job_id, supplier_id],
        )?;
    }
    Ok(())
}
```

- [ ] Add the function as shown above.

### Step 2: Call the helper from `create_purchase_order` and `update_purchase_order`

In `src-tauri/src/commands/purchase_orders.rs`, the two commands currently end with `fetch_po_by_id(conn, id)`. Change both to check the resulting status and call the new helper when it's `"issued"`.

Replace the body of `create_purchase_order` (lines 124-153):

```rust
#[tauri::command]
pub fn create_purchase_order(po: NewPurchaseOrder) -> Result<PurchaseOrder, String> {
    with_db(|conn| {
        let job_number: String = conn.query_row(
            "SELECT job_number FROM jobs WHERE id = ?1",
            params![po.job_id],
            |row| row.get(0),
        )?;
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM purchase_orders WHERE job_id = ?1",
            params![po.job_id],
            |row| row.get(0),
        )?;
        let job_num = job_number.trim_start_matches(|c: char| c == 'J' || c == 'j');
        let po_number = format!("PO{}-{:03}", job_num, count + 1);
        conn.execute(
            "INSERT INTO purchase_orders (job_id, supplier_id, po_number, status, issued_date, notes, supplier_invoice_ref) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                po.job_id,
                po.supplier_id,
                po_number,
                po.status,
                po.issued_date,
                po.notes,
                po.supplier_invoice_ref,
            ],
        )?;
        let id = conn.last_insert_rowid();
        if po.status == "issued" {
            if let Some(supplier_id) = po.supplier_id {
                crate::commands::swms::ensure_subcontractor_swms_for_supplier(
                    conn, po.job_id, supplier_id,
                )?;
            }
        }
        fetch_po_by_id(conn, id)
    })
}
```

Replace the body of `update_purchase_order` (lines 155-172):

```rust
#[tauri::command]
pub fn update_purchase_order(id: i64, po: NewPurchaseOrder) -> Result<PurchaseOrder, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE purchase_orders SET job_id = ?1, supplier_id = ?2, status = ?3, issued_date = ?4, notes = ?5, supplier_invoice_ref = ?6, updated_at = datetime('now') WHERE id = ?7",
            params![
                po.job_id,
                po.supplier_id,
                po.status,
                po.issued_date,
                po.notes,
                po.supplier_invoice_ref,
                id,
            ],
        )?;
        if po.status == "issued" {
            if let Some(supplier_id) = po.supplier_id {
                crate::commands::swms::ensure_subcontractor_swms_for_supplier(
                    conn, po.job_id, supplier_id,
                )?;
            }
        }
        fetch_po_by_id(conn, id)
    })
}
```

- [ ] Apply both replacements.

### Step 3: Add a Rust unit test for the helper

Add this test to the `#[cfg(test)] mod tests` block at the bottom of `src-tauri/src/commands/swms.rs` (after the existing `resolve_job_folder_matches_by_job_number` test):

```rust
    #[test]
    fn ensure_subcontractor_swms_for_supplier_is_idempotent() {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE jobs (id INTEGER PRIMARY KEY);
             CREATE TABLE suppliers (id INTEGER PRIMARY KEY);
             CREATE TABLE subcontractor_swms (
                id INTEGER PRIMARY KEY,
                job_id INTEGER NOT NULL,
                supplier_id INTEGER,
                subcontractor_name TEXT,
                status TEXT NOT NULL DEFAULT 'requested',
                requested_date TEXT,
                received_date TEXT,
                file_path TEXT,
                review_outcome TEXT,
                reviewed_by TEXT,
                review_date TEXT,
                notes TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
             );",
        )
        .unwrap();
        conn.execute("INSERT INTO jobs (id) VALUES (1)", []).unwrap();
        conn.execute("INSERT INTO suppliers (id) VALUES (10)", []).unwrap();

        ensure_subcontractor_swms_for_supplier(&conn, 1, 10).unwrap();
        ensure_subcontractor_swms_for_supplier(&conn, 1, 10).unwrap();

        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM subcontractor_swms", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 1, "second call must not insert a duplicate row");
    }
```

- [ ] Add the test.
- [ ] Run: `cd src-tauri && cargo test ensure_subcontractor_swms_for_supplier -- --nocapture`
  Expected: PASS (1 passed).

### Step 4: One-time backfill for already-issued POs

In `src-tauri/src/db/connection.rs`, add an idempotent backfill query right after `seed_swms_defaults(&conn)?;` (line 120), before `*DB.lock().unwrap() = Some(conn);`:

```rust
    // Backfill: any PO issued before this feature shipped won't have triggered
    // ensure_subcontractor_swms_for_supplier, so catch it here on every launch.
    // The NOT EXISTS guard makes this a no-op once a row exists, same as the
    // runtime helper, so it's safe to run unconditionally on every startup.
    conn.execute(
        "INSERT INTO subcontractor_swms (job_id, supplier_id, status)
         SELECT DISTINCT po.job_id, po.supplier_id, 'requested'
         FROM purchase_orders po
         WHERE po.status = 'issued'
           AND po.supplier_id IS NOT NULL
           AND NOT EXISTS (
             SELECT 1 FROM subcontractor_swms ss
             WHERE ss.job_id = po.job_id AND ss.supplier_id = po.supplier_id
           )",
        [],
    )?;
```

- [ ] Add the backfill query.
- [ ] Run: `cd src-tauri && cargo build`
  Expected: builds with no errors.

### Step 5: Commit

```bash
git add src-tauri/src/commands/swms.rs src-tauri/src/commands/purchase_orders.rs src-tauri/src/db/connection.rs
git commit -m "feat: auto-add subcontractors to SWMS list when a PO is issued"
```

- [ ] Commit.

---

## Task 2: Send Purchase Order via Outlook (with PDF attachment)

**Files:**
- Modify: `src-tauri/src/commands/export.rs` (silent PDF conversion variant + new `send_po_email` command)
- Modify: `src-tauri/src/lib.rs` (register the new command)
- Modify: `src/purchase-orders/api.ts` (add `sendEmail`)
- Create: `src/purchase-orders/hooks/usePOSend.ts`
- Modify: `src/purchase-orders/components/PODetailPage.tsx` (button + icon + wiring)
- Modify: `src/styles.css` (`.btn-success` variant)
- Modify: `docs/MCP.md` (exclusion note)

### Step 1: Refactor `convert_docx_in_dir` to support a silent (no-open) mode

In `src-tauri/src/commands/export.rs`, replace the existing `convert_docx_in_dir` function (lines 293-325) with:

```rust
/// Write filled `.docx` bytes into `out_dir`, convert to PDF via LibreOffice,
/// and return the PDF path. If `open_result` is true, opens the PDF (or the
/// `.docx` as a fallback on conversion failure) — used by user-facing exports.
/// Email attachment flows pass `false` since the file is meant for Outlook,
/// not a Finder preview window.
pub fn convert_docx_in_dir(
    filled_bytes: Vec<u8>,
    out_dir: &std::path::Path,
    file_stem: &str,
) -> Result<String, String> {
    convert_docx_in_dir_opt(filled_bytes, out_dir, file_stem, true)
}

fn convert_docx_in_dir_opt(
    filled_bytes: Vec<u8>,
    out_dir: &std::path::Path,
    file_stem: &str,
    open_result: bool,
) -> Result<String, String> {
    let docx_path = out_dir.join(format!("{}.docx", file_stem));
    let pdf_path = out_dir.join(format!("{}.pdf", file_stem));

    std::fs::write(&docx_path, &filled_bytes)
        .map_err(|e| format!("Failed to write docx: {}", e))?;

    match convert_via_soffice(&docx_path, out_dir, &pdf_path) {
        Ok(()) => {
            std::fs::remove_file(&docx_path).ok();
            if open_result {
                std::process::Command::new("open")
                    .arg(&pdf_path)
                    .spawn()
                    .ok();
            }
            Ok(pdf_path.to_string_lossy().into_owned())
        }
        Err(reason) => {
            if open_result {
                std::process::Command::new("open")
                    .arg(&docx_path)
                    .spawn()
                    .ok();
            }
            Err(format!(
                "PDF conversion failed ({}). Opened {} — use File → Save as PDF.",
                reason,
                docx_path.to_string_lossy()
            ))
        }
    }
}
```

- [ ] Apply the replacement.
- [ ] Run: `cd src-tauri && cargo build`
  Expected: builds with no errors (existing callers of `convert_docx_in_dir` are unaffected — same signature).

### Step 2: Add `escape_applescript_string` and `send_po_email`

Add these to `src-tauri/src/commands/export.rs`, right after `convert_docx_bytes_to_pdf` (after line 288, before the `// ---- SWMS export ----` section):

```rust
/// Escape a value for embedding in a double-quoted AppleScript string literal.
/// AppleScript only recognises `\"` and `\\` as escapes; literal newlines
/// inside the quotes are fine and are how multi-line email bodies are built.
fn escape_applescript_string(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}

/// Fill the PO template, convert to PDF in the system temp dir (not opened —
/// it's for the email attachment, not a Finder preview), then drive Outlook
/// via AppleScript to create a message with the PDF attached and display it
/// (not send) for the user to review. Requires the supplier to have an email
/// on file.
#[tauri::command]
pub fn send_po_email(po_id: i64, app: tauri::AppHandle) -> Result<(), String> {
    let data = get_po_export_data(po_id)?;
    if data.contact_email.is_empty() {
        return Err("This supplier has no email address on file.".to_string());
    }

    let template_bytes =
        get_template_bytes(app, "SBP Purchase Order Template.docx".to_string())?;
    let filled = fill_docx_template(template_bytes, &data)?;

    let numeric = data.po_number.trim_start_matches(|c: char| !c.is_ascii_digit());
    let numeric = if numeric.is_empty() { data.po_number.as_str() } else { numeric };
    let file_stem = if data.supplier_name.is_empty() {
        format!("PO{}", numeric)
    } else {
        format!("PO{} - {}", numeric, data.supplier_name)
    };
    let pdf_path =
        convert_docx_in_dir_opt(filled, &std::env::temp_dir(), &file_stem, false)?;

    let subject = format!("{} - {} Purchase Order {}", data.job_number, data.job_name, data.po_number);
    let greeting = if data.contact_name.is_empty() {
        "Hi,".to_string()
    } else {
        format!("Hi {},", data.contact_name)
    };
    let body = format!(
        "{}\n\nPlease find attached Purchase Order {} for {} ({}).\n\nCould you please issue your Safe Work Method Statement (SWMS) for this scope of works at your earliest convenience.\n\nThanks,",
        greeting, data.po_number, data.job_name, data.job_number
    );

    let script = format!(
        "tell application \"Microsoft Outlook\"\n\
         \tset newMessage to make new outgoing message with properties {{subject:\"{subject}\", plain text content:\"{body}\"}}\n\
         \ttell newMessage\n\
         \t\tmake new recipient at end of to recipients with properties {{email address:{{address:\"{email}\"}}}}\n\
         \t\tmake new attachment at end of attachments with properties {{file:(POSIX file \"{path}\")}}\n\
         \tend tell\n\
         \topen newMessage\n\
         end tell",
        subject = escape_applescript_string(&subject),
        body = escape_applescript_string(&body),
        email = escape_applescript_string(&data.contact_email),
        path = pdf_path,
    );

    let output = std::process::Command::new("osascript")
        .args(["-e", &script])
        .output()
        .map_err(|e| format!("Failed to launch Outlook automation: {}", e))?;
    if !output.status.success() {
        return Err(format!(
            "Outlook automation failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    Ok(())
}
```

- [ ] Add both functions.
- [ ] Add a unit test for the escaping helper, in the existing `#[cfg(test)] mod tests` block at the bottom of `export.rs`:

```rust
    #[test]
    fn applescript_escaping_handles_quotes_and_backslashes() {
        assert_eq!(escape_applescript_string(r#"Say "hi""#), r#"Say \"hi\""#);
        assert_eq!(escape_applescript_string(r"C:\path"), r"C:\\path");
    }
```

- [ ] Run: `cd src-tauri && cargo test applescript_escaping -- --nocapture`
  Expected: PASS.

### Step 3: Register the command in `lib.rs`

In `src-tauri/src/lib.rs`, add `commands::export::send_po_email,` right after `commands::export::export_po_to_pdf,` (line 91):

```rust
            commands::export::export_po_to_pdf,
            commands::export::send_po_email,
            commands::export::save_programme_export,
```

- [ ] Add the registration.
- [ ] Run: `cd src-tauri && cargo build`
  Expected: builds with no errors.

### Step 4: Manual verification note (cannot be unit tested)

AppleScript's exact Outlook scripting dictionary property names (`plain text content`, `to recipients`, `attachments`) can vary across Outlook for Mac versions/builds. This step cannot be verified by an automated test — it requires driving the real app.

- [ ] After Step 3 builds, manually invoke the command once (e.g. via a temporary button click or `tauri dev` console) against a PO whose supplier has a real email address, and confirm: an Outlook compose window opens, addressed correctly, with the expected subject/body, and the PDF attached. If Outlook's dictionary differs (e.g. property renamed), adjust the AppleScript string in `send_po_email` accordingly — this is expected iteration, not a plan failure.

### Step 5: Add `.btn-success` CSS variant

In `src/styles.css`, add right after `.btn-danger:hover` (after line 82):

```css
.btn-success { background: #22c55e; color: white; }
.btn-success:hover { background: #16a34a; }
```

- [ ] Add the CSS rules.

### Step 6: Add `sendEmail` to the PO API module

In `src/purchase-orders/api.ts`, add to `purchaseOrdersApi` (after the `delete` entry, before the closing `};` on line 14):

```ts
  sendEmail: (id: number): Promise<void> => invoke("send_po_email", { poId: id }),
```

- [ ] Add the entry.

### Step 7: Add the `usePOSend` hook

Create `src/purchase-orders/hooks/usePOSend.ts`:

```ts
import { useState } from 'react';
import { purchaseOrdersApi } from '../api';
import type { PurchaseOrder } from '@/types';

export function usePOSend() {
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  async function sendPO(po: PurchaseOrder): Promise<boolean> {
    setSending(true);
    setSendError(null);
    try {
      await purchaseOrdersApi.sendEmail(po.id);
      await purchaseOrdersApi.update(po.id, {
        jobId: po.jobId,
        supplierId: po.supplierId,
        status: 'issued',
        issuedDate: po.issuedDate,
        notes: po.notes,
        supplierInvoiceRef: po.supplierInvoiceRef,
      });
      return true;
    } catch (err) {
      setSendError(String(err));
      return false;
    } finally {
      setSending(false);
    }
  }

  function clearSendError() {
    setSendError(null);
  }

  return { sendPO, sending, sendError, clearSendError };
}
```

- [ ] Create the file.

### Step 8: Add a paper-plane icon and wire the button into `PODetailPage.tsx`

In `src/purchase-orders/components/PODetailPage.tsx`, add the icon component after `PencilIcon` (after line 40):

```tsx
function SendIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="22" y1="2" x2="11" y2="13" />
      <polygon points="22 2 15 22 11 13 2 9 22 2" />
    </svg>
  );
}
```

Add the import (after line 9, alongside the other PO hook imports):

```tsx
import { usePOSend } from '../hooks/usePOSend';
```

Add the hook call inside the component, right after the `usePOExport` line (after line 72):

```tsx
  const { sendPO, sending, sendError, clearSendError } = usePOSend();

  const handleSendPO = async () => {
    if (!po) return;
    const ok = await sendPO(po);
    if (ok) await refetch();
  };
```

Add the button in the toolbar, immediately before the "Export PDF" button (before line 622, inside the `<div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>`):

```tsx
          {canEdit && (
            <button
              className="btn btn-success"
              onClick={() => { void handleSendPO(); }}
              disabled={sending}
            >
              <SendIcon /> {sending ? 'Sending…' : po.status === 'draft' ? 'Send Purchase Order' : 'Resend Purchase Order'}
            </button>
          )}
```

Add an error banner for `sendError`, right after the existing `exportError` banner block (after line 708, before `{cancelError && ...}` on line 710) — same shape as the `exportError` banner but wired to `sendError`/`clearSendError`:

```tsx
      {sendError && (
        <div
          style={{
            margin: '0 32px',
            padding: '8px 12px',
            background: '#fefce8',
            border: '1px solid #fde68a',
            borderRadius: 6,
            fontSize: 13,
            color: '#92400e',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{sendError}</span>
          <button
            onClick={clearSendError}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#92400e', fontSize: 16, lineHeight: 1 }}
          >
            ×
          </button>
        </div>
      )}
```

- [ ] Apply all four edits (icon, import, hook call, button, banner).
- [ ] Run: `npx vitest run --silent` (or your usual frontend test command)
  Expected: no new failures (this task has no new frontend unit tests — the button is exercised in Step 9's manual check).

### Step 9: Manual UI verification

- [ ] Run the app (`npm run tauri dev` or equivalent), open a draft PO with a supplier that has an email on file, click "Send Purchase Order". Confirm: the green button sits left of "Export PDF" with a paper-plane icon, Outlook opens with the PDF attached (per Step 4's manual check), and after the call succeeds the PO's status pill flips to "Issued" and the button relabels to "Resend Purchase Order".
- [ ] Click a supplier-less PO's send button (or a supplier with no email) and confirm the yellow error banner appears with "This supplier has no email address on file." and status is unchanged.

### Step 10: Update MCP exclusion docs

In `docs/MCP.md`, add a new bullet right after the existing "**SWMS exclusions:**" bullet (after the paragraph ending "...are app-only — no tools for them."):

```markdown

**PO exclusions:** `send_po_email` opens Outlook via AppleScript and needs the user's
desktop session — app-only, no tool for it.
```

Also add a one-line comment in `mcp/src/server.rs` near the purchase-orders tools (find the `// --- Purchase Orders ---` or equivalent section comment) noting the same exclusion, matching the existing SWMS-section comment style at lines 576-578.

- [ ] Update `docs/MCP.md`.
- [ ] Update the comment in `mcp/src/server.rs`.

### Step 11: Commit

```bash
git add src-tauri/src/commands/export.rs src-tauri/src/lib.rs src/purchase-orders/api.ts \
  src/purchase-orders/hooks/usePOSend.ts src/purchase-orders/components/PODetailPage.tsx \
  src/styles.css docs/MCP.md mcp/src/server.rs
git commit -m "feat: send Purchase Order via Outlook with PDF attachment, marking it Issued"
```

- [ ] Commit.

---

## Task 3: Fix spacing under "Add Subcontractor" button

**Files:**
- Modify: `src/swms/components/SubcontractorSwmsPanel.tsx`

### Step 1: Remove the zeroed top padding on the body container

In `src/swms/components/SubcontractorSwmsPanel.tsx`, line 76, change:

```tsx
      <div className="page-body" style={{ paddingTop: 0 }}>
```

to:

```tsx
      <div className="page-body">
```

This restores the standard `24px` top padding from `.page-body` (defined in `src/styles.css:34`), giving visible space between the "Add Subcontractor" button row and the table below it. The header (`line 66`) keeps its own `paddingTop: 0` unchanged — that's unrelated to this gap (it controls spacing above the header itself, within the page).

- [ ] Apply the change.

### Step 2: Manual visual verification

- [ ] Run the app, navigate to a job's Subcontractor SWMS tab, and confirm there is now visible space between the "Add Subcontractor" button and the table header row below it.

### Step 3: Commit

```bash
git add src/swms/components/SubcontractorSwmsPanel.tsx
git commit -m "fix: restore spacing under Add Subcontractor button"
```

- [ ] Commit.

---

## Task 4: Checkbox selection + bulk Request/Follow-up SWMS emails

**Files:**
- Modify: `src-tauri/src/commands/swms.rs` (new bulk email command)
- Modify: `src-tauri/src/lib.rs` (register the command)
- Modify: `src-tauri/src/models/swms.rs` (new result struct)
- Modify: `src/types/swms.ts` (mirror the result type)
- Modify: `src/swms/api.ts` (new API entry)
- Modify: `src/swms/hooks/useSubcontractorSwms.ts` (new `bulkRequestByEmail`)
- Create: `src/swms/hooks/useSubcontractorSwmsSelection.ts`
- Create: `tests/frontend/swms/useSubcontractorSwmsSelection.test.ts`
- Modify: `src/swms/components/SubcontractorSwmsPanel.tsx` (checkboxes + bulk toolbar)
- Modify: `docs/MCP.md` (exclusion note)

### Step 1: Add the `BulkSwmsEmailResult` model

In `src-tauri/src/models/swms.rs`, add near `NewSubcontractorSwms` (after its closing `}`, which is around line 133):

```rust
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkSwmsEmailResult {
    /// Display names of subcontractors skipped because they have no email on file.
    pub skipped: Vec<String>,
}
```

- [ ] Add the struct (`models/swms.rs` already has `use serde::{Deserialize, Serialize};` at the top — no import change needed).

### Step 2: Add `open_swms_bulk_request_email` command

In `src-tauri/src/commands/swms.rs`, add this right after `open_swms_request_email` (after line 837, before the `#[cfg(test)]` block):

```rust
/// Bulk version of `open_swms_request_email`: composes ONE email addressed to
/// all selected subcontractors (comma-separated recipients), with wording that
/// differs for an initial request vs. a follow-up reminder. Stamps
/// `requested_date` (if unset) for every subcontractor actually emailed.
/// Subcontractors with no email on file are skipped and reported back.
#[tauri::command]
pub fn open_swms_bulk_request_email(
    sub_ids: Vec<i64>,
    follow_up: bool,
) -> Result<BulkSwmsEmailResult, String> {
    if sub_ids.is_empty() {
        return Err("No subcontractors selected".to_string());
    }
    with_db(|conn| {
        let mut recipients: Vec<String> = Vec::new();
        let mut emailed_ids: Vec<i64> = Vec::new();
        let mut skipped: Vec<String> = Vec::new();
        let mut job_name = String::new();
        let mut job_number = String::new();

        for &id in &sub_ids {
            let (jn, jnum, email, name): (String, String, String, String) = conn.query_row(
                "SELECT j.name, j.job_number, COALESCE(s.email, ''),
                        COALESCE(ss.subcontractor_name, s.name, 'Subcontractor')
                 FROM subcontractor_swms ss
                 JOIN jobs j ON j.id = ss.job_id
                 LEFT JOIN suppliers s ON s.id = ss.supplier_id
                 WHERE ss.id = ?1",
                params![id],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, String>(3)?,
                    ))
                },
            )?;
            job_name = jn;
            job_number = jnum;
            if email.is_empty() {
                skipped.push(name);
            } else {
                recipients.push(email);
                emailed_ids.push(id);
            }
        }

        if recipients.is_empty() {
            return Ok(BulkSwmsEmailResult { skipped });
        }

        let subject = if follow_up {
            format!("Follow-up: SWMS required — {} ({})", job_name, job_number)
        } else {
            format!("SWMS required — {} ({})", job_name, job_number)
        };
        let body = if follow_up {
            format!(
                "Hi all,\n\nFollowing up on our SWMS request for the following project — please provide your Safe Work Method Statement (SWMS) before commencing on site if you haven't already:\n\nProject: {} ({})\n\nPlease reply to this email with your current, signed SWMS covering your scope of works.\n\nThanks,",
                job_name, job_number
            )
        } else {
            format!(
                "Hi all,\n\nPlease provide your Safe Work Method Statement (SWMS) for your works on the following project before commencing on site:\n\nProject: {} ({})\n\nPlease reply to this email with your current, signed SWMS covering your scope of works.\n\nThanks,",
                job_name, job_number
            )
        };

        let url = format!(
            "mailto:{}?subject={}&body={}",
            recipients.join(","),
            encode_mailto_component(&subject),
            encode_mailto_component(&body)
        );

        std::process::Command::new("open")
            .args(["-a", "Microsoft Outlook", &url])
            .spawn()
            .map_err(|e| format!("Failed to open Outlook: {}", e))?;

        for &id in &emailed_ids {
            conn.execute(
                "UPDATE subcontractor_swms SET requested_date = COALESCE(requested_date, date('now')),
                    updated_at = datetime('now')
                 WHERE id = ?1",
                params![id],
            )?;
        }

        Ok(BulkSwmsEmailResult { skipped })
    })
}
```

Update the `use crate::models::swms::{...}` import block at the top of `commands/swms.rs` (lines 2-6) to add `BulkSwmsEmailResult`:

```rust
use crate::models::swms::{
    AppSetting, BulkSwmsEmailResult, NewSubcontractorSwms, NewSwms, NewSwmsChecklistItem,
    NewSwmsReviewItem, NewSwmsTask, NewSwmsTaskItem, SubcontractorSwms, Swms, SwmsChecklistItem,
    SwmsReviewItem, SwmsTask, SwmsTaskItem, SwmsTaskWithItems,
};
```

- [ ] Add the command and update the import.
- [ ] Run: `cd src-tauri && cargo build`
  Expected: builds with no errors.

### Step 3: Register the command in `lib.rs`

In `src-tauri/src/lib.rs`, add right after `commands::swms::open_swms_request_email,` (line 126):

```rust
            commands::swms::open_swms_request_email,
            commands::swms::open_swms_bulk_request_email,
```

- [ ] Add the registration.

### Step 4: Mirror the type and add the API entry (frontend)

In `src/types/swms.ts`, add at the end of the file (after `AppSetting`, after line 132):

```ts
export interface BulkSwmsEmailResult {
  skipped: string[];
}
```

In `src/swms/api.ts`:
- Add `BulkSwmsEmailResult` to the type import list at the top (after `AppSetting,` on line 3).
- Add to `subcontractorSwmsApi` (after `pickAndStoreFile`, before the closing `};` on line 58):

```ts
  bulkRequestByEmail: (subIds: number[], followUp: boolean): Promise<BulkSwmsEmailResult> =>
    invoke("open_swms_bulk_request_email", { subIds, followUp }),
```

- [ ] Apply both edits.

### Step 5: Add `bulkRequestByEmail` to the `useSubcontractorSwms` hook

In `src/swms/hooks/useSubcontractorSwms.ts`, add after the `requestByEmail` function (after line 42):

```ts
  /** Open ONE pre-filled email addressed to all given subcontractors. Returns
   * the names of any subcontractors skipped for having no email on file. */
  const bulkRequestByEmail = async (subIds: number[], followUp: boolean) => {
    const result = await subcontractorSwmsApi.bulkRequestByEmail(subIds, followUp);
    await fetchSubSwms();
    return result;
  };
```

Add `bulkRequestByEmail` to the returned object (after `requestByEmail,` on line 59):

```ts
    requestByEmail,
    bulkRequestByEmail,
```

- [ ] Apply both edits.

### Step 6: Create the selection hook

Create `src/swms/hooks/useSubcontractorSwmsSelection.ts`:

```ts
import { useState, useCallback, useEffect } from 'react';

/** Tracks which subcontractor SWMS rows are checked for bulk actions.
 * `ids` is the current full list of selectable row ids (changes as data loads/refetches). */
export function useSubcontractorSwmsSelection(ids: number[]) {
  const [selected, setSelected] = useState<Set<number>>(new Set());

  // Drop any selected id that's no longer in the list (e.g. after a delete or refetch).
  useEffect(() => {
    setSelected(prev => {
      const idSet = new Set(ids);
      const next = new Set([...prev].filter(id => idSet.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [ids]);

  const toggle = useCallback((id: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    setSelected(prev => (prev.size === ids.length && ids.length > 0 ? new Set() : new Set(ids)));
  }, [ids]);

  const clear = useCallback(() => setSelected(new Set()), []);

  const allSelected = ids.length > 0 && selected.size === ids.length;

  return { selected, toggle, toggleAll, clear, allSelected };
}
```

- [ ] Create the file.

### Step 7: Write the hook's tests

Create `tests/frontend/swms/useSubcontractorSwmsSelection.test.ts`:

```ts
import { renderHook, act } from '@testing-library/react';
import { useSubcontractorSwmsSelection } from '@/swms/hooks/useSubcontractorSwmsSelection';

describe('useSubcontractorSwmsSelection', () => {
  it('starts with nothing selected', () => {
    const { result } = renderHook(() => useSubcontractorSwmsSelection([1, 2, 3]));
    expect(result.current.selected.size).toBe(0);
    expect(result.current.allSelected).toBe(false);
  });

  it('toggle adds and removes an id', () => {
    const { result } = renderHook(() => useSubcontractorSwmsSelection([1, 2, 3]));
    act(() => result.current.toggle(2));
    expect([...result.current.selected]).toEqual([2]);
    act(() => result.current.toggle(2));
    expect(result.current.selected.size).toBe(0);
  });

  it('toggleAll selects everything then clears on second call', () => {
    const { result } = renderHook(() => useSubcontractorSwmsSelection([1, 2, 3]));
    act(() => result.current.toggleAll());
    expect(result.current.selected.size).toBe(3);
    expect(result.current.allSelected).toBe(true);
    act(() => result.current.toggleAll());
    expect(result.current.selected.size).toBe(0);
  });

  it('clear empties the selection', () => {
    const { result } = renderHook(() => useSubcontractorSwmsSelection([1, 2, 3]));
    act(() => result.current.toggle(1));
    act(() => result.current.clear());
    expect(result.current.selected.size).toBe(0);
  });

  it('drops ids that disappear from the list (e.g. after delete/refetch)', () => {
    const { result, rerender } = renderHook(
      ({ ids }) => useSubcontractorSwmsSelection(ids),
      { initialProps: { ids: [1, 2, 3] } },
    );
    act(() => result.current.toggle(2));
    expect([...result.current.selected]).toEqual([2]);
    rerender({ ids: [1, 3] });
    expect(result.current.selected.size).toBe(0);
  });
});
```

- [ ] Create the file.
- [ ] Run: `npx vitest run tests/frontend/swms/useSubcontractorSwmsSelection.test.ts`
  Expected: PASS (5 passed).

### Step 8: Wire checkboxes and the bulk toolbar into `SubcontractorSwmsPanel.tsx`

In `src/swms/components/SubcontractorSwmsPanel.tsx`:

Add the import (after line 3):

```tsx
import { useSubcontractorSwmsSelection } from '../hooks/useSubcontractorSwmsSelection';
```

Add the hook call and an info-message state, inside the component right after the `useSuppliers()` line (after line 18):

```tsx
  const { selected, toggle, toggleAll, clear, allSelected } =
    useSubcontractorSwmsSelection(subSwms.map(s => s.id));
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [bulkSending, setBulkSending] = useState(false);
```

Add a bulk-send handler, right after the `run` function (after line 62):

```tsx
  const handleBulkSend = async (followUp: boolean) => {
    setBulkSending(true);
    setActionError(null);
    setInfoMessage(null);
    try {
      const result = await bulkRequestByEmail([...selected], followUp);
      if (result.skipped.length > 0) {
        setInfoMessage(`Skipped (no email on file): ${result.skipped.join(', ')}`);
      }
      clear();
    } catch (err) {
      setActionError(String(err));
    } finally {
      setBulkSending(false);
    }
  };
```

Update the `useSubcontractorSwms(jobId)` destructure (line 16-17) to include `bulkRequestByEmail`:

```tsx
  const { subSwms, loading, error, createSubSwms, deleteSubSwms, requestByEmail, bulkRequestByEmail, storeFile } =
    useSubcontractorSwms(jobId);
```

Add the bulk toolbar, right after the error banner line (after line 77, before `<div className="table-container">`):

```tsx
        {infoMessage && (
          <div
            style={{
              padding: '8px 12px', background: '#eff6ff', border: '1px solid #bfdbfe',
              borderRadius: 6, fontSize: 13, color: '#1e40af', marginBottom: 12,
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}
          >
            <span>{infoMessage}</span>
            <button
              onClick={() => setInfoMessage(null)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#1e40af', fontSize: 16, lineHeight: 1 }}
            >
              ×
            </button>
          </div>
        )}
        {selected.size > 0 && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12 }}>
            <span style={{ fontSize: 13, color: '#64748b' }}>{selected.size} selected</span>
            <button className="btn btn-secondary btn-sm" disabled={bulkSending} onClick={() => { void handleBulkSend(false); }}>
              Request SWMS
            </button>
            <button className="btn btn-secondary btn-sm" disabled={bulkSending} onClick={() => { void handleBulkSend(true); }}>
              Follow up SWMS
            </button>
          </div>
        )}
```

Add a checkbox header column, in the `<thead><tr>` (before the `<th>Subcontractor</th>` on line 85):

```tsx
                  <th style={{ width: 32 }}>
                    <input type="checkbox" checked={allSelected} onChange={toggleAll} />
                  </th>
```

Update the empty-state `colSpan` from `6` to `7` (line 96).

Add a per-row checkbox cell, in the row `<tr key={sub.id}>` (before the `<td style={{ fontWeight: 600, ... }}>{displayName(sub)}</td>` on line 105):

```tsx
                      <td>
                        <input
                          type="checkbox"
                          checked={selected.has(sub.id)}
                          onChange={() => toggle(sub.id)}
                        />
                      </td>
```

- [ ] Apply all edits (import, hook calls, handler, destructure update, toolbar, header checkbox, empty-state colspan, row checkbox).
- [ ] Run: `npx vitest run --silent`
  Expected: no new failures.

### Step 9: Manual UI verification

- [ ] Run the app, open a job's Subcontractor SWMS tab with at least 2 subcontractors (at least one with an email, one without). Check a couple of rows, confirm the bulk toolbar appears with "N selected" plus "Request SWMS" / "Follow up SWMS" buttons. Click "Request SWMS" and confirm one Outlook draft opens addressed to all checked subcontractors with emails, and the info banner reports anyone skipped for missing an email. Confirm the existing per-row "Request" button still works unchanged.

### Step 10: Update MCP exclusion docs

In `docs/MCP.md`, extend the existing "**SWMS exclusions:**" bullet to also name the new command:

```markdown
**SWMS exclusions:** `pick_and_store_subcontractor_swms` (interactive file picker),
`open_path`, `open_swms_request_email`, and `open_swms_bulk_request_email` (all open
desktop apps) need the user's desktop session and are app-only — no tools for them.
```

- [ ] Update the bullet.

### Step 11: Commit

```bash
git add src-tauri/src/commands/swms.rs src-tauri/src/models/swms.rs src-tauri/src/lib.rs \
  src/types/swms.ts src/swms/api.ts src/swms/hooks/useSubcontractorSwms.ts \
  src/swms/hooks/useSubcontractorSwmsSelection.ts \
  tests/frontend/swms/useSubcontractorSwmsSelection.test.ts \
  src/swms/components/SubcontractorSwmsPanel.tsx docs/MCP.md
git commit -m "feat: checkbox selection with bulk Request/Follow-up SWMS emails"
```

- [ ] Commit.

---

## Final full-suite check

- [ ] Run: `cd src-tauri && cargo test`
  Expected: all tests pass, including the two new ones from Task 1 and Task 2.
- [ ] Run: `npx vitest run`
  Expected: all tests pass, including the new selection-hook tests from Task 4.
- [ ] Run: `cd src-tauri && cargo build --release` (or your usual release check) to confirm no warnings/errors across all four tasks' combined changes.
