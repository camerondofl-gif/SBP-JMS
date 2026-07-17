use crate::db::connection::with_db;
use crate::models::swms::{
    AppSetting, BulkSwmsEmailResult, NewSubcontractorSwms, NewSwms, NewSwmsChecklistItem,
    NewSwmsReviewItem, NewSwmsTask, NewSwmsTaskItem, SubcontractorSwms, Swms, SwmsChecklistItem,
    SwmsReviewItem, SwmsTask, SwmsTaskItem, SwmsTaskWithItems,
};
use rusqlite::{params, Connection, Row};

// ---- Row mappers -------------------------------------------------------------

fn row_to_swms(row: &Row) -> rusqlite::Result<Swms> {
    Ok(Swms {
        id: row.get(0)?,
        job_id: row.get(1)?,
        title: row.get(2)?,
        activity_description: row.get(3)?,
        prepared_by: row.get(4)?,
        swms_date: row.get(5)?,
        contact_name: row.get(6)?,
        contact_position: row.get(7)?,
        contact_phone: row.get(8)?,
        status: row.get(9)?,
        pdf_path: row.get(10)?,
        notes: row.get(11)?,
        created_at: row.get(12)?,
        updated_at: row.get(13)?,
    })
}

fn row_to_task(row: &Row) -> rusqlite::Result<SwmsTask> {
    Ok(SwmsTask {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        sort_order: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn row_to_task_item(row: &Row) -> rusqlite::Result<SwmsTaskItem> {
    Ok(SwmsTaskItem {
        id: row.get(0)?,
        task_id: row.get(1)?,
        hazard: row.get(2)?,
        control_measure: row.get(3)?,
        initial_risk_level: row.get(4)?,
        initial_risk_score: row.get(5)?,
        risk_level: row.get(6)?,
        residual_risk_score: row.get(7)?,
        sort_order: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

fn row_to_sub_swms(row: &Row) -> rusqlite::Result<SubcontractorSwms> {
    Ok(SubcontractorSwms {
        id: row.get(0)?,
        job_id: row.get(1)?,
        supplier_id: row.get(2)?,
        supplier_name: row.get(3)?,
        subcontractor_name: row.get(4)?,
        status: row.get(5)?,
        requested_date: row.get(6)?,
        received_date: row.get(7)?,
        file_path: row.get(8)?,
        review_outcome: row.get(9)?,
        reviewed_by: row.get(10)?,
        review_date: row.get(11)?,
        notes: row.get(12)?,
        created_at: row.get(13)?,
        updated_at: row.get(14)?,
    })
}

fn row_to_checklist_item(row: &Row) -> rusqlite::Result<SwmsChecklistItem> {
    Ok(SwmsChecklistItem {
        id: row.get(0)?,
        text: row.get(1)?,
        sort_order: row.get(2)?,
        active: row.get::<_, i64>(3)? != 0,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn row_to_review_item(row: &Row) -> rusqlite::Result<SwmsReviewItem> {
    Ok(SwmsReviewItem {
        id: row.get(0)?,
        subcontractor_swms_id: row.get(1)?,
        item_text: row.get(2)?,
        result: row.get(3)?,
        notes: row.get(4)?,
        created_at: row.get(5)?,
    })
}

// ---- Fetch helpers -------------------------------------------------------------

const SWMS_COLS: &str =
    "id, job_id, title, activity_description, prepared_by, swms_date, contact_name, contact_position, contact_phone, status, pdf_path, notes, created_at, updated_at";

fn fetch_swms_by_id(conn: &Connection, id: i64) -> rusqlite::Result<Swms> {
    conn.query_row(
        &format!("SELECT {} FROM swms WHERE id = ?1", SWMS_COLS),
        params![id],
        row_to_swms,
    )
}

const SUB_SWMS_SELECT: &str = "SELECT ss.id, ss.job_id, ss.supplier_id, s.name, ss.subcontractor_name, ss.status,
        ss.requested_date, ss.received_date, ss.file_path, ss.review_outcome, ss.reviewed_by,
        ss.review_date, ss.notes, ss.created_at, ss.updated_at
 FROM subcontractor_swms ss
 LEFT JOIN suppliers s ON s.id = ss.supplier_id";

fn fetch_sub_swms_by_id(conn: &Connection, id: i64) -> rusqlite::Result<SubcontractorSwms> {
    conn.query_row(
        &format!("{} WHERE ss.id = ?1", SUB_SWMS_SELECT),
        params![id],
        row_to_sub_swms,
    )
}

fn fetch_task_by_id(conn: &Connection, id: i64) -> rusqlite::Result<SwmsTask> {
    conn.query_row(
        "SELECT id, name, description, sort_order, created_at, updated_at FROM swms_tasks WHERE id = ?1",
        params![id],
        row_to_task,
    )
}

const TASK_ITEM_COLS: &str = "id, task_id, hazard, control_measure, initial_risk_level, initial_risk_score, risk_level, residual_risk_score, sort_order, created_at, updated_at";

fn fetch_task_item_by_id(conn: &Connection, id: i64) -> rusqlite::Result<SwmsTaskItem> {
    conn.query_row(
        &format!("SELECT {} FROM swms_task_items WHERE id = ?1", TASK_ITEM_COLS),
        params![id],
        row_to_task_item,
    )
}

fn fetch_checklist_item_by_id(conn: &Connection, id: i64) -> rusqlite::Result<SwmsChecklistItem> {
    conn.query_row(
        "SELECT id, text, sort_order, active, created_at, updated_at FROM swms_checklist_items WHERE id = ?1",
        params![id],
        row_to_checklist_item,
    )
}

/// Attach items to a list of tasks (single query, grouped in memory).
fn tasks_with_items(
    conn: &Connection,
    tasks: Vec<SwmsTask>,
) -> rusqlite::Result<Vec<SwmsTaskWithItems>> {
    let mut stmt = conn.prepare(&format!(
        "SELECT {} FROM swms_task_items ORDER BY task_id, sort_order, id",
        TASK_ITEM_COLS
    ))?;
    let all_items = stmt
        .query_map([], row_to_task_item)?
        .collect::<rusqlite::Result<Vec<SwmsTaskItem>>>()?;

    Ok(tasks
        .into_iter()
        .map(|task| {
            let items = all_items
                .iter()
                .filter(|i| i.task_id == task.id)
                .cloned()
                .collect();
            SwmsTaskWithItems { task, items }
        })
        .collect())
}

// ---- SWMS CRUD ------------------------------------------------------------------

#[tauri::command]
pub fn list_swms(job_id: i64) -> Result<Vec<Swms>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(&format!(
            "SELECT {} FROM swms WHERE job_id = ?1 ORDER BY created_at DESC",
            SWMS_COLS
        ))?;
        let rows = stmt
            .query_map(params![job_id], row_to_swms)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn get_swms(id: i64) -> Result<Swms, String> {
    with_db(|conn| fetch_swms_by_id(conn, id))
}

#[tauri::command]
pub fn create_swms(swms: NewSwms) -> Result<Swms, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO swms (job_id, title, activity_description, prepared_by, swms_date,
                contact_name, contact_position, contact_phone, status, notes)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                swms.job_id,
                swms.title,
                swms.activity_description,
                swms.prepared_by,
                swms.swms_date,
                swms.contact_name,
                swms.contact_position,
                swms.contact_phone,
                swms.status,
                swms.notes,
            ],
        )?;
        let id = conn.last_insert_rowid();
        fetch_swms_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_swms(id: i64, swms: NewSwms) -> Result<Swms, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE swms SET job_id = ?1, title = ?2, activity_description = ?3, prepared_by = ?4,
                swms_date = ?5, contact_name = ?6, contact_position = ?7, contact_phone = ?8,
                status = ?9, notes = ?10, updated_at = datetime('now')
             WHERE id = ?11",
            params![
                swms.job_id,
                swms.title,
                swms.activity_description,
                swms.prepared_by,
                swms.swms_date,
                swms.contact_name,
                swms.contact_position,
                swms.contact_phone,
                swms.status,
                swms.notes,
                id,
            ],
        )?;
        fetch_swms_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_swms(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute("DELETE FROM swms WHERE id = ?1", params![id])?;
        Ok(())
    })
}

// ---- SWMS selected tasks -----------------------------------------------------------

/// Replace the full set of selected library tasks for a SWMS.
#[tauri::command]
pub fn set_swms_tasks(swms_id: i64, task_ids: Vec<i64>) -> Result<(), String> {
    with_db(|conn| {
        conn.execute(
            "DELETE FROM swms_selected_tasks WHERE swms_id = ?1",
            params![swms_id],
        )?;
        for task_id in &task_ids {
            conn.execute(
                "INSERT OR IGNORE INTO swms_selected_tasks (swms_id, task_id) VALUES (?1, ?2)",
                params![swms_id, task_id],
            )?;
        }
        conn.execute(
            "UPDATE swms SET updated_at = datetime('now') WHERE id = ?1",
            params![swms_id],
        )?;
        Ok(())
    })
}

/// The library tasks selected for a SWMS, with their hazards/controls.
#[tauri::command]
pub fn list_swms_tasks(swms_id: i64) -> Result<Vec<SwmsTaskWithItems>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT t.id, t.name, t.description, t.sort_order, t.created_at, t.updated_at
             FROM swms_tasks t
             JOIN swms_selected_tasks st ON st.task_id = t.id
             WHERE st.swms_id = ?1
             ORDER BY t.sort_order, t.id",
        )?;
        let tasks = stmt
            .query_map(params![swms_id], row_to_task)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        tasks_with_items(conn, tasks)
    })
}

