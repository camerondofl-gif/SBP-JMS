use rusqlite::Connection;
use std::path::PathBuf;
use std::sync::Mutex;

pub static DB: Mutex<Option<Connection>> = Mutex::new(None);

pub fn initialize(app_data_dir: PathBuf) -> Result<(), rusqlite::Error> {
    let db_path = app_data_dir.join("sbp-jms.db");
    let conn = Connection::open(&db_path)?;
    // busy_timeout lets a second process (e.g. the MCP server in ../mcp) wait for a
    // lock instead of failing with SQLITE_BUSY when the app and server write concurrently.
    conn.execute_batch(
        "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;",
    )?;

    let table_exists: bool = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='jobs'",
            [],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0) > 0;

    if !table_exists {
        let sql = include_str!("../../../database/migrations/001_init.sql");
        conn.execute_batch(sql)?;
    }

    // Idempotent schema updates for existing databases
    let _ = conn.execute("ALTER TABLE purchase_orders ADD COLUMN supplier_invoice_ref TEXT", []);
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS receipts (
          id INTEGER PRIMARY KEY,
          purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
          invoice_reference TEXT,
          date TEXT NOT NULL,
          total_ex_tax REAL NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE IF NOT EXISTS receipt_line_items (
          id INTEGER PRIMARY KEY,
          receipt_id INTEGER NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
          line_item_id INTEGER NOT NULL REFERENCES line_items(id) ON DELETE CASCADE,
          quantity REAL NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );",
    )?;

    // Programme feature tables
    let sql_programme = include_str!("../../../database/migrations/002_programme.sql");
    conn.execute_batch(sql_programme)?;

    // Add dependency_type column if not present (idempotent)
    let _ = conn.execute(
        "ALTER TABLE task_dependencies ADD COLUMN dependency_type TEXT NOT NULL DEFAULT 'FS'",
        [],
    );

    // If the table was previously created with a CHECK constraint that excludes 'SF',
    // recreate it without the constraint so all four dependency types are supported.
    let table_sql: String = conn
        .query_row(
            "SELECT COALESCE(sql,'') FROM sqlite_master WHERE type='table' AND name='task_dependencies'",
            [],
            |row| row.get(0),
        )
        .unwrap_or_default();
    if table_sql.contains("dependency_type IN") && !table_sql.contains("'SF'") {
        conn.execute_batch(
            "PRAGMA foreign_keys=OFF;
             CREATE TABLE task_dependencies_new (
               id              INTEGER PRIMARY KEY,
               task_id         INTEGER NOT NULL REFERENCES programme_tasks(id) ON DELETE CASCADE,
               depends_on_id   INTEGER NOT NULL REFERENCES programme_tasks(id) ON DELETE CASCADE,
               lag_days        INTEGER NOT NULL DEFAULT 0,
               dependency_type TEXT NOT NULL DEFAULT 'FS',
               created_at      TEXT NOT NULL DEFAULT (datetime('now')),
               UNIQUE(task_id, depends_on_id)
             );
             INSERT INTO task_dependencies_new SELECT * FROM task_dependencies;
             DROP TABLE task_dependencies;
             ALTER TABLE task_dependencies_new RENAME TO task_dependencies;
             PRAGMA foreign_keys=ON;",
        )?;
    }

    // SWMS feature tables
    let sql_swms = include_str!("../../../database/migrations/004_swms.sql");
    conn.execute_batch(sql_swms)?;

    // Idempotent schema updates for existing SWMS installs (risk-before-controls fields).
    let _ = conn.execute(
        "ALTER TABLE swms_task_items ADD COLUMN initial_risk_level TEXT",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE swms_task_items ADD COLUMN initial_risk_score TEXT",
        [],
    );
    let _ = conn.execute(
        "ALTER TABLE swms_task_items ADD COLUMN residual_risk_score TEXT",
        [],
    );
    let _ = conn.execute("ALTER TABLE swms ADD COLUMN contact_name TEXT", []);
    let _ = conn.execute("ALTER TABLE swms ADD COLUMN contact_position TEXT", []);
    let _ = conn.execute("ALTER TABLE swms ADD COLUMN contact_phone TEXT", []);

    // Emergency Response Preparedness is job-specific (set once on the job's SWMS
    // screen, applied to every SWMS for that job) rather than per-SWMS, so it lives
    // on `jobs`, not `swms`. The old per-SWMS columns above are left in place but
    // unused so existing rows aren't disturbed.
    let _ = conn.execute("ALTER TABLE jobs ADD COLUMN muster_point TEXT", []);
    let _ = conn.execute("ALTER TABLE jobs ADD COLUMN fire_extinguishers TEXT", []);
    let _ = conn.execute("ALTER TABLE jobs ADD COLUMN spill_kit TEXT", []);
    let _ = conn.execute("ALTER TABLE jobs ADD COLUMN first_aid_kit TEXT", []);
    let _ = conn.execute("ALTER TABLE jobs ADD COLUMN radio_channel TEXT", []);
    let _ = conn.execute("ALTER TABLE jobs ADD COLUMN emergency_phone TEXT", []);

    seed_swms_defaults(&conn)?;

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

    *DB.lock().unwrap() = Some(conn);
    Ok(())
}

