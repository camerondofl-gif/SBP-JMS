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
    read_mcp_template_named("SBP Purchase Order Template.docx")
}

/// Read any bundled template by name from the app-data templates dir.
pub fn read_mcp_template_named(name: &str) -> Result<Vec<u8>, String> {
    let home = std::env::var("HOME")
        .map_err(|_| "HOME environment variable not set".to_string())?;
    let path = std::path::Path::new(&home)
        .join("Library/Application Support/com.sbp.jms/templates")
        .join(name);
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
    let fields = build_fields(data);
    fill_docx_generic(template_bytes, &fields, |xml| {
        expand_line_items_loop(xml, &data.line_items)
    })
}

/// Generic `.docx` fill: runs the shared XML cleanup on every relevant part,
/// applies `expand_doc` to word/document.xml (for `{{#Loop}}` row expansion),
/// then substitutes the `{{Field}}` map. Shared by the PO and SWMS exports.
fn fill_docx_generic(
    template_bytes: Vec<u8>,
    fields: &HashMap<String, String>,
    expand_doc: impl Fn(&str) -> Result<String, String>,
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
                // Consolidate split {{tag}} runs BEFORE loop expansion: expanded
                // rows may legitimately contain multiple <w:t> segments (e.g.
                // <w:br/> line breaks) that a later consolidation would destroy.
                let xml = consolidate_runs(&xml);
                let xml = if name == "word/document.xml" {
                    expand_doc(&xml)?
                } else {
                    xml
                };
                let xml = replace_field_map(&xml, fields);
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
    convert_docx_in_dir(filled_bytes, &desktop, &file_stem)
}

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
        path = escape_applescript_string(&pdf_path),
    );

    let output = std::process::Command::new("osascript")
        .args(["-e", &script])
        .output()
        .map_err(|e| format!("Failed to launch Outlook automation: {}", e))?;
    if !output.status.success() {
        std::fs::remove_file(&pdf_path).ok();
        return Err(format!(
            "Outlook automation failed: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        ));
    }
    std::fs::remove_file(&pdf_path).ok();
    Ok(())
}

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
            Err(if open_result {
                format!(
                    "PDF conversion failed ({}). Opened {} — use File → Save as PDF.",
                    reason,
                    docx_path.to_string_lossy()
                )
            } else {
                format!(
                    "PDF conversion failed ({}). The .docx was saved to {} but not opened.",
                    reason,
                    docx_path.to_string_lossy()
                )
            })
        }
    }
}

