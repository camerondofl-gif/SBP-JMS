use crate::models::purchase_order::{LineItem, NewLineItem, NewPurchaseOrder, PurchaseOrder};

#[tauri::command]
pub fn list_purchase_orders(job_id: i64) -> Result<Vec<PurchaseOrder>, String> {
    let _ = job_id;
    todo!("list_purchase_orders not yet implemented")
}

#[tauri::command]
pub fn get_purchase_order(id: i64) -> Result<PurchaseOrder, String> {
    let _ = id;
    todo!("get_purchase_order not yet implemented")
}

#[tauri::command]
pub fn create_purchase_order(po: NewPurchaseOrder) -> Result<PurchaseOrder, String> {
    let _ = po;
    todo!("create_purchase_order not yet implemented")
}

#[tauri::command]
pub fn update_purchase_order(id: i64, po: serde_json::Value) -> Result<PurchaseOrder, String> {
    let _ = (id, po);
    todo!("update_purchase_order not yet implemented")
}

#[tauri::command]
pub fn delete_purchase_order(id: i64) -> Result<(), String> {
    let _ = id;
    todo!("delete_purchase_order not yet implemented")
}

#[tauri::command]
pub fn list_line_items(purchase_order_id: i64) -> Result<Vec<LineItem>, String> {
    let _ = purchase_order_id;
    todo!("list_line_items not yet implemented")
}

#[tauri::command]
pub fn create_line_item(line_item: NewLineItem) -> Result<LineItem, String> {
    let _ = line_item;
    todo!("create_line_item not yet implemented")
}

#[tauri::command]
pub fn update_line_item(id: i64, line_item: serde_json::Value) -> Result<LineItem, String> {
    let _ = (id, line_item);
    todo!("update_line_item not yet implemented")
}

#[tauri::command]
pub fn delete_line_item(id: i64) -> Result<(), String> {
    let _ = id;
    todo!("delete_line_item not yet implemented")
}
