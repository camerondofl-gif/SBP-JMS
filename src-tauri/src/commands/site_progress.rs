use crate::models::site_progress::{NewSiteProgressReport, SiteProgressReport};

#[tauri::command]
pub fn list_site_progress_reports(job_id: i64) -> Result<Vec<SiteProgressReport>, String> {
    let _ = job_id;
    todo!("list_site_progress_reports not yet implemented")
}

#[tauri::command]
pub fn get_site_progress_report(id: i64) -> Result<SiteProgressReport, String> {
    let _ = id;
    todo!("get_site_progress_report not yet implemented")
}

#[tauri::command]
pub fn create_site_progress_report(
    report: NewSiteProgressReport,
) -> Result<SiteProgressReport, String> {
    let _ = report;
    todo!("create_site_progress_report not yet implemented")
}

#[tauri::command]
pub fn delete_site_progress_report(id: i64) -> Result<(), String> {
    let _ = id;
    todo!("delete_site_progress_report not yet implemented")
}
