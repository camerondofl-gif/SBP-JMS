use crate::db::connection::with_db;
use crate::models::programme::{
    BulkTaskUpdate, NewProgrammeTask, NewProgrammeVersion, NewTaskDependency, ProgrammeTask,
    ProgrammeVersion, TaskDependency,
};
use rusqlite::{params, Connection, Row};

// ─── Row mappers ─────────────────────────────────────────────────────────────

fn row_to_version(row: &Row) -> rusqlite::Result<ProgrammeVersion> {
    Ok(ProgrammeVersion {
        id: row.get(0)?,
        job_id: row.get(1)?,
        name: row.get(2)?,
        description: row.get(3)?,
        display_order: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

fn row_to_task_no_deps(row: &Row) -> rusqlite::Result<ProgrammeTask> {
    Ok(ProgrammeTask {
        id: row.get(0)?,
        version_id: row.get(1)?,
        name: row.get(2)?,
        task_type: row.get(3)?,
        start_date: row.get(4)?,
        end_date: row.get(5)?,
        bar_color: row.get(6)?,
        is_bold: row.get::<_, i64>(7)? != 0,
        is_italic: row.get::<_, i64>(8)? != 0,
        is_underline: row.get::<_, i64>(9)? != 0,
        supplier_id: row.get(10)?,
        parent_id: row.get(11)?,
        display_order: row.get(12)?,
        collapsed: row.get::<_, i64>(13)? != 0,
        created_at: row.get(14)?,
        updated_at: row.get(15)?,
        dependencies: vec![],
    })
}

fn row_to_dependency(row: &Row) -> rusqlite::Result<TaskDependency> {
    Ok(TaskDependency {
        id: row.get(0)?,
        task_id: row.get(1)?,
        depends_on_id: row.get(2)?,
        lag_days: row.get(3)?,
        dependency_type: row.get::<_, Option<String>>(4)?.unwrap_or_else(|| "FS".to_string()),
    })
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

fn fetch_version_by_id(conn: &Connection, id: i64) -> rusqlite::Result<ProgrammeVersion> {
    conn.query_row(
        "SELECT id, job_id, name, description, display_order, created_at, updated_at
         FROM programme_versions WHERE id = ?1",
        params![id],
        row_to_version,
    )
}

fn fetch_task_by_id(conn: &Connection, id: i64) -> rusqlite::Result<ProgrammeTask> {
    let mut task = conn.query_row(
        "SELECT id, version_id, name, task_type, start_date, end_date, bar_color,
                is_bold, is_italic, is_underline, supplier_id, parent_id,
                display_order, collapsed, created_at, updated_at
         FROM programme_tasks WHERE id = ?1",
        params![id],
        row_to_task_no_deps,
    )?;
    task.dependencies = fetch_dependencies_for_task(conn, id)?;
    Ok(task)
}

fn fetch_dependencies_for_task(
    conn: &Connection,
    task_id: i64,
) -> rusqlite::Result<Vec<TaskDependency>> {
    let mut stmt = conn.prepare(
        "SELECT id, task_id, depends_on_id, lag_days, dependency_type FROM task_dependencies WHERE task_id = ?1",
    )?;
    let result = stmt.query_map(params![task_id], row_to_dependency)?
        .collect();
    result
}

// ─── Version commands ─────────────────────────────────────────────────────────

#[tauri::command]
pub fn list_programme_versions(job_id: i64) -> Result<Vec<ProgrammeVersion>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, job_id, name, description, display_order, created_at, updated_at
             FROM programme_versions WHERE job_id = ?1 ORDER BY display_order, id",
        )?;
        let result = stmt.query_map(params![job_id], row_to_version)?
            .collect::<rusqlite::Result<Vec<_>>>();
        result
    })
}

#[tauri::command]
pub fn create_programme_version(
    version: NewProgrammeVersion,
) -> Result<ProgrammeVersion, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO programme_versions (job_id, name, description, display_order)
             VALUES (?1, ?2, ?3, ?4)",
            params![version.job_id, version.name, version.description, version.display_order],
        )?;
        let id = conn.last_insert_rowid();
        fetch_version_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_programme_version(
    id: i64,
    version: NewProgrammeVersion,
) -> Result<ProgrammeVersion, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE programme_versions
             SET name = ?1, description = ?2, display_order = ?3,
                 updated_at = datetime('now')
             WHERE id = ?4",
            params![version.name, version.description, version.display_order, id],
        )?;
        fetch_version_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_programme_version(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute("DELETE FROM programme_versions WHERE id = ?1", params![id])?;
        Ok(())
    })
}