// ---- Task library ---------------------------------------------------------------

#[tauri::command]
pub fn list_swms_task_library() -> Result<Vec<SwmsTaskWithItems>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, name, description, sort_order, created_at, updated_at
             FROM swms_tasks ORDER BY sort_order, id",
        )?;
        let tasks = stmt
            .query_map([], row_to_task)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        tasks_with_items(conn, tasks)
    })
}

#[tauri::command]
pub fn create_swms_task(task: NewSwmsTask) -> Result<SwmsTask, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO swms_tasks (name, description, sort_order)
             VALUES (?1, ?2, COALESCE(?3, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM swms_tasks)))",
            params![task.name, task.description, task.sort_order],
        )?;
        let id = conn.last_insert_rowid();
        fetch_task_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_swms_task(id: i64, task: NewSwmsTask) -> Result<SwmsTask, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE swms_tasks SET name = ?1, description = ?2,
                sort_order = COALESCE(?3, sort_order), updated_at = datetime('now')
             WHERE id = ?4",
            params![task.name, task.description, task.sort_order, id],
        )?;
        fetch_task_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_swms_task(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute("DELETE FROM swms_tasks WHERE id = ?1", params![id])?;
        Ok(())
    })
}

#[tauri::command]
pub fn create_swms_task_item(item: NewSwmsTaskItem) -> Result<SwmsTaskItem, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO swms_task_items (task_id, hazard, control_measure,
                initial_risk_level, initial_risk_score, risk_level, residual_risk_score, sort_order)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, COALESCE(?8,
                (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM swms_task_items WHERE task_id = ?1)))",
            params![
                item.task_id,
                item.hazard,
                item.control_measure,
                item.initial_risk_level,
                item.initial_risk_score,
                item.risk_level,
                item.residual_risk_score,
                item.sort_order,
            ],
        )?;
        let id = conn.last_insert_rowid();
        fetch_task_item_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_swms_task_item(id: i64, item: NewSwmsTaskItem) -> Result<SwmsTaskItem, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE swms_task_items SET task_id = ?1, hazard = ?2, control_measure = ?3,
                initial_risk_level = ?4, initial_risk_score = ?5, risk_level = ?6, residual_risk_score = ?7,
                sort_order = COALESCE(?8, sort_order), updated_at = datetime('now')
             WHERE id = ?9",
            params![
                item.task_id,
                item.hazard,
                item.control_measure,
                item.initial_risk_level,
                item.initial_risk_score,
                item.risk_level,
                item.residual_risk_score,
                item.sort_order,
                id,
            ],
        )?;
        fetch_task_item_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_swms_task_item(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute("DELETE FROM swms_task_items WHERE id = ?1", params![id])?;
        Ok(())
    })
}

