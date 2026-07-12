# Purchase Order Template Guide

**For:** Anyone creating or editing the Word template used for PO exports.  
**Template file:** `SBP Purchase Order Template.docx` (in the same folder as this guide).

---

## How the template works

The app fills the template by replacing `{{FieldName}}` placeholders with live data from the database. Two syntaxes are used:

| Syntax | What it does |
|---|---|
| `{{FieldName}}` | Replaced with a single value |
| `{{#LineItems}}` … `{{/LineItems}}` | Repeats the enclosing table row once per line item |

---

## Available fields

### Header / footer fields (use anywhere outside the loop)

| Placeholder | Value |
|---|---|
| `{{JobName}}` | Job name (e.g. "Smith Residence") |
| `{{DeliveryAddress}}` | Job site address |
| `{{DeliveryComments}}` | PO notes / delivery instructions |
| `{{Subtotal}}` | Total ex-GST (e.g. "$1,250.00") |
| `{{Tax}}` | GST amount (10% of subtotal) |
| `{{Total}}` | Total inc-GST |

These are not yet in the default template but are available if you want them:

| Placeholder | Value |
|---|---|
| `{{PONumber}}` | PO number (e.g. "PO2401-001") |
| `{{SupplierName}}` | Supplier trading name |
| `{{IssuedDate}}` | Date the PO was issued |

> To add them: open the template in Word, click where you want the value, and type `{{PONumber}}` (or whichever field) exactly as shown. See the pitfall note below.

### Line item fields (use only inside the `{{#LineItems}}` … `{{/LineItems}}` row)

| Placeholder | Value |
|---|---|
| `{{Description}}` | Line item description |
| `{{qty}}` | Quantity (integer if whole number, decimal otherwise) |
| `{{Rate}}` | Unit price (e.g. "$45.00") |
| `{{LiTotal}}` | Line total = qty × rate |

---

## Step-by-step: editing the template in Word

1. **Open** `SBP Purchase Order Template.docx` in Microsoft Word.
2. **Find** the placeholder you want to change (use ⌘F to search for `{{`).
3. **Edit** the surrounding text, formatting, logos, or table structure as needed.
4. **To add a new field:** click the exact location and type `{{FieldName}}` in one keystroke — do **not** copy-paste from another application and do **not** split the typing across multiple sessions or undo/redo operations (see pitfall below).
5. **Save** the file as `SBP Purchase Order Template.docx` (Word format, not PDF).
6. **Replace** the copy the app uses:  
   - On macOS the app reads from:  
     `~/Library/Application Support/com.sbp.jms/templates/SBP Purchase Order Template.docx`  
   - Copy your updated file there, then restart the app to pick up the change.

---

## The loop row

The line items section uses a **table row** that contains both `{{#LineItems}}` and `{{/LineItems}}`. The app repeats that entire row once for each line item.

Rules:
- Both delimiters **must be in the same table row** (one in the first cell, one in the last cell, or both anywhere in the row).
- Do not put them in separate rows.
- The row can have as many columns as you like — just include the right `{{field}}` in each cell.

---

## Common pitfall: split placeholders

Word's XML editor sometimes splits `{{FieldName}}` across multiple formatting "runs" if you:
- Paste text from another source
- Undo and retype part of the tag
- Apply formatting mid-tag (e.g. make `FieldName` bold while `{{` is normal)

**Symptom:** The exported document still shows literal `{{FieldName}}` text instead of the value.

**Fix:** Delete the entire placeholder and retype it from scratch in a single continuous typing session, with no formatting changes applied mid-tag. The app's Rust export path (MCP) handles common split patterns automatically; the app UI path uses the docxtemplater library which handles all patterns.

---

## Testing your template

1. Open the app and navigate to any PO that has at least two line items.
2. Click **Export PDF**.
3. Verify in the opened PDF:
   - No `{{tag}}` literals remain.
   - Job name, delivery address, and notes are correct.
   - Each line item appears as its own row with the right description, qty, rate, and total.
   - Subtotal, GST, and total are correct (GST = 10% of subtotal).
4. If any placeholder is still visible, refer to the pitfall section above.