/// Seed SWMS defaults (Dropbox roots, task library, review checklist).
/// Idempotent: each block only inserts when its table/key is empty, so user
/// edits and deletions are never overwritten on later launches.
fn seed_swms_defaults(conn: &Connection) -> Result<(), rusqlite::Error> {
    // Dropbox project roots used to locate a job's folder by job number.
    conn.execute(
        "INSERT OR IGNORE INTO app_settings (key, value) VALUES
           ('dropbox_current_root', '/Users/cameronoflaherty/SBP Dropbox/3. SBP VIC/Projects/Current projects'),
           ('dropbox_completed_root', '/Users/cameronoflaherty/SBP Dropbox/3. SBP VIC/Projects/z. Completed Projects')",
        [],
    )?;

    // Task library seed v5: replaces the earlier starter set with the 36 job steps
    // and their hazards/controls transcribed from SBP's standard company SWMS
    // (SBP VIC SWMS.doc). Each source table row becomes one or more task_items:
    // - When a row's hazard count equals its control count (verified against the
    //   source doc — e.g. Demolition's "Electrical tools and equipment" row pairs
    //   hazard[i] with control[i] one-to-one), it's split into that many items,
    //   each with its own single hazard + single control.
    // - Otherwise the controls address the whole hazard group collectively (no
    //   clean 1:1 mapping exists), so the row stays one item with every hazard/
    //   control phrase as its own bullet line — NOT duplicated per hazard.
    // Every item carries its row's initial/residual risk level+score. A handful
    // of source rows (the procedural steps "Risk Assessment" through "Leaving
    // the work area", plus one row under "Loading of Trolleys") have no risk
    // score in the original document and stay NULL — there's nothing to seed
    // there. Gated on a version marker (not a COUNT check) so it runs exactly
    // once per version and later user edits/deletions are never overwritten.
    let seeded_v5: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM app_settings WHERE key = 'swms_task_library_version' AND value = '5'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if seeded_v5 == 0 {
        conn.execute("DELETE FROM swms_tasks", [])?; // cascades to swms_task_items
        let sql_seed = include_str!("../../../database/seeds/swms_task_library_v5.sql");
        conn.execute_batch(sql_seed)?;
        conn.execute(
            "INSERT INTO app_settings (key, value) VALUES ('swms_task_library_version', '5')
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
            [],
        )?;
    }

    let checklist_empty: i64 =
        conn.query_row("SELECT COUNT(*) FROM swms_checklist_items", [], |r| r.get(0))?;
    if checklist_empty == 0 {
        conn.execute_batch(
            "INSERT INTO swms_checklist_items (text, sort_order) VALUES
               ('SWMS identifies the specific high-risk construction work being performed', 1),
               ('Company name, ABN and project details are completed', 2),
               ('All tasks relevant to the subcontractor''s scope are listed', 3),
               ('Hazards are identified for each task', 4),
               ('Control measures follow the hierarchy of controls', 5),
               ('Responsible persons are nominated for implementing controls', 6),
               ('PPE requirements are specified', 7),
               ('Plant and equipment to be used is listed with required licences/certificates', 8),
               ('Workers have signed the SWMS acknowledging consultation', 9),
               ('SWMS is dated and current for this project', 10);",
        )?;
    }

    Ok(())
}

pub fn with_db<F, T>(f: F) -> Result<T, String>
where
    F: FnOnce(&Connection) -> Result<T, rusqlite::Error>,
{
    let guard = DB.lock().map_err(|e| e.to_string())?;
    let conn = guard.as_ref().ok_or("database not initialized")?;
    f(conn).map_err(|e| e.to_string())
}