// ---- Subcontractor SWMS ------------------------------------------------------------

#[tauri::command]
pub fn list_subcontractor_swms(job_id: i64) -> Result<Vec<SubcontractorSwms>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(&format!(
            "{} WHERE ss.job_id = ?1 ORDER BY ss.created_at DESC",
            SUB_SWMS_SELECT
        ))?;
        let rows = stmt
            .query_map(params![job_id], row_to_sub_swms)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn get_subcontractor_swms(id: i64) -> Result<SubcontractorSwms, String> {
    with_db(|conn| fetch_sub_swms_by_id(conn, id))
}

#[tauri::command]
pub fn create_subcontractor_swms(sub: NewSubcontractorSwms) -> Result<SubcontractorSwms, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO subcontractor_swms (job_id, supplier_id, subcontractor_name, status, requested_date, received_date, notes)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                sub.job_id,
                sub.supplier_id,
                sub.subcontractor_name,
                sub.status,
                sub.requested_date,
                sub.received_date,
                sub.notes,
            ],
        )?;
        let id = conn.last_insert_rowid();
        fetch_sub_swms_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_subcontractor_swms(
    id: i64,
    sub: NewSubcontractorSwms,
) -> Result<SubcontractorSwms, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE subcontractor_swms SET job_id = ?1, supplier_id = ?2, subcontractor_name = ?3,
                status = ?4, requested_date = ?5, received_date = ?6, notes = ?7,
                updated_at = datetime('now')
             WHERE id = ?8",
            params![
                sub.job_id,
                sub.supplier_id,
                sub.subcontractor_name,
                sub.status,
                sub.requested_date,
                sub.received_date,
                sub.notes,
                id,
            ],
        )?;
        fetch_sub_swms_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_subcontractor_swms(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute(
            "DELETE FROM subcontractor_swms WHERE id = ?1",
            params![id],
        )?;
        Ok(())
    })
}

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

