use crate::models::budget::{Budget, CostCode, NewBudget, NewCostCode};

#[tauri::command]
pub fn list_budgets(job_id: i64) -> Result<Vec<Budget>, String> {
    let _ = job_id;
    todo!("list_budgets not yet implemented")
}

#[tauri::command]
pub fn get_budget(id: i64) -> Result<Budget, String> {
    let _ = id;
    todo!("get_budget not yet implemented")
}

#[tauri::command]
pub fn create_budget(budget: NewBudget) -> Result<Budget, String> {
    let _ = budget;
    todo!("create_budget not yet implemented")
}

#[tauri::command]
pub fn update_budget(id: i64, budget: serde_json::Value) -> Result<Budget, String> {
    let _ = (id, budget);
    todo!("update_budget not yet implemented")
}

#[tauri::command]
pub fn delete_budget(id: i64) -> Result<(), String> {
    let _ = id;
    todo!("delete_budget not yet implemented")
}

#[tauri::command]
pub fn list_cost_codes(budget_id: i64) -> Result<Vec<CostCode>, String> {
    let _ = budget_id;
    todo!("list_cost_codes not yet implemented")
}

#[tauri::command]
pub fn create_cost_code(cost_code: NewCostCode) -> Result<CostCode, String> {
    let _ = cost_code;
    todo!("create_cost_code not yet implemented")
}

#[tauri::command]
pub fn update_cost_code(id: i64, cost_code: serde_json::Value) -> Result<CostCode, String> {
    let _ = (id, cost_code);
    todo!("update_cost_code not yet implemented")
}

#[tauri::command]
pub fn delete_cost_code(id: i64) -> Result<(), String> {
    let _ = id;
    todo!("delete_cost_code not yet implemented")
}