// ---- SWMS export --------------------------------------------------------------

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SwmsExportData {
    pub title: String,
    pub activity_description: String,
    pub prepared_by: String,
    pub swms_date: String,
    pub contact_name: String,
    pub contact_position: String,
    pub contact_phone: String,
    pub muster_point: String,
    pub fire_extinguishers: String,
    pub spill_kit: String,
    pub first_aid_kit: String,
    pub radio_channel: String,
    pub emergency_phone: String,
    pub job_name: String,
    pub job_number: String,
    pub job_address: String,
    pub tasks: Vec<SwmsTaskExportRow>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SwmsTaskExportRow {
    pub task_name: String,
    pub hazards: String,
    pub controls: String,
    pub initial_risk: String,
    pub risk_level: String,
}

/// Fetch all data needed to fill the SWMS export template.
#[tauri::command]
pub fn get_swms_export_data(swms_id: i64) -> Result<SwmsExportData, String> {
    with_db(|conn| {
        let header = conn.query_row(
            "SELECT s.title,
                    COALESCE(s.activity_description, ''),
                    COALESCE(s.prepared_by, ''),
                    COALESCE(s.swms_date, ''),
                    COALESCE(s.contact_name, ''),
                    COALESCE(s.contact_position, ''),
                    COALESCE(s.contact_phone, ''),
                    COALESCE(j.muster_point, ''),
                    COALESCE(j.fire_extinguishers, ''),
                    COALESCE(j.spill_kit, ''),
                    COALESCE(j.first_aid_kit, ''),
                    COALESCE(j.radio_channel, ''),
                    COALESCE(j.emergency_phone, ''),
                    j.name, j.job_number, COALESCE(j.address, '')
             FROM swms s
             JOIN jobs j ON j.id = s.job_id
             WHERE s.id = ?1",
            params![swms_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, String>(5)?,
                    row.get::<_, String>(6)?,
                    row.get::<_, String>(7)?,
                    row.get::<_, String>(8)?,
                    row.get::<_, String>(9)?,
                    row.get::<_, String>(10)?,
                    row.get::<_, String>(11)?,
                    row.get::<_, String>(12)?,
                    row.get::<_, String>(13)?,
                    row.get::<_, String>(14)?,
                    row.get::<_, String>(15)?,
                ))
            },
        )?;

        // One export row per selected task; hazards/controls joined as numbered lines.
        let mut stmt = conn.prepare(
            "SELECT t.id, t.name FROM swms_tasks t
             JOIN swms_selected_tasks st ON st.task_id = t.id
             WHERE st.swms_id = ?1
             ORDER BY t.sort_order, t.id",
        )?;
        let selected: Vec<(i64, String)> = stmt
            .query_map(params![swms_id], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        let mut item_stmt = conn.prepare(
            "SELECT hazard, control_measure,
                    COALESCE(risk_level, ''), COALESCE(residual_risk_score, ''),
                    COALESCE(initial_risk_level, ''), COALESCE(initial_risk_score, '')
             FROM swms_task_items WHERE task_id = ?1 ORDER BY sort_order, id",
        )?;

        let mut tasks = Vec::with_capacity(selected.len());
        for (task_id, task_name) in selected {
            let items: Vec<(String, String, String, String, String, String)> = item_stmt
                .query_map(params![task_id], |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                        row.get(5)?,
                    ))
                })?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let numbered = |f: &dyn Fn(&(String, String, String, String, String, String)) -> String| {
                items
                    .iter()
                    .enumerate()
                    .map(|(i, it)| format!("{}. {}", i + 1, f(it)))
                    .collect::<Vec<_>>()
                    .join("\n")
            };
            let hazards = numbered(&|it| it.0.clone());
            let controls = numbered(&|it| it.1.clone());
            // Highest risk of any item, shown once per task row, formatted as
            // "LEVEL (score)" — using the score from the item that has the
            // highest level (not just any item's score).
            let highest = |level: &dyn Fn(&(String, String, String, String, String, String)) -> &String,
                            score: &dyn Fn(&(String, String, String, String, String, String)) -> &String| {
                ["extreme", "high", "medium", "low"]
                    .iter()
                    .find_map(|lvl| {
                        items.iter().find(|it| level(it).eq_ignore_ascii_case(lvl)).map(|it| {
                            let s = score(it);
                            if s.is_empty() {
                                lvl.to_uppercase()
                            } else {
                                format!("{} ({})", lvl.to_uppercase(), s)
                            }
                        })
                    })
                    .unwrap_or_default()
            };
            let risk_level = highest(&|it| &it.2, &|it| &it.3);
            let initial_risk = highest(&|it| &it.4, &|it| &it.5);

            tasks.push(SwmsTaskExportRow {
                task_name,
                hazards,
                controls,
                initial_risk,
                risk_level,
            });
        }

        Ok(SwmsExportData {
            title: header.0,
            activity_description: header.1,
            prepared_by: header.2,
            swms_date: fmt_date_au(&header.3),
            contact_name: header.4,
            contact_position: header.5,
            contact_phone: header.6,
            muster_point: header.7,
            fire_extinguishers: header.8,
            spill_kit: header.9,
            first_aid_kit: header.10,
            radio_channel: header.11,
            emergency_phone: header.12,
            job_name: header.13,
            job_number: header.14,
            job_address: header.15,
            tasks,
        })
    })
}

fn build_swms_fields(data: &SwmsExportData) -> HashMap<String, String> {
    let mut m = HashMap::new();
    m.insert("Title".to_string(), data.title.clone());
    m.insert(
        "ActivityDescription".to_string(),
        data.activity_description.clone(),
    );
    m.insert("PreparedBy".to_string(), data.prepared_by.clone());
    m.insert("Date".to_string(), data.swms_date.clone());
    m.insert("ContactName".to_string(), data.contact_name.clone());
    m.insert("ContactPosition".to_string(), data.contact_position.clone());
    m.insert("ContactPhone".to_string(), data.contact_phone.clone());
    m.insert("MusterPoint".to_string(), data.muster_point.clone());
    m.insert("FireExtinguishers".to_string(), data.fire_extinguishers.clone());
    m.insert("SpillKit".to_string(), data.spill_kit.clone());
    m.insert("FirstAidKit".to_string(), data.first_aid_kit.clone());
    m.insert("RadioChannel".to_string(), data.radio_channel.clone());
    m.insert("EmergencyPhone".to_string(), data.emergency_phone.clone());
    m.insert("JobName".to_string(), data.job_name.clone());
    m.insert("JobNo".to_string(), data.job_number.clone());
    m.insert("JobAddress".to_string(), data.job_address.clone());
    m
}