// ---- Review checklist template --------------------------------------------------------

#[tauri::command]
pub fn list_swms_checklist_items() -> Result<Vec<SwmsChecklistItem>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, text, sort_order, active, created_at, updated_at
             FROM swms_checklist_items ORDER BY sort_order, id",
        )?;
        let rows = stmt
            .query_map([], row_to_checklist_item)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    })
}

#[tauri::command]
pub fn create_swms_checklist_item(item: NewSwmsChecklistItem) -> Result<SwmsChecklistItem, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO swms_checklist_items (text, sort_order, active)
             VALUES (?1, COALESCE(?2, (SELECT COALESCE(MAX(sort_order), 0) + 1 FROM swms_checklist_items)), COALESCE(?3, 1))",
            params![item.text, item.sort_order, item.active.map(|a| a as i64)],
        )?;
        let id = conn.last_insert_rowid();
        fetch_checklist_item_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_swms_checklist_item(
    id: i64,
    item: NewSwmsChecklistItem,
) -> Result<SwmsChecklistItem, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE swms_checklist_items SET text = ?1, sort_order = COALESCE(?2, sort_order),
                active = COALESCE(?3, active), updated_at = datetime('now')
             WHERE id = ?4",
            params![item.text, item.sort_order, item.active.map(|a| a as i64), id],
        )?;
        fetch_checklist_item_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_swms_checklist_item(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute(
            "DELETE FROM swms_checklist_items WHERE id = ?1",
            params![id],
        )?;
        Ok(())
    })
}

// ---- Reviews ---------------------------------------------------------------------------

