use std::collections::HashMap;
use std::io::{Read, Write};

use rusqlite::params;
use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::db::connection::with_db;

// ---- Data structures --------------------------------------------------------

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PoExportData {
    pub po_number: String,
    pub notes: String,
    pub total_amount: f64,
    pub job_name: String,
    pub job_number: String,
    pub job_address: String,
    pub supplier_name: String,
    pub contact_name: String,
    pub contact_email: String,
    pub issued_date: String,
    pub line_items: Vec<LineItemExport>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct LineItemExport {
    pub description: String,
    pub quantity: f64,
    pub unit_price: f64,
}

// ---- Tauri commands ---------------------------------------------------------

/// Fetch all data needed to fill a PO export template.
#[tauri::command]
pub fn get_po_export_data(po_id: i64) -> Result<PoExportData, String> {
    with_db(|conn| {
        let row = conn.query_row(
            "SELECT po.po_number,
                    COALESCE(po.notes, '') AS notes,
                    COALESCE(SUM(li.quantity * li.unit_price), 0) AS total_amount,
                    j.name AS job_name,
                    j.job_number,
                    COALESCE(j.address, '') AS job_address,
                    COALESCE(s.name, '') AS supplier_name,
                    COALESCE(s.contact_name, '') AS contact_name,
                    COALESCE(s.email, '') AS contact_email,
                    COALESCE(po.issued_date, '') AS issued_date
             FROM purchase_orders po
             JOIN jobs j ON j.id = po.job_id
             LEFT JOIN suppliers s ON s.id = po.supplier_id
             LEFT JOIN line_items li ON li.purchase_order_id = po.id
             WHERE po.id = ?1
             GROUP BY po.id",
            params![po_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, f64>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, String>(5)?,
                    row.get::<_, String>(6)?,
                    row.get::<_, String>(7)?,
                    row.get::<_, String>(8)?,
                    row.get::<_, String>(9)?,
                ))
            },
        )?;

        let mut stmt = conn.prepare(
            "SELECT description, quantity, unit_price
             FROM line_items
             WHERE purchase_order_id = ?1
             ORDER BY id",
        )?;

        let line_items = stmt
            .query_map(params![po_id], |row| {
                Ok(LineItemExport {
                    description: row.get(0)?,
                    quantity: row.get(1)?,
                    unit_price: row.get(2)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        Ok(PoExportData {
            po_number: row.0,
            notes: row.1,
            total_amount: row.2,
            job_name: row.3,
            job_number: row.4,
            job_address: row.5,
            supplier_name: row.6,
            contact_name: row.7,
            contact_email: row.8,
            issued_date: fmt_date_au(&row.9),
            line_items,
        })
    })
}

/// Read the bundled template bytes from the app's resource directory.
/// Path-traversal is prevented by rejecting any separators in the name.
#[tauri::command]
pub fn get_template_bytes(
    app: tauri::AppHandle,
    template_name: String,
) -> Result<Vec<u8>, String> {
    if template_name.contains('/') || template_name.contains('\\') {
        return Err("Invalid template name".to_string());
    }
    let path = app
        .path()
        .resource_dir()
        .map_err(|e| e.to_string())?
        .join("templates")
        .join(&template_name);
    std::fs::read(&path)
        .map_err(|e| format!("Could not read template '{}': {}", template_name, e))
}

/// Fill the PO template and convert to PDF in a single Rust-side operation.
/// Returns the absolute path of the saved PDF (or Err if Word conversion fails,
/// in which case the .docx is opened as a fallback).
#[tauri::command]
pub fn export_po_to_pdf(po_id: i64, app: tauri::AppHandle) -> Result<String, String> {
    let data = get_po_export_data(po_id)?;
    let template_bytes =
        get_template_bytes(app, "SBP Purchase Order Template.docx".to_string())?;
    let filled = fill_docx_template(template_bytes, &data)?;
    convert_docx_bytes_to_pdf(filled, &data.po_number, &data.supplier_name)
}

/// Save pre-filled `.docx` bytes to the Desktop, convert to PDF via Word on
/// macOS, open the result, and return the PDF path.
///
/// On Word conversion failure the `.docx` is opened instead and `Err` is
/// returned so the frontend can show a helpful fallback message.
#[tauri::command]
pub fn save_filled_docx_as_pdf(bytes: Vec<u8>, po_number: String) -> Result<String, String> {
    convert_docx_bytes_to_pdf(bytes, &po_number, "")
}

/// Write raw export bytes (e.g. a PDF generated client-side) to the Desktop and
/// open the result. Returns the saved file path. Used by the Programme/Gantt
/// PDF export, which captures the chart in the webview and builds the PDF there.
#[tauri::command]
pub fn save_programme_export(bytes: Vec<u8>, file_name: String) -> Result<String, String> {
    // Prevent path traversal: keep only the final filename component.
    let safe = std::path::Path::new(&file_name)
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "Programme.pdf".to_string());
    let desktop = desktop_dir()?;
    let path = desktop.join(&safe);
    std::fs::write(&path, &bytes).map_err(|e| format!("Failed to write export: {}", e))?;
    std::process::Command::new("open").arg(&path).spawn().ok();
    Ok(path.to_string_lossy().into_owned())
}

// ---- Shared helpers (also called by the MCP server) -------------------------

/// Read the default template from the path the app copies it to on first launch.
/// The MCP server has no `AppHandle` so it reads from the known filesystem path.
pub fn read_mcp_template() -> Result<Vec<u8>, String> {
    let home = std::env::var("HOME")
        .map_err(|_| "HOME environment variable not set".to_string())?;
    let path = std::path::Path::new(&home)
        .join("Library/Application Support/com.sbp.jms/templates")
        .join("SBP Purchase Order Template.docx");
    std::fs::read(&path).map_err(|e| {
        format!(
            "Template not found at {:?} — launch the SBP JMS app once first to install it. ({})",
            path, e
        )
    })
}

/// Fill a `.docx` template with PO data and return the filled bytes.
///
/// Word's XML editor fragments `{{tag}}` placeholders across multiple `<w:r>`
/// run elements and also stores header/footer content in separate XML parts
/// (word/header*.xml, word/footer*.xml). This function:
/// 1. Reads ALL relevant XML parts from the zip (document, headers, footers).
/// 2. Strips `<w:proofErr>` spell/grammar markers.
/// 3. Expands the `{{#LineItems}}…{{/LineItems}}` table row (document only).
/// 4. Merges consecutive runs with identical `<w:rPr>` within each paragraph,
///    collapsing split `{{tag}}` placeholders into a single `<w:t>`.
/// 5. Replaces `{{Field}}` placeholders with their values.
pub fn fill_docx_template(
    template_bytes: Vec<u8>,
    data: &PoExportData,
) -> Result<Vec<u8>, String> {
    use std::io::Cursor;

    let cursor = Cursor::new(template_bytes);
    let mut archive = zip::ZipArchive::new(cursor).map_err(|e| e.to_string())?;

    // Read every entry into memory first (zip crate requires sequential access)
    let mut entries: Vec<(String, Vec<u8>)> = Vec::with_capacity(archive.len());
    for i in 0..archive.len() {
        let mut file = archive.by_index(i).map_err(|e| e.to_string())?;
        let name = file.name().to_string();
        let mut buf = Vec::new();
        file.read_to_end(&mut buf).map_err(|e| e.to_string())?;
        entries.push((name, buf));
    }

    // Write new zip, transforming XML parts that may contain {{tags}}
    let mut out: Vec<u8> = Vec::new();
    {
        let cursor = Cursor::new(&mut out);
        let mut writer = zip::ZipWriter::new(cursor);
        let opts = zip::write::FileOptions::default()
            .compression_method(zip::CompressionMethod::Deflated);

        for (name, bytes) in &entries {
            writer.start_file(name, opts).map_err(|e| e.to_string())?;
            if should_transform_xml(name) {
                let xml = String::from_utf8_lossy(bytes).into_owned();
                let xml = remove_proof_errs(&xml);
                let xml = if name == "word/document.xml" {
                    expand_line_items_loop(&xml, &data.line_items)?
                } else {
                    xml
                };
                let xml = consolidate_runs(&xml);
                let xml = replace_fields(&xml, data);
                writer.write_all(xml.as_bytes()).map_err(|e| e.to_string())?;
            } else {
                writer.write_all(bytes).map_err(|e| e.to_string())?;
            }
        }

        writer.finish().map_err(|e| e.to_string())?;
    }

    Ok(out)
}

/// Fill the template and save as PDF to the Desktop. Returns the PDF path.
/// Called by `export_po_to_pdf` (Tauri command) and by the MCP `export_po` tool.
pub fn convert_docx_bytes_to_pdf(
    filled_bytes: Vec<u8>,
    po_number: &str,
    supplier_name: &str,
) -> Result<String, String> {
    let desktop = desktop_dir()?;
    // Strip leading non-digit characters so "PO500-001" → "500-001",
    // then prepend "PO" for the filename: "PO500-001 - Acme Pty Ltd".
    let numeric = po_number.trim_start_matches(|c: char| !c.is_ascii_digit());
    let numeric = if numeric.is_empty() { po_number } else { numeric };
    let file_stem = if supplier_name.is_empty() {
        format!("PO{}", numeric)
    } else {
        format!("PO{} - {}", numeric, supplier_name)
    };
    let docx_path = desktop.join(format!("{}.docx", file_stem));
    let pdf_path = desktop.join(format!("{}.pdf", file_stem));

    std::fs::write(&docx_path, &filled_bytes)
        .map_err(|e| format!("Failed to write docx: {}", e))?;

    match convert_via_soffice(&docx_path, &desktop, &pdf_path) {
        Ok(()) => {
            std::fs::remove_file(&docx_path).ok();
            std::process::Command::new("open")
                .arg(&pdf_path)
                .spawn()
                .ok();
            Ok(pdf_path.to_string_lossy().into_owned())
        }
        Err(reason) => {
            std::process::Command::new("open")
                .arg(&docx_path)
                .spawn()
                .ok();
            Err(format!(
                "PDF conversion failed ({}). Opened {} — use File → Save as PDF.",
                reason,
                docx_path.to_string_lossy()
            ))
        }
    }
}

// ---- Internal helpers -------------------------------------------------------

/// Which XML parts in the zip may contain `{{tag}}` placeholders.
/// Excludes structural-only files that never have template content.
fn should_transform_xml(name: &str) -> bool {
    if !name.starts_with("word/") || !name.ends_with(".xml") {
        return false;
    }
    // These never contain user-editable template content
    !matches!(
        name,
        "word/styles.xml"
            | "word/settings.xml"
            | "word/webSettings.xml"
            | "word/fontTable.xml"
            | "word/footnotes.xml"
            | "word/endnotes.xml"
    ) && !name.starts_with("word/theme/")
}

fn desktop_dir() -> Result<std::path::PathBuf, String> {
    let home = std::env::var("HOME")
        .map_err(|_| "HOME environment variable not set".to_string())?;
    Ok(std::path::PathBuf::from(home).join("Desktop"))
}

fn convert_via_soffice(
    docx: &std::path::Path,
    outdir: &std::path::Path,
    expected_pdf: &std::path::Path,
) -> Result<(), String> {
    // Try the macOS bundle path first, then fall back to whatever is on PATH.
    let soffice = if std::path::Path::new(
        "/Applications/LibreOffice.app/Contents/MacOS/soffice",
    )
    .exists()
    {
        "/Applications/LibreOffice.app/Contents/MacOS/soffice".to_string()
    } else {
        which_soffice().ok_or_else(|| {
            "LibreOffice not found. Install it from https://www.libreoffice.org/".to_string()
        })?
    };

    let status = std::process::Command::new(&soffice)
        .args([
            "--headless",
            "--convert-to",
            "pdf",
            "--outdir",
            &outdir.to_string_lossy(),
            &docx.to_string_lossy(),
        ])
        // Suppress stdout/stderr so LibreOffice's progress lines don't corrupt
        // the MCP server's JSON-RPC stdio stream.
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map_err(|e| format!("Failed to launch soffice: {}", e))?;

    if !status.success() {
        return Err(format!("soffice exited with {}", status));
    }

    // LibreOffice exits 0 but may still not have written the file in edge cases.
    if expected_pdf.exists() {
        Ok(())
    } else {
        Err(format!(
            "soffice reported success but {} was not created",
            expected_pdf.display()
        ))
    }
}

fn which_soffice() -> Option<String> {
    std::process::Command::new("which")
        .arg("soffice")
        .output()
        .ok()
        .and_then(|o| {
            if o.status.success() {
                String::from_utf8(o.stdout)
                    .ok()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
            } else {
                None
            }
        })
}

// ---- XML transformation helpers ---------------------------------------------

/// Strip `<w:proofErr …/>` elements — spell/grammar markers, safe to remove.
fn remove_proof_errs(xml: &str) -> String {
    let mut out = String::with_capacity(xml.len());
    let mut pos = 0;
    while let Some(rel) = xml[pos..].find("<w:proofErr") {
        let start = pos + rel;
        out.push_str(&xml[pos..start]);
        if let Some(end_rel) = xml[start..].find("/>") {
            pos = start + end_rel + 2;
        } else {
            pos = start + 11;
        }
    }
    out.push_str(&xml[pos..]);
    out
}

/// Build the full field map for `{{Field}}` replacement, covering both
/// document-body fields and header fields.
fn build_fields(data: &PoExportData) -> HashMap<String, String> {
    let mut m = HashMap::new();
    // Header fields (word/header2.xml)
    m.insert("Supplier".to_string(), data.supplier_name.clone());
    m.insert("JobNo".to_string(), data.job_number.clone());
    // The template renders {{JobNo}}{{PurchaseOrderNumber}} side-by-side.
    // po_number is stored as "PO500-001"; strip the "PO{job_num}" prefix so only
    // the sequence part (e.g. "-001") is substituted, yielding "500-001" in the PDF.
    let po_seq = data
        .po_number
        .rfind('-')
        .map(|i| &data.po_number[i..])
        .unwrap_or(&data.po_number);
    m.insert("PurchaseOrderNumber".to_string(), po_seq.to_string());
    m.insert("Contact".to_string(), data.contact_name.clone());
    m.insert("Date".to_string(), data.issued_date.clone());
    m.insert("ContactEmail".to_string(), data.contact_email.clone());
    m.insert("DeliveryDate".to_string(), String::new()); // no delivery date in schema yet
    // Document-body fields
    m.insert("JobName".to_string(), data.job_name.clone());
    m.insert("DeliveryAddress".to_string(), data.job_address.clone());
    m.insert("DeliveryComments".to_string(), data.notes.clone());
    m.insert("Subtotal".to_string(), fmt_currency(data.total_amount * 1.10));
    m.insert("Tax".to_string(), fmt_currency(data.total_amount * 0.10));
    m.insert("Total".to_string(), fmt_currency(data.total_amount));
    m
}

fn fmt_currency(v: f64) -> String {
    let cents = (v * 100.0).round() as i64;
    let negative = cents < 0;
    let cents = cents.unsigned_abs();
    let dollars = cents / 100;
    let frac = cents % 100;

    // Insert commas every three digits from the right
    let digits: Vec<char> = dollars.to_string().chars().collect();
    let mut with_commas = String::new();
    for (i, ch) in digits.iter().enumerate() {
        if i > 0 && (digits.len() - i) % 3 == 0 {
            with_commas.push(',');
        }
        with_commas.push(*ch);
    }

    if negative {
        format!("-${}.{:02}", with_commas, frac)
    } else {
        format!("${}.{:02}", with_commas, frac)
    }
}

fn fmt_qty(q: f64) -> String {
    if q.fract() == 0.0 {
        format!("{}", q as i64)
    } else {
        format!("{}", q)
    }
}

/// Format an ISO date string (YYYY-MM-DD) to Australian DD/MM/YYYY.
/// Returns the input unchanged if it is not a valid ISO date.
fn fmt_date_au(iso: &str) -> String {
    if iso.len() == 10 {
        let parts: Vec<&str> = iso.splitn(3, '-').collect();
        if parts.len() == 3 {
            return format!("{}/{}/{}", parts[2], parts[1], parts[0]);
        }
    }
    iso.to_string()
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// Concatenate all `<w:t>` text values, ignoring run boundaries.
fn extract_all_text(xml: &str) -> String {
    let mut text = String::new();
    let mut pos = 0;
    while let Some(rel) = xml[pos..].find("<w:t") {
        let tag = pos + rel;
        // Ensure it is <w:t> or <w:t ...> not <w:tbl> / <w:tc> etc.
        let next_ch = xml.get(tag + 4..tag + 5).unwrap_or("");
        if next_ch != ">" && next_ch != " " {
            pos = tag + 4;
            continue;
        }
        if let Some(br) = xml[tag..].find('>') {
            let ts = tag + br + 1;
            if let Some(cl) = xml[ts..].find("</w:t>") {
                text.push_str(&xml[ts..ts + cl]);
                pos = ts + cl + 6;
            } else {
                pos = ts;
            }
        } else {
            pos = tag + 4;
        }
    }
    text
}

/// Find the `<w:tr>` row whose concatenated text contains `{{#LineItems}}`,
/// clone it once per line item with substituted values, and return the
/// modified XML.
fn expand_line_items_loop(xml: &str, items: &[LineItemExport]) -> Result<String, String> {
    let mut pos = 0;
    while pos < xml.len() {
        let rel = xml[pos..].find("<w:tr ").or_else(|| xml[pos..].find("<w:tr>"));
        let Some(tr_rel) = rel else { break };
        let tr_start = pos + tr_rel;

        let after_open = tr_start + 5;
        let Some(end_rel) = xml[after_open..].find("</w:tr>") else { break };
        let tr_end = after_open + end_rel + 7;

        let row = &xml[tr_start..tr_end];
        if extract_all_text(row).contains("#LineItems") {
            let clean_row = consolidate_runs(&remove_proof_errs(row));

            let mut expanded = String::new();
            for item in items {
                let li_total = item.quantity * item.unit_price;
                let mut r = clean_row.clone();
                r = r.replace("{{#LineItems}}", "");
                r = r.replace("{{/LineItems}}", "");
                r = r.replace("{{Description}}", &xml_escape(&item.description));
                r = r.replace("{{qty}}", &fmt_qty(item.quantity));
                r = r.replace("{{Rate}}", &xml_escape(&fmt_currency(item.unit_price)));
                r = r.replace("{{LiTotal}}", &xml_escape(&fmt_currency(li_total)));
                expanded.push_str(&r);
            }

            return Ok(format!(
                "{}{}{}",
                &xml[..tr_start],
                expanded,
                &xml[tr_end..]
            ));
        }

        pos = tr_start + 1;
    }
    Ok(xml.to_string())
}

/// Merge consecutive `<w:r>` runs that share identical `<w:rPr>` content within
/// each `<w:p>`, collapsing split `{{tag}}` placeholders into a single `<w:t>`.
fn consolidate_runs(xml: &str) -> String {
    let mut out = String::with_capacity(xml.len());
    let mut pos = 0;

    loop {
        let rel = xml[pos..]
            .find("<w:p ")
            .or_else(|| xml[pos..].find("<w:p>"));
        let Some(p_rel) = rel else {
            out.push_str(&xml[pos..]);
            break;
        };
        let p_start = pos + p_rel;
        out.push_str(&xml[pos..p_start]);

        let Some(end_rel) = xml[p_start..].find("</w:p>") else {
            out.push_str(&xml[p_start..]);
            break;
        };
        let p_end = p_start + end_rel + 6;

        out.push_str(&merge_runs_in_para(&xml[p_start..p_end]));
        pos = p_end;
    }

    out
}

fn merge_runs_in_para(para: &str) -> String {
    let mut out = String::with_capacity(para.len());
    let mut pos = 0;

    let mut pend_open: Option<String> = None;
    let mut pend_rpr: Option<String> = None;
    let mut pend_text = String::new();

    while pos < para.len() {
        let exact = para[pos..].find("<w:r>").map(|i| (pos + i, false));
        let attrs = para[pos..].find("<w:r ").map(|i| (pos + i, true));

        let maybe = match (exact, attrs) {
            (Some((a, fa)), Some((b, fb))) => Some(if a <= b { (a, fa) } else { (b, fb) }),
            (Some(x), None) | (None, Some(x)) => Some(x),
            (None, None) => None,
        };

        let Some((run_abs, _has_attrs)) = maybe else {
            flush_run(&mut out, &mut pend_open, &mut pend_rpr, &mut pend_text);
            out.push_str(&para[pos..]);
            break;
        };

        // Guard against <w:rPr>, <w:rStyle>, <w:rFonts>, etc.
        let ch = para.get(run_abs + 4..run_abs + 5).unwrap_or("");
        if ch != ">" && ch != " " {
            flush_run(&mut out, &mut pend_open, &mut pend_rpr, &mut pend_text);
            out.push_str(&para[pos..run_abs + 5]);
            pos = run_abs + 5;
            continue;
        }

        let Some(open_br) = para[run_abs..].find('>') else {
            flush_run(&mut out, &mut pend_open, &mut pend_rpr, &mut pend_text);
            out.push_str(&para[pos..]);
            break;
        };
        let content_start = run_abs + open_br + 1;

        let Some(end_rel) = para[content_start..].find("</w:r>") else {
            flush_run(&mut out, &mut pend_open, &mut pend_rpr, &mut pend_text);
            out.push_str(&para[pos..]);
            break;
        };
        let run_end = content_start + end_rel + 6;

        let before = &para[pos..run_abs];
        if !before.is_empty() {
            flush_run(&mut out, &mut pend_open, &mut pend_rpr, &mut pend_text);
            out.push_str(before);
        }

        let run_xml = &para[run_abs..run_end];

        // Runs that contain drawings, images, or other non-text elements (no
        // <w:t>) must be passed through verbatim — merging would discard their
        // content because flush_run only emits <w:t>.
        let has_wt = run_xml.find("<w:t").map_or(false, |i| {
            matches!(run_xml.get(i + 4..i + 5), Some(">") | Some(" "))
        });
        if !has_wt {
            flush_run(&mut out, &mut pend_open, &mut pend_rpr, &mut pend_text);
            out.push_str(run_xml);
            pos = run_end;
            continue;
        }

        let (run_open, this_rpr, this_text) = parse_run(run_xml);

        match &pend_rpr {
            Some(prev) if *prev == this_rpr => {
                pend_text.push_str(&this_text);
            }
            _ => {
                flush_run(&mut out, &mut pend_open, &mut pend_rpr, &mut pend_text);
                pend_open = Some(run_open);
                pend_rpr = Some(this_rpr);
                pend_text = this_text;
            }
        }

        pos = run_end;
    }

    out
}

fn parse_run(run_xml: &str) -> (String, String, String) {
    let open_end = run_xml.find('>').unwrap_or(run_xml.len() - 1);
    let run_open = run_xml[..open_end + 1].to_string();

    let rpr = run_xml
        .find("<w:rPr>")
        .and_then(|s| run_xml.find("</w:rPr>").map(|e| run_xml[s + 7..e].to_string()))
        .unwrap_or_default();

    let text = run_xml
        .find("<w:t")
        .and_then(|t| {
            // Only match <w:t> and <w:t ...>, not <w:tbl> etc.
            let next = run_xml.get(t + 4..t + 5).unwrap_or("");
            if next != ">" && next != " " {
                return None;
            }
            run_xml[t..].find('>').map(|br| {
                let ts = t + br + 1;
                run_xml[ts..]
                    .find("</w:t>")
                    .map(|cl| run_xml[ts..ts + cl].to_string())
                    .unwrap_or_default()
            })
        })
        .unwrap_or_default();

    (run_open, rpr, text)
}

fn flush_run(
    out: &mut String,
    open: &mut Option<String>,
    rpr: &mut Option<String>,
    text: &mut String,
) {
    if let (Some(o), Some(r)) = (open.take(), rpr.take()) {
        out.push_str(&o);
        if !r.is_empty() {
            out.push_str("<w:rPr>");
            out.push_str(&r);
            out.push_str("</w:rPr>");
        }
        out.push_str("<w:t xml:space=\"preserve\">");
        out.push_str(text);
        out.push_str("</w:t></w:r>");
        text.clear();
    }
}

/// Replace `{{Field}}` placeholders with their escaped values.
fn replace_fields(xml: &str, data: &PoExportData) -> String {
    let mut result = xml.to_string();
    for (key, value) in build_fields(data) {
        result = result.replace(&format!("{{{{{}}}}}", key), &xml_escape(&value));
    }
    result
}