#[tauri::command]
pub fn duplicate_programme_version(id: i64, new_name: String) -> Result<ProgrammeVersion, String> {
    with_db(|conn| {
        // Get the source version
        let src = fetch_version_by_id(conn, id)?;

        // Create new version
        conn.execute(
            "INSERT INTO programme_versions (job_id, name, description, display_order)
             VALUES (?1, ?2, ?3, ?4)",
            params![src.job_id, new_name, src.description, src.display_order + 1.0],
        )?;
        let new_version_id = conn.last_insert_rowid();

        // Copy tasks, keeping track of old_id → new_id for dependency remapping
        let mut old_tasks_stmt = conn.prepare(
            "SELECT id, name, task_type, start_date, end_date, bar_color,
                    is_bold, is_italic, is_underline, supplier_id, parent_id,
                    display_order, collapsed
             FROM programme_tasks WHERE version_id = ?1 ORDER BY id",
        )?;
        let old_tasks: Vec<(i64, String, String, String, String, Option<String>, i64, i64, i64, Option<i64>, Option<i64>, f64, i64)> = old_tasks_stmt
            .query_map(params![id], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, Option<String>>(5)?,
                    row.get::<_, i64>(6)?,
                    row.get::<_, i64>(7)?,
                    row.get::<_, i64>(8)?,
                    row.get::<_, Option<i64>>(9)?,
                    row.get::<_, Option<i64>>(10)?,
                    row.get::<_, f64>(11)?,
                    row.get::<_, i64>(12)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        // First pass: insert all tasks (parent_id remapping in second pass)
        let mut id_map: Vec<(i64, i64)> = Vec::new(); // (old_id, new_id)
        for (old_id, name, task_type, start_date, end_date, bar_color,
             is_bold, is_italic, is_underline, supplier_id, _parent_id,
             display_order, collapsed) in &old_tasks
        {
            conn.execute(
                "INSERT INTO programme_tasks
                 (version_id, name, task_type, start_date, end_date, bar_color,
                  is_bold, is_italic, is_underline, supplier_id, parent_id,
                  display_order, collapsed)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, NULL, ?11, ?12)",
                params![
                    new_version_id, name, task_type, start_date, end_date, bar_color,
                    is_bold, is_italic, is_underline, supplier_id,
                    display_order, collapsed
                ],
            )?;
            id_map.push((*old_id, conn.last_insert_rowid()));
        }

        // Second pass: fix parent_id references
        for (old_id, name, task_type, start_date, end_date, bar_color,
             is_bold, is_italic, is_underline, supplier_id, parent_id,
             display_order, collapsed) in &old_tasks
        {
            let _ = (name, task_type, start_date, end_date, bar_color, is_bold,
                     is_italic, is_underline, supplier_id, display_order, collapsed);
            if let Some(old_parent) = parent_id {
                if let Some(&(_, new_parent)) = id_map.iter().find(|(o, _)| o == old_parent) {
                    let new_id = id_map.iter().find(|(o, _)| o == old_id).map(|(_, n)| *n);
                    if let Some(nid) = new_id {
                        conn.execute(
                            "UPDATE programme_tasks SET parent_id = ?1 WHERE id = ?2",
                            params![new_parent, nid],
                        )?;
                    }
                }
            }
        }

        // Copy dependencies with remapped IDs
        let mut deps_stmt = conn.prepare(
            "SELECT td.task_id, td.depends_on_id, td.lag_days, td.dependency_type
             FROM task_dependencies td
             JOIN programme_tasks pt ON pt.id = td.task_id
             WHERE pt.version_id = ?1",
        )?;
        let deps: Vec<(i64, i64, i64, String)> = deps_stmt
            .query_map(params![id], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get::<_, Option<String>>(3)?.unwrap_or_else(|| "FS".to_string())))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        for (old_task_id, old_dep_id, lag_days, dependency_type) in deps {
            let new_task_id = id_map.iter().find(|(o, _)| *o == old_task_id).map(|(_, n)| *n);
            let new_dep_id = id_map.iter().find(|(o, _)| *o == old_dep_id).map(|(_, n)| *n);
            if let (Some(ntid), Some(ndid)) = (new_task_id, new_dep_id) {
                conn.execute(
                    "INSERT OR IGNORE INTO task_dependencies (task_id, depends_on_id, lag_days, dependency_type)
                     VALUES (?1, ?2, ?3, ?4)",
                    params![ntid, ndid, lag_days, dependency_type],
                )?;
            }
        }

        fetch_version_by_id(conn, new_version_id)
    })
}

// ─── Task commands ────────────────────────────────────────────────────────────

