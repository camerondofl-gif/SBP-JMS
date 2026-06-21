use crate::db::connection::with_db;
use crate::models::job::{Job, NewJob};
use rusqlite::{params, Connection, Row};

fn row_to_job(row: &Row) -> rusqlite::Result<Job> {
    Ok(Job {
        id: row.get(0)?,
        job_number: row.get(1)?,
        name: row.get(2)?,
        client_name: row.get(3)?,
        address: row.get(4)?,
        status: row.get(5)?,
        start_date: row.get(6)?,
        end_date: row.get(7)?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

fn fetch_job_by_id(conn: &Connection, id: i64) -> rusqlite::Result<Job> {
    conn.query_row(
        "SELECT id, job_number, name, client_name, address, status, start_date, end_date, created_at, updated_at FROM jobs WHERE id = ?1",
        params![id],
        row_to_job,
    )
}

#[tauri::command]
pub fn list_jobs() -> Result<Vec<Job>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, job_number, name, client_name, address, status, start_date, end_date, created_at, updated_at FROM jobs ORDER BY created_at DESC",
        )?;
        let jobs = stmt
            .query_map([], row_to_job)?
            .collect::<rusqlite::Result<Vec<Job>>>()?;
        Ok(jobs)
    })
}

#[tauri::command]
pub fn get_job(id: i64) -> Result<Job, String> {
    with_db(|conn| fetch_job_by_id(conn, id))
}

#[tauri::command]
pub fn create_job(job: NewJob) -> Result<Job, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO jobs (job_number, name, client_name, address, status, start_date, end_date) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                job.job_number,
                job.name,
                job.client_name,
                job.address,
                job.status,
                job.start_date,
                job.end_date,
            ],
        )?;
        let id = conn.last_insert_rowid();
        fetch_job_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_job(id: i64, job: NewJob) -> Result<Job, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE jobs SET job_number = ?1, name = ?2, client_name = ?3, address = ?4, status = ?5, start_date = ?6, end_date = ?7, updated_at = datetime('now') WHERE id = ?8",
            params![
                job.job_number,
                job.name,
                job.client_name,
                job.address,
                job.status,
                job.start_date,
                job.end_date,
                id,
            ],
        )?;
        fetch_job_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_job(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute("DELETE FROM jobs WHERE id = ?1", params![id])?;
        Ok(())
    })
}