/// Fill the SWMS `.docx` template. `{{#Tasks}}…{{/Tasks}}` marks the main hazard
/// table row repeated once per selected task; `{{#TaskIndex}}…{{/TaskIndex}}`
/// marks the table-of-contents row repeated the same way.
pub fn fill_swms_template(
    template_bytes: Vec<u8>,
    data: &SwmsExportData,
) -> Result<Vec<u8>, String> {
    let fields = build_swms_fields(data);
    fill_docx_generic(template_bytes, &fields, |xml| {
        let xml = expand_row_loop(xml, "#Tasks", "/Tasks", &data.tasks, |row, task, _i| {
            let mut r = row.to_string();
            r = r.replace("{{#Tasks}}", "");
            r = r.replace("{{/Tasks}}", "");
            r = r.replace("{{TaskName}}", &xml_escape(&task.task_name));
            r = r.replace("{{Hazards}}", &multiline_to_breaks(&task.hazards));
            r = r.replace("{{Controls}}", &multiline_to_breaks(&task.controls));
            r = r.replace("{{InitialRisk}}", &xml_escape(&task.initial_risk));
            r = r.replace("{{RiskLevel}}", &xml_escape(&task.risk_level));
            r
        })?;
        expand_row_loop(
            &xml,
            "#TaskIndex",
            "/TaskIndex",
            &data.tasks,
            |row, task, i| {
                let mut r = row.to_string();
                r = r.replace("{{#TaskIndex}}", "");
                r = r.replace("{{/TaskIndex}}", "");
                r = r.replace("{{TaskNo}}", &(i + 1).to_string());
                r = r.replace("{{TaskName}}", &xml_escape(&task.task_name));
                r
            },
        )
    })
}

