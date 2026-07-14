# SWMS / Purchase Order Outlook Integration & UI Fixes

Date: 2026-07-14

## Overview

Four related adjustments to the Purchase Orders and Subcontractor SWMS features:

1. Auto-add subcontractors to a job's SWMS list when a PO is issued to them.
2. A "Send Purchase Order" email action (Outlook, with PDF attached) that also marks the PO as Issued.
3. A spacing fix under the "Add Subcontractor" button.
4. Checkbox-based bulk "Request SWMS" / "Follow up SWMS" emails from the Subcontractor SWMS table.

## 1. Auto-add subcontractors from issued POs

**Trigger:** the existing PO status-update command, on transition to `issued`.

**Logic:**
- Look up the PO's `supplier_id`.
- If no `subcontractor_swms` row exists for `(job_id, supplier_id)`, insert one: `status: 'requested'`, `supplier_id` set, `requested_date` left `NULL` (no email has actually gone out yet — that only happens via the Request SWMS action in §4 or the per-row action).
- If a row already exists for that supplier on that job (added manually or via an earlier PO), skip — no duplicate.
- POs with no `supplier_id` are skipped.

**Backfill:** a one-time migration/script run once on rollout that scans all currently `issued` POs and applies the same insert-if-missing logic, so subcontractors from POs issued before this feature shipped aren't missed.

## 2. Send Purchase Order via Outlook

**Button:** new `.btn-success` (green) button in `PODetailPage.tsx`, placed immediately to the left of the existing "Export PDF" button. Uses a new inline paper-plane SVG icon, following the existing hand-rolled icon convention (24x24 viewBox, `stroke="currentColor"`, `strokeWidth="2"`, Feather-style `send` path).

**Label/visibility by status:**
- PO status `draft` (pre-issue): button reads "Send Purchase Order".
- PO status `issued` (or later): button remains visible, relabeled "Resend Purchase Order". Clicking again just re-sends the email; it does not re-trigger §1's dedupe logic (that's already handled — a duplicate `subcontractor_swms` row is never created).

**Flow on click:**
1. Frontend invokes PDF generation using the existing `export_po_to_pdf` path (template fill + docx→pdf conversion via Word automation), saved to a temp location (not opened for the user, unlike today's manual Export PDF button).
2. New Rust command `send_po_email(po_id)`: shells out via `osascript` (modeled on the existing `pick_file_via_osascript` pattern in `swms.rs`) to drive Outlook — create a new message, set the To recipient to the supplier's email, set the subject to `"{job_number} - {job_name} Purchase Order {po_number}"`, set a body that outlines the attached purchase order and requests the supplier issue their SWMS, attach the generated PDF, and **display** the message (does not send it — user reviews and sends manually in Outlook).
3. On successful invoke (message displayed without error), the frontend calls the existing PO status-update path to set status to `issued`.

**Failure handling:** if PDF generation or the AppleScript call errors, show an error toast; PO status is left unchanged.

## 3. Add Subcontractor button spacing fix

In `SubcontractorSwmsPanel.tsx`, the header (`paddingTop: 0`) and the body container immediately below it (also `paddingTop: 0`) both zero out top spacing, leaving no gap between the "Add Subcontractor" button and the table beneath it. Fix: remove the body's `paddingTop: 0` override (or add an explicit `marginBottom`/`gap` on the header) so normal spacing renders between the button row and the table.

## 4. Checkbox selection + bulk Request/Follow-up SWMS

**Table changes:** add a checkbox column (with a "select all" header checkbox) to the subcontractor rows. Selection is local component state (array of selected ids), cleared after a bulk action fires.

**Bulk toolbar:** appears above the table once one or more rows are checked, with two buttons: **"Request SWMS"** and **"Follow up SWMS"**.

**Behavior:** clicking either button collects the email addresses of all checked subcontractors (skipping any with no email on file, surfaced via a toast listing who was skipped), then opens **one** Outlook draft via the existing `mailto:` mechanism with all collected addresses in the To field (comma-separated) — same underlying mechanism as today's per-row Request, extended to multiple recipients.

**Email content:**
- "Request SWMS": today's existing wording, adjusted for a multi-recipient send — use "Hi all," instead of a per-contact greeting when more than one recipient.
- "Follow up SWMS": a reminder-toned variant (e.g. "Following up on our SWMS request for...") using the same subject convention as the original request.

**Side effects:** for each subcontractor included in the send, stamp `requested_date = COALESCE(requested_date, date('now'))` — same semantics as the existing per-row action. Follow-up does not reset an already-set `requested_date`.

**Existing per-row "Request" action:** unchanged, remains available for single-row quick sends alongside the new bulk flow.

## Out of scope / non-goals

- No Windows support is implied by "AppleScript via osascript" — this app's email automation is macOS-only, consistent with the existing `open_swms_request_email` implementation.
- No detection of whether the user actually clicks Send in Outlook — PO status flips to Issued as soon as the draft is successfully opened/displayed, not on confirmed send.
- No changes to the Supplier/Subcontractor data model — "subcontractor" in SWMS remains a label applied to `Supplier` records (or an ad-hoc freeform name), per existing design.