#[tauri::command]
pub fn list_programme_tasks(version_id: i64) -> Result<Vec<ProgrammeTask>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, version_id, name, task_type, start_date, end_date, bar_color,
                    is_bold, is_italic, is_underline, supplier_id, parent_id,
                    display_order, collapsed, created_at, updated_at
             FROM programme_tasks WHERE version_id = ?1 ORDER BY display_order, id",
        )?;
        let mut tasks: Vec<ProgrammeTask> = stmt
            .query_map(params![version_id], row_to_task_no_deps)?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        // Attach dependencies
        for task in &mut tasks {
            task.dependencies = fetch_dependencies_for_task(conn, task.id)?;
        }
        Ok(tasks)
    })
}

#[tauri::command]
pub fn create_programme_task(task: NewProgrammeTask) -> Result<ProgrammeTask, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO programme_tasks
             (version_id, name, task_type, start_date, end_date, bar_color,
              is_bold, is_italic, is_underline, supplier_id, parent_id,
              display_order, collapsed)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![
                task.version_id, task.name, task.task_type,
                task.start_date, task.end_date, task.bar_color,
                task.is_bold as i64, task.is_italic as i64, task.is_underline as i64,
                task.supplier_id, task.parent_id,
                task.display_order, task.collapsed as i64
            ],
        )?;
        let id = conn.last_insert_rowid();
        fetch_task_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_programme_task(id: i64, task: NewProgrammeTask) -> Result<ProgrammeTask, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE programme_tasks
             SET name = ?1, task_type = ?2, start_date = ?3, end_date = ?4,
                 bar_color = ?5, is_bold = ?6, is_italic = ?7, is_underline = ?8,
                 supplier_id = ?9, parent_id = ?10, display_order = ?11,
                 collapsed = ?12, updated_at = datetime('now')
             WHERE id = ?13",
            params![
                task.name, task.task_type, task.start_date, task.end_date,
                task.bar_color, task.is_bold as i64, task.is_italic as i64,
                task.is_underline as i64, task.supplier_id, task.parent_id,
                task.display_order, task.collapsed as i64, id
            ],
        )?;
        fetch_task_by_id(conn, id)
    })
}

#[tauri::command]
pub fn bulk_update_programme_tasks(updates: Vec<BulkTaskUpdate>) -> Result<(), String> {
    with_db(|conn| {
        for update in updates {
            conn.execute(
                "UPDATE programme_tasks
                 SET name = ?1, task_type = ?2, start_date = ?3, end_date = ?4,
                     bar_color = ?5, is_bold = ?6, is_italic = ?7, is_underline = ?8,
                     supplier_id = ?9, parent_id = ?10, display_order = ?11,
                     collapsed = ?12, updated_at = datetime('now')
                 WHERE id = ?13",
                params![
                    update.task.name, update.task.task_type,
                    update.task.start_date, update.task.end_date,
                    update.task.bar_color,
                    update.task.is_bold as i64, update.task.is_italic as i64,
                    update.task.is_underline as i64,
                    update.task.supplier_id, update.task.parent_id,
                    update.task.display_order, update.task.collapsed as i64,
                    update.id
                ],
            )?;
        }
        Ok(())
    })
}

#[tauri::command]
pub fn delete_programme_task(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute("DELETE FROM programme_tasks WHERE id = ?1", params![id])?;
        Ok(())
    })
}

// ─── Dependency commands ──────────────────────────────────────────────────────

#[tauri::command]
pub fn add_task_dependency(dep: NewTaskDependency) -> Result<TaskDependency, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT OR IGNORE INTO task_dependencies (task_id, depends_on_id, lag_days, dependency_type)
             VALUES (?1, ?2, ?3, ?4)",
            params![dep.task_id, dep.depends_on_id, dep.lag_days, dep.dependency_type],
        )?;
        let id = conn.last_insert_rowid();
        conn.query_row(
            "SELECT id, task_id, depends_on_id, lag_days, dependency_type FROM task_dependencies WHERE id = ?1",
            params![id],
            row_to_dependency,
        )
    })
}

#[tauri::command]
pub fn update_task_dependency(id: i64, lag_days: i64, dependency_type: String) -> Result<TaskDependency, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE task_dependencies SET lag_days = ?1, dependency_type = ?2 WHERE id = ?3",
            params![lag_days, dependency_type, id],
        )?;
        conn.query_row(
            "SELECT id, task_id, depends_on_id, lag_days, dependency_type FROM task_dependencies WHERE id = ?1",
            params![id],
            row_to_dependency,
        )
    })
}

#[tauri::command]
pub fn delete_task_dependency(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute("DELETE FROM task_dependencies WHERE id = ?1", params![id])?;
        Ok(())
    })
}
