use crate::models::supplier::{NewSupplier, Supplier};

#[tauri::command]
pub fn list_suppliers() -> Result<Vec<Supplier>, String> {
    todo!("list_suppliers not yet implemented")
}

#[tauri::command]
pub fn get_supplier(id: i64) -> Result<Supplier, String> {
    let _ = id;
    todo!("get_supplier not yet implemented")
}

#[tauri::command]
pub fn create_supplier(supplier: NewSupplier) -> Result<Supplier, String> {
    let _ = supplier;
    todo!("create_supplier not yet implemented")
}

#[tauri::command]
pub fn update_supplier(id: i64, supplier: serde_json::Value) -> Result<Supplier, String> {
    let _ = (id, supplier);
    todo!("update_supplier not yet implemented")
}

#[tauri::command]
pub fn delete_supplier(id: i64) -> Result<(), String> {
    let _ = id;
    todo!("delete_supplier not yet implemented")
}