/// Save a review: snapshots the checklist item texts + results, records the outcome
/// on the subcontractor SWMS, and flips its status to approved/rejected.
#[tauri::command]
pub fn save_swms_review(
    subcontractor_swms_id: i64,
    outcome: String,
    reviewed_by: Option<String>,
    items: Vec<NewSwmsReviewItem>,
) -> Result<SubcontractorSwms, String> {
    if outcome != "approved" && outcome != "rejected" {
        return Err("outcome must be 'approved' or 'rejected'".to_string());
    }
    with_db(|conn| {
        // Re-review replaces the previous snapshot.
        conn.execute(
            "DELETE FROM subcontractor_swms_review_items WHERE subcontractor_swms_id = ?1",
            params![subcontractor_swms_id],
        )?;
        for item in &items {
            conn.execute(
                "INSERT INTO subcontractor_swms_review_items (subcontractor_swms_id, item_text, result, notes)
                 VALUES (?1, ?2, ?3, ?4)",
                params![subcontractor_swms_id, item.item_text, item.result, item.notes],
            )?;
        }
        conn.execute(
            "UPDATE subcontractor_swms SET status = ?1, review_outcome = ?1, reviewed_by = ?2,
                review_date = date('now'), updated_at = datetime('now')
             WHERE id = ?3",
            params![outcome, reviewed_by, subcontractor_swms_id],
        )?;
        fetch_sub_swms_by_id(conn, subcontractor_swms_id)
    })
}

#[tauri::command]
pub fn list_swms_review_items(
    subcontractor_swms_id: i64,
) -> Result<Vec<SwmsReviewItem>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, subcontractor_swms_id, item_text, result, notes, created_at
             FROM subcontractor_swms_review_items
             WHERE subcontractor_swms_id = ?1 ORDER BY id",
        )?;
        let rows = stmt
            .query_map(params![subcontractor_swms_id], row_to_review_item)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    })
}

// ---- App settings ---------------------------------------------------------------------

#[tauri::command]
pub fn get_setting(key: String) -> Result<Option<String>, String> {
    with_db(|conn| {
        use rusqlite::OptionalExtension;
        conn.query_row(
            "SELECT value FROM app_settings WHERE key = ?1",
            params![key],
            |row| row.get(0),
        )
        .optional()
    })
}

