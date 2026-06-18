use rusqlite::Connection;
use std::path::PathBuf;
use std::sync::Mutex;

pub static DB: Mutex<Option<Connection>> = Mutex::new(None);

pub fn initialize(app_data_dir: PathBuf) -> Result<(), rusqlite::Error> {
    let db_path = app_data_dir.join("sbp-jms.db");
    let conn = Connection::open(db_path)?;
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;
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
