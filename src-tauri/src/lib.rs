mod commands;
mod db;
mod models;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app data dir");
            std::fs::create_dir_all(&app_data_dir).expect("failed to create app data dir");
            db::init(app_data_dir)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::jobs::list_jobs,
            commands::jobs::get_job,
            commands::jobs::create_job,
            commands::jobs::update_job,
            commands::jobs::delete_job,
            commands::budgets::list_budgets,
            commands::budgets::get_budget,
            commands::budgets::create_budget,
            commands::budgets::update_budget,
            commands::budgets::delete_budget,
            commands::budgets::list_cost_codes,
            commands::budgets::list_cost_codes_by_job,
            commands::budgets::get_or_create_budget,
            commands::budgets::create_cost_code,
            commands::budgets::update_cost_code,
            commands::budgets::delete_cost_code,
            commands::purchase_orders::list_purchase_orders,
            commands::purchase_orders::get_purchase_order,
            commands::purchase_orders::create_purchase_order,
            commands::purchase_orders::update_purchase_order,
            commands::purchase_orders::delete_purchase_order,
            commands::purchase_orders::list_line_items,
            commands::purchase_orders::create_line_item,
            commands::purchase_orders::update_line_item,
            commands::purchase_orders::delete_line_item,
            commands::receipts::list_receipts,
            commands::receipts::create_receipt,
            commands::receipts::update_receipt,
            commands::receipts::delete_receipt,
            commands::suppliers::list_suppliers,
            commands::suppliers::get_supplier,
            commands::suppliers::create_supplier,
            commands::suppliers::update_supplier,
            commands::suppliers::delete_supplier,
            commands::documents::list_documents,
            commands::documents::get_document,
            commands::documents::create_document,
            commands::documents::update_document,
            commands::documents::delete_document,
            commands::site_progress::list_site_progress_reports,
            commands::site_progress::get_site_progress_report,
            commands::site_progress::create_site_progress_report,
            commands::site_progress::delete_site_progress_report,
        ])
        .run(tauri::generate_context!())
        .expect("error running SBP JMS");
}