#[tauri::command]
pub fn set_setting(key: String, value: String) -> Result<(), String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO app_settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
            params![key, value],
        )?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_settings() -> Result<Vec<AppSetting>, String> {
    with_db(|conn| {
        let mut stmt =
            conn.prepare("SELECT key, value, updated_at FROM app_settings ORDER BY key")?;
        let rows = stmt
            .query_map([], |row| {
                Ok(AppSetting {
                    key: row.get(0)?,
                    value: row.get(1)?,
                    updated_at: row.get(2)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    })
}

// ---- Dropbox job folder resolution ------------------------------------------------------

/// Read the configured Dropbox project roots (current first, then completed).
pub fn dropbox_roots(conn: &Connection) -> Vec<String> {
    let mut roots: Vec<String> = Vec::new();
    for key in ["dropbox_current_root", "dropbox_completed_root"] {
        use rusqlite::OptionalExtension;
        if let Ok(Some(v)) = conn
            .query_row(
                "SELECT value FROM app_settings WHERE key = ?1",
                params![key],
                |row| row.get::<_, String>(0),
            )
            .optional()
        {
            roots.push(v);
        }
    }
    roots
}

/// Find a job's Dropbox project folder by job number using the configured roots.
pub fn resolve_job_folder_impl(conn: &Connection, job_number: &str) -> Result<String, String> {
    crate::paths::find_job_folder(&dropbox_roots(conn), job_number)
}

/// Resolve the Dropbox project folder for a job (by job id).
#[tauri::command]
pub fn resolve_job_folder(job_id: i64) -> Result<String, String> {
    let job_number: String = with_db(|conn| {
        conn.query_row(
            "SELECT job_number FROM jobs WHERE id = ?1",
            params![job_id],
            |row| row.get(0),
        )
    })?;
    with_db(|conn| Ok(resolve_job_folder_impl(conn, &job_number)))?
}

// ---- File storage & shell integration ----------------------------------------------------

/// Open a native file picker (osascript, matching the app's existing shell-out
/// pattern) and return the chosen path, or Ok(None) if the user cancelled.
fn pick_file_via_osascript() -> Result<Option<String>, String> {
    let output = std::process::Command::new("osascript")
        .args(["-e", "POSIX path of (choose file with prompt \"Select the subcontractor SWMS file\")"])
        .output()
        .map_err(|e| format!("Failed to open file picker: {}", e))?;
    if !output.status.success() {
        // osascript exits non-zero when the user cancels the dialog.
        return Ok(None);
    }
    let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if path.is_empty() {
        Ok(None)
    } else {
        Ok(Some(path))
    }
}

/// Pick a file and store it in the job's Dropbox folder under
/// `SWMS/Subcontractor SWMS/`. Marks the record received and returns the
/// stored path, or None if the user cancelled the picker.
#[tauri::command]
pub fn pick_and_store_subcontractor_swms(sub_id: i64) -> Result<Option<String>, String> {
    // Resolve the destination folder before showing the picker so a missing
    // Dropbox folder fails fast.
    let job_folder = with_db(|conn| {
        let job_number: String = conn.query_row(
            "SELECT j.job_number FROM subcontractor_swms ss JOIN jobs j ON j.id = ss.job_id WHERE ss.id = ?1",
            params![sub_id],
            |row| row.get(0),
        )?;
        Ok(resolve_job_folder_impl(conn, &job_number))
    })??;

    let Some(source) = pick_file_via_osascript()? else {
        return Ok(None);
    };

    let dest_dir = std::path::Path::new(&job_folder)
        .join("3. Site File")
        .join("5. SWMS-OHSE")
        .join("Subcontractor SWMS");
    std::fs::create_dir_all(&dest_dir)
        .map_err(|e| format!("Failed to create {}: {}", dest_dir.display(), e))?;

    let file_name = std::path::Path::new(&source)
        .file_name()
        .ok_or("Selected path has no file name")?
        .to_string_lossy()
        .into_owned();
    let dest = dest_dir.join(&file_name);
    std::fs::copy(&source, &dest)
        .map_err(|e| format!("Failed to copy file into Dropbox folder: {}", e))?;

    let dest_str = dest.to_string_lossy().into_owned();
    with_db(|conn| {
        conn.execute(
            "UPDATE subcontractor_swms SET file_path = ?1, status = 'received',
                received_date = date('now'), updated_at = datetime('now')
             WHERE id = ?2",
            params![dest_str, sub_id],
        )?;
        Ok(())
    })?;

    Ok(Some(dest_str))
}

/// Open a stored file (or folder) with the macOS default application.
#[tauri::command]
pub fn open_path(path: String) -> Result<(), String> {
    if !std::path::Path::new(&path).exists() {
        return Err(format!("File not found: {}", path));
    }
    std::process::Command::new("open")
        .arg(&path)
        .spawn()
        .map_err(|e| format!("Failed to open: {}", e))?;
    Ok(())
}

/// Minimal percent-encoding for mailto: subject/body values.
fn encode_mailto_component(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 3);
    for byte in s.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char)
            }
            _ => out.push_str(&format!("%{:02X}", byte)),
        }
    }
    out
}