/// Find the `<w:tr>` row whose text contains `open_marker` (e.g. `#Tasks`) and
/// clone it once per item, applying `substitute` to each clone. `close_marker`
/// is unused for the search (both markers may live in the same row) but is
/// kept as a parameter to make call sites self-documenting.
fn expand_row_loop<T>(
    xml: &str,
    open_marker: &str,
    _close_marker: &str,
    items: &[T],
    substitute: impl Fn(&str, &T, usize) -> String,
) -> Result<String, String> {
    let mut pos = 0;
    while pos < xml.len() {
        let rel = xml[pos..].find("<w:tr ").or_else(|| xml[pos..].find("<w:tr>"));
        let Some(tr_rel) = rel else { break };
        let tr_start = pos + tr_rel;

        let after_open = tr_start + 5;
        let Some(end_rel) = xml[after_open..].find("</w:tr>") else { break };
        let tr_end = after_open + end_rel + 7;

        let row = &xml[tr_start..tr_end];
        if extract_all_text(row).contains(open_marker) {
            let clean_row = consolidate_runs(&remove_proof_errs(row));

            let mut expanded = String::new();
            for (i, item) in items.iter().enumerate() {
                expanded.push_str(&substitute(&clean_row, item, i));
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

/// Escape a value and convert newlines to Word line breaks (`<w:br/>`) so
/// numbered hazard/control lists render one per line inside a table cell.
fn multiline_to_breaks(s: &str) -> String {
    s.split('\n')
        .map(xml_escape)
        .collect::<Vec<_>>()
        .join("</w:t><w:br/><w:t xml:space=\"preserve\">")
}

/// Fill the SWMS template and save the PDF into the job's Dropbox folder under
/// `SWMS/` (falling back to the Desktop when the folder can't be resolved).
/// Persists `swms.pdf_path` and returns the PDF path.
#[tauri::command]
pub fn export_swms_to_pdf(swms_id: i64, app: tauri::AppHandle) -> Result<String, String> {
    let template_bytes = get_template_bytes(app, "SBP SWMS Template.docx".to_string())?;
    export_swms_pdf_with_template(swms_id, template_bytes)
}

/// Shared SWMS export body (also called by the MCP `export_swms` tool, which
/// reads the template from the app-data dir instead of an AppHandle).
pub fn export_swms_pdf_with_template(
    swms_id: i64,
    template_bytes: Vec<u8>,
) -> Result<String, String> {
    let data = get_swms_export_data(swms_id)?;
    let filled = fill_swms_template(template_bytes, &data)?;

    // Prefer the job's Dropbox SWMS folder; fall back to the Desktop.
    let roots: Vec<String> = with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT value FROM app_settings WHERE key IN ('dropbox_current_root', 'dropbox_completed_root')
             ORDER BY key = 'dropbox_current_root' DESC",
        )?;
        let roots = stmt
            .query_map([], |row| row.get(0))?
            .collect::<rusqlite::Result<Vec<String>>>()?;
        Ok(roots)
    })?;
    let out_dir = match crate::paths::find_job_folder(&roots, &data.job_number) {
        Ok(folder) => {
            let dir = std::path::Path::new(&folder)
                .join("3. Site File")
                .join("5. SWMS-OHSE");
            std::fs::create_dir_all(&dir)
                .map_err(|e| format!("Failed to create {}: {}", dir.display(), e))?;
            dir
        }
        Err(_) => desktop_dir()?,
    };

    let safe_title: String = data
        .title
        .chars()
        .map(|c| if matches!(c, '/' | '\\' | ':') { '-' } else { c })
        .collect();
    let file_stem = format!("SWMS - {} - {}", data.job_number, safe_title);
    let pdf_path = convert_docx_in_dir(filled, &out_dir, &file_stem)?;

    with_db(|conn| {
        conn.execute(
            "UPDATE swms SET pdf_path = ?1, status = 'finalised', updated_at = datetime('now') WHERE id = ?2",
            params![pdf_path, swms_id],
        )?;
        Ok(())
    })?;

    Ok(pdf_path)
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
fn replace_field_map(xml: &str, fields: &HashMap<String, String>) -> String {
    let mut result = xml.to_string();
    for (key, value) in fields {
        result = result.replace(&format!("{{{{{}}}}}", key), &xml_escape(value));
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Fill the bundled SWMS template end-to-end and check every placeholder
    /// was substituted (including the repeated {{#Tasks}} row).
    #[test]
    fn swms_template_fills_completely() {
        let template =
            include_bytes!("../../resources/templates/SBP SWMS Template.docx").to_vec();
        let data = SwmsExportData {
            title: "Roof framing works".to_string(),
            activity_description: "Frame & <brace> the roof".to_string(),
            prepared_by: "C. O'Flaherty".to_string(),
            swms_date: "12/07/2026".to_string(),
            contact_name: "Jane Smith".to_string(),
            contact_position: "Site Manager".to_string(),
            contact_phone: "0400 000 000".to_string(),
            muster_point: "Site entrance".to_string(),
            fire_extinguishers: "Site shed".to_string(),
            spill_kit: "Site shed".to_string(),
            first_aid_kit: "Site office".to_string(),
            radio_channel: "Channel 3".to_string(),
            emergency_phone: "000".to_string(),
            job_name: "Smith Residence".to_string(),
            job_number: "500".to_string(),
            job_address: "1 Example St".to_string(),
            tasks: vec![
                SwmsTaskExportRow {
                    task_name: "Working at Heights".to_string(),
                    hazards: "1. Falls\n2. Falling objects".to_string(),
                    controls: "1. Guardrails\n2. Exclusion zones".to_string(),
                    initial_risk: "HIGH".to_string(),
                    risk_level: "MEDIUM".to_string(),
                },
                SwmsTaskExportRow {
                    task_name: "Manual Handling".to_string(),
                    hazards: "1. Strains".to_string(),
                    controls: "1. Team lifts".to_string(),
                    initial_risk: "MEDIUM".to_string(),
                    risk_level: "LOW".to_string(),
                },
            ],
        };

        let filled = fill_swms_template(template, &data).expect("fill should succeed");

        // Unzip word/document.xml from the result
        let mut archive =
            zip::ZipArchive::new(std::io::Cursor::new(filled)).expect("valid zip");
        let mut doc = String::new();
        std::io::Read::read_to_string(
            &mut archive.by_name("word/document.xml").expect("document.xml"),
            &mut doc,
        )
        .expect("readable xml");

        // All fields substituted (with XML escaping applied). The real SBP
        // template only maps Title/Site(JobName)/Date/PreparedBy/Contact* header
        // fields plus the task table and TOC — it has no ActivityDescription/
        // JobNo/JobAddress placeholders, so those fields in SwmsExportData are
        // unused here.
        assert!(doc.contains("Roof framing works"));
        assert!(doc.contains("Smith Residence"));
        assert!(doc.contains("C. O&apos;Flaherty") || doc.contains("C. O'Flaherty"));
        assert!(doc.contains("Jane Smith"));
        assert!(doc.contains("Site Manager"));
        assert!(doc.contains("0400 000 000"));
        assert!(doc.contains("Site entrance"));
        assert!(doc.contains("Channel 3"));
        // Both task rows expanded in the main table
        assert!(doc.contains("Working at Heights"));
        assert!(doc.contains("Manual Handling"));
        assert!(doc.contains("Guardrails"));
        // Table of contents expanded with numbered task names too (twice each:
        // once in the TOC, once in the main table)
        assert_eq!(doc.matches("Working at Heights").count(), 2);
        assert_eq!(doc.matches("Manual Handling").count(), 2);
        // Multi-line values became Word line breaks
        assert!(doc.contains("<w:br/>"));
        // No placeholder or loop marker left behind
        assert!(!doc.contains("{{"), "unsubstituted placeholder remains");
        assert!(!doc.contains("#Tasks"));
        assert!(!doc.contains("#TaskIndex"));
    }

    #[test]
    fn applescript_escaping_handles_quotes_and_backslashes() {
        assert_eq!(escape_applescript_string(r#"Say "hi""#), r#"Say \"hi\""#);
        assert_eq!(escape_applescript_string(r"C:\path"), r"C:\\path");
    }
}
