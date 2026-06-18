use crate::models::job::{Job, NewJob};

#[tauri::command]
pub fn list_jobs() -> Result<Vec<Job>, String> {
    // TODO: implement with db::connection::with_db
    todo!("list_jobs not yet implemented")
}

#[tauri::command]
pub fn get_job(id: i64) -> Result<Job, String> {
    let _ = id;
    todo!("get_job not yet implemented")
}

#[tauri::command]
pub fn create_job(job: NewJob) -> Result<Job, String> {
    let _ = job;
    todo!("create_job not yet implemented")
}

#[tauri::command]
pub fn update_job(id: i64, job: serde_json::Value) -> Result<Job, String> {
    let _ = (id, job);
    todo!("update_job not yet implemented")
}

#[tauri::command]
pub fn delete_job(id: i64) -> Result<(), String> {
    let _ = id;
    todo!("delete_job not yet implemented")
}
