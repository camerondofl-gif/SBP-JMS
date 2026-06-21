use rusqlite::Connection;
use std::path::PathBuf;
use std::sync::Mutex;

pub static DB: Mutex<Option<Connection>> = Mutex::new(None);

pub fn initialize(app_data_dir: PathBuf) -> Result<(), rusqlite::Error> {
    let db_path = app_data_dir.join("sbp-jms.db");
    let conn = Connection::open(&db_path)?;
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;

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

    *DB.lock().unwrap() = Some(conn);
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
