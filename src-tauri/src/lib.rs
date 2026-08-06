// Modules are `pub` so the standalone MCP server crate (../mcp) can reuse the same
// command functions, models, and DB layer instead of duplicating queries.
// See docs/MCP.md.
pub mod commands;
pub mod db;
pub mod models;
pub mod paths;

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
            db::init(app_data_dir.clone())?;

            // Copy bundled Word templates to app-data dir so the MCP server can
            // read them without an AppHandle (see commands::export::read_mcp_template).
            // Existing copies are never overwritten so user edits persist.
            if let Ok(resource_dir) = app.path().resource_dir() {
                let src_dir = resource_dir.join("templates");
                let dst_dir = app_data_dir.join("templates");
                if let Ok(entries) = std::fs::read_dir(&src_dir) {
                    for entry in entries.flatten() {
                        let src = entry.path();
                        if src.extension().map_or(false, |e| e == "docx") {
                            let dst = dst_dir.join(entry.file_name());
                            if !dst.exists() {
                                let _ = std::fs::create_dir_all(&dst_dir);
                                let _ = std::fs::copy(&src, &dst);
                            }
                        }
                    }
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::dashboard::get_dashboard_kpis,
            commands::dashboard::list_recent_purchase_orders,
            commands::dashboard::list_tasks_for_date,
            commands::jobs::list_jobs,
            commands::jobs::get_job,
            commands::jobs::create_job,
            commands::jobs::update_job,
            commands::jobs::update_job_emergency_info,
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
            commands::purchase_orders::list_line_items_by_job,
            commands::purchase_orders::create_line_item,
            commands::purchase_orders::update_line_item,
            commands::purchase_orders::delete_line_item,
            commands::purchase_orders::list_purchase_orders_by_cost_code,
            commands::receipts::list_receipts,
            commands::receipts::create_receipt,
            commands::receipts::update_receipt,
            commands::receipts::delete_receipt,
            commands::suppliers::list_suppliers,
            commands::suppliers::get_supplier,
            commands::suppliers::create_supplier,
            commands::suppliers::update_supplier,
            commands::suppliers::delete_supplier,
            commands::excel_export::export_budget_to_excel,
            commands::excel_export::export_programme_to_excel,
            commands::export::get_po_export_data,
            commands::export::get_template_bytes,
            commands::export::save_filled_docx_as_pdf,
            commands::export::export_po_to_pdf,
            commands::export::send_po_email,
            commands::export::save_programme_export,
            commands::export::get_swms_export_data,
            commands::export::export_swms_to_pdf,
            commands::swms::list_swms,
            commands::swms::get_swms,
            commands::swms::create_swms,
            commands::swms::update_swms,
            commands::swms::delete_swms,
            commands::swms::set_swms_tasks,
            commands::swms::list_swms_tasks,
            commands::swms::list_swms_task_library,
            commands::swms::create_swms_task,
            commands::swms::update_swms_task,
            commands::swms::delete_swms_task,
            commands::swms::create_swms_task_item,
            commands::swms::update_swms_task_item,
            commands::swms::delete_swms_task_item,
            commands::swms::list_subcontractor_swms,
            commands::swms::get_subcontractor_swms,
            commands::swms::create_subcontractor_swms,
            commands::swms::update_subcontractor_swms,
            commands::swms::delete_subcontractor_swms,
            commands::swms::list_swms_checklist_items,
            commands::swms::create_swms_checklist_item,
            commands::swms::update_swms_checklist_item,
            commands::swms::delete_swms_checklist_item,
            commands::swms::save_swms_review,
            commands::swms::list_swms_review_items,
            commands::swms::get_setting,
            commands::swms::set_setting,
            commands::swms::list_settings,
            commands::swms::resolve_job_folder,
            commands::swms::pick_and_store_subcontractor_swms,
            commands::swms::open_path,
            commands::swms::open_swms_request_email,
            commands::swms::open_swms_bulk_request_email,
            commands::documents::list_documents,
            commands::documents::get_document,
            commands::documents::create_document,
            commands::documents::update_document,
            commands::documents::delete_document,
            commands::site_progress::list_site_progress_reports,
            commands::site_progress::get_site_progress_report,
            commands::site_progress::create_site_progress_report,
            commands::site_progress::delete_site_progress_report,
            commands::programme::list_programme_versions,
            commands::programme::create_programme_version,
            commands::programme::update_programme_version,
            commands::programme::delete_programme_version,
            commands::programme::duplicate_programme_version,
            commands::programme::list_programme_tasks,
            commands::programme::create_programme_task,
            commands::programme::update_programme_task,
            commands::programme::bulk_update_programme_tasks,
            commands::programme::delete_programme_task,
            commands::programme::add_task_dependency,
            commands::programme::update_task_dependency,
            commands::programme::delete_task_dependency,
        ])
        .run(tauri::generate_context!())
        .expect("error running SBP JMS");
}
