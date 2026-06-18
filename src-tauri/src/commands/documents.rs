use crate::models::document::{Document, NewDocument};

#[tauri::command]
pub fn list_documents(job_id: i64) -> Result<Vec<Document>, String> {
    let _ = job_id;
    todo!("list_documents not yet implemented")
}

#[tauri::command]
pub fn get_document(id: i64) -> Result<Document, String> {
    let _ = id;
    todo!("get_document not yet implemented")
}

#[tauri::command]
pub fn create_document(document: NewDocument) -> Result<Document, String> {
    let _ = document;
    todo!("create_document not yet implemented")
}

#[tauri::command]
pub fn update_document(id: i64, document: serde_json::Value) -> Result<Document, String> {
    let _ = (id, document);
    todo!("update_document not yet implemented")
}

#[tauri::command]
pub fn delete_document(id: i64) -> Result<(), String> {
    let _ = id;
    todo!("delete_document not yet implemented")
}