/// Compose a SWMS request email in the user's default mail app and mark the
/// record as requested.
#[tauri::command]
pub fn open_swms_request_email(sub_id: i64) -> Result<(), String> {
    let (job_name, job_number, address, email, contact, sub_name) = with_db(|conn| {
        conn.query_row(
            "SELECT j.name, j.job_number, j.address,
                    COALESCE(s.email, ''), COALESCE(s.contact_name, ''),
                    COALESCE(ss.subcontractor_name, s.name, '')
             FROM subcontractor_swms ss
             JOIN jobs j ON j.id = ss.job_id
             LEFT JOIN suppliers s ON s.id = ss.supplier_id
             WHERE ss.id = ?1",
            params![sub_id],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, String>(5)?,
                ))
            },
        )
    })?;

    let greeting = if contact.is_empty() {
        "Hi,".to_string()
    } else {
        format!("Hi {},", contact)
    };
    let subject = format!("SWMS required — {} ({})", job_name, job_number);
    let body = format!(
        "{}\n\nPlease provide your Safe Work Method Statement (SWMS) for your works on the following project before commencing on site:\n\nProject: {} ({})\nAddress: {}\nSubcontractor: {}\n\nPlease reply to this email with your current, signed SWMS covering your scope of works.\n\nThanks,",
        greeting, job_name, job_number, address, sub_name
    );
    let url = format!(
        "mailto:{}?subject={}&body={}",
        email,
        encode_mailto_component(&subject),
        encode_mailto_component(&body)
    );

    // Open with Outlook specifically rather than the system default mail app.
    std::process::Command::new("open")
        .args(["-a", "Microsoft Outlook", &url])
        .spawn()
        .map_err(|e| format!("Failed to open Outlook: {}", e))?;

    // Stamp requested_date if missing; leave later statuses (received etc.) intact.
    with_db(|conn| {
        conn.execute(
            "UPDATE subcontractor_swms SET requested_date = COALESCE(requested_date, date('now')),
                updated_at = datetime('now')
             WHERE id = ?1",
            params![sub_id],
        )?;
        Ok(())
    })
}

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

    let (url, emailed_ids, skipped) = with_db(|conn| {
        let mut recipients: Vec<String> = Vec::new();
        let mut emailed_ids: Vec<i64> = Vec::new();
        let mut emailed_names: Vec<String> = Vec::new();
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
                emailed_names.push(name);
            }
        }

        if recipients.is_empty() {
            return Ok((String::new(), emailed_ids, skipped));
        }

        let subject = if follow_up {
            format!("Follow-up: SWMS required — {} ({})", job_name, job_number)
        } else {
            format!("SWMS required — {} ({})", job_name, job_number)
        };
        // A single recipient gets a per-contact greeting (matching the
        // single-request email); more than one recipient gets "Hi all,".
        let greeting = if emailed_names.len() == 1 {
            format!("Hi {},", emailed_names[0])
        } else {
            "Hi all,".to_string()
        };
        let body = if follow_up {
            format!(
                "{}\n\nFollowing up on our SWMS request for the following project — please provide your Safe Work Method Statement (SWMS) before commencing on site if you haven't already:\n\nProject: {} ({})\n\nPlease reply to this email with your current, signed SWMS covering your scope of works.\n\nThanks,",
                greeting, job_name, job_number
            )
        } else {
            format!(
                "{}\n\nPlease provide your Safe Work Method Statement (SWMS) for your works on the following project before commencing on site:\n\nProject: {} ({})\n\nPlease reply to this email with your current, signed SWMS covering your scope of works.\n\nThanks,",
                greeting, job_name, job_number
            )
        };

        let url = format!(
            "mailto:{}?subject={}&body={}",
            recipients.join(","),
            encode_mailto_component(&subject),
            encode_mailto_component(&body)
        );

        Ok((url, emailed_ids, skipped))
    })?;

    if emailed_ids.is_empty() {
        return Ok(BulkSwmsEmailResult { skipped });
    }

    std::process::Command::new("open")
        .args(["-a", "Microsoft Outlook", &url])
        .spawn()
        .map_err(|e| format!("Failed to open Outlook: {}", e))?;

    with_db(|conn| {
        for &id in &emailed_ids {
            conn.execute(
                "UPDATE subcontractor_swms SET requested_date = COALESCE(requested_date, date('now')),
                    updated_at = datetime('now')
                 WHERE id = ?1",
                params![id],
            )?;
        }
        Ok(())
    })?;

    Ok(BulkSwmsEmailResult { skipped })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mailto_encoding_escapes_reserved_chars() {
        assert_eq!(encode_mailto_component("a b&c"), "a%20b%26c");
        assert_eq!(encode_mailto_component("safe-chars_.~"), "safe-chars_.~");
    }

    #[test]
    fn resolve_job_folder_matches_by_job_number() {
        let dir = std::env::temp_dir().join(format!("swms-test-{}", std::process::id()));
        let current = dir.join("current");
        std::fs::create_dir_all(current.join("500 - Smith Residence")).unwrap();
        std::fs::create_dir_all(current.join("501 - Jones Extension")).unwrap();

        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));",
        )
        .unwrap();
        conn.execute(
            "INSERT INTO app_settings (key, value) VALUES ('dropbox_current_root', ?1)",
            params![current.to_string_lossy()],
        )
        .unwrap();

        let found = resolve_job_folder_impl(&conn, "501").unwrap();
        assert!(found.ends_with("501 - Jones Extension"));
        assert!(resolve_job_folder_impl(&conn, "999").is_err());

        std::fs::remove_dir_all(&dir).ok();
    }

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
}
