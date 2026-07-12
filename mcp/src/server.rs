//! The MCP server: one tool per implemented `#[tauri::command]` in `sbp_jms_lib`.
//!
//! Each tool is a thin wrapper that calls the matching command function and returns
//! its result as JSON text. No SQL lives here — the queries (including the budget
//! committed/actual rollups) stay single-sourced in the app crate.
//!
//! Excluded on purpose: the `documents` and `site_progress` commands are `todo!()`
//! stubs in the app and would panic. Add their tools here once they're implemented.
//! See docs/MCP.md.

use rmcp::handler::server::router::tool::ToolRouter;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::*;
use rmcp::{tool, tool_handler, tool_router, ErrorData as McpError, ServerHandler};
use serde::Serialize;

use sbp_jms_lib::commands;

use crate::params::*;

#[derive(Clone)]
pub struct SbpServer {
    tool_router: ToolRouter<SbpServer>,
}

/// Turn a command result into a tool result: success → pretty JSON, failure → an
/// `isError` tool result carrying the message (so Claude can see and recover from it,
/// rather than a hard JSON-RPC protocol error). `McpError` is reserved for genuine
/// protocol faults (e.g. serialization), which are vanishingly rare here.
fn run<T: Serialize>(result: Result<T, String>) -> Result<CallToolResult, McpError> {
    match result {
        Ok(value) => {
            let json = serde_json::to_string_pretty(&value)
                .map_err(|e| McpError::internal_error(e.to_string(), None))?;
            Ok(CallToolResult::success(vec![Content::text(json)]))
        }
        Err(message) => Ok(CallToolResult::error(vec![Content::text(message)])),
    }
}

/// Same as `run` but for commands returning `()` (deletes): emit a small success payload.
fn run_unit(result: Result<(), String>) -> Result<CallToolResult, McpError> {
    match result {
        Ok(()) => Ok(CallToolResult::success(vec![Content::text(
            "{\"success\":true}",
        )])),
        Err(message) => Ok(CallToolResult::error(vec![Content::text(message)])),
    }
}

#[tool_router]
impl SbpServer {
    pub fn new() -> Self {
        Self {
            tool_router: Self::tool_router(),
        }
    }

    // --- Jobs -------------------------------------------------------------------

    #[tool(description = "List all jobs, newest first.")]
    async fn list_jobs(&self) -> Result<CallToolResult, McpError> {
        run(commands::jobs::list_jobs())
    }

    #[tool(description = "Get a single job by id.")]
    async fn get_job(&self, Parameters(a): Parameters<IdArg>) -> Result<CallToolResult, McpError> {
        run(commands::jobs::get_job(a.id))
    }

    #[tool(description = "Create a job.")]
    async fn create_job(
        &self,
        Parameters(a): Parameters<NewJobArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::jobs::create_job(a.into()))
    }

    #[tool(description = "Update an existing job by id.")]
    async fn update_job(
        &self,
        Parameters(a): Parameters<UpdateJobArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::jobs::update_job(a.id, a.fields.into()))
    }

    #[tool(description = "Delete a job by id (cascades to its budgets and POs).")]
    async fn delete_job(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run_unit(commands::jobs::delete_job(a.id))
    }

    // --- Dashboard ---------------------------------------------------------------

    #[tool(description = "Get dashboard KPIs: active job count, open PO count, and PO spend this month.")]
    async fn get_dashboard_kpis(&self) -> Result<CallToolResult, McpError> {
        run(commands::dashboard::get_dashboard_kpis())
    }

    #[tool(description = "List recent purchase orders across all jobs, ordered by creation date (newest first).")]
    async fn list_recent_purchase_orders(
        &self,
        Parameters(a): Parameters<LimitArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::dashboard::list_recent_purchase_orders(a.limit))
    }

    #[tool(description = "List active job tasks scheduled for a given date (YYYY-MM-DD format).")]
    async fn list_tasks_for_date(
        &self,
        Parameters(a): Parameters<DateArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::dashboard::list_tasks_for_date(a.date))
    }

    // --- Budgets & cost codes ---------------------------------------------------

    #[tool(description = "List budgets for a job (a job has at most one budget).")]
    async fn list_budgets(
        &self,
        Parameters(a): Parameters<JobIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::budgets::list_budgets(a.job_id))
    }

    #[tool(description = "Get a budget by id.")]
    async fn get_budget(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::budgets::get_budget(a.id))
    }

    #[tool(description = "Get the budget for a job, creating an empty one if none exists.")]
    async fn get_or_create_budget(
        &self,
        Parameters(a): Parameters<JobIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::budgets::get_or_create_budget(a.job_id))
    }

    #[tool(description = "Create a budget for a job.")]
    async fn create_budget(
        &self,
        Parameters(a): Parameters<NewBudgetArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::budgets::create_budget(a.into()))
    }

    #[tool(description = "Update a budget by id.")]
    async fn update_budget(
        &self,
        Parameters(a): Parameters<UpdateBudgetArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::budgets::update_budget(a.id, a.fields.into()))
    }

    #[tool(description = "Delete a budget by id.")]
    async fn delete_budget(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run_unit(commands::budgets::delete_budget(a.id))
    }

    #[tool(
        description = "List cost codes for a budget, including computed committed_amount and actual_amount."
    )]
    async fn list_cost_codes(
        &self,
        Parameters(a): Parameters<BudgetIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::budgets::list_cost_codes(a.budget_id))
    }

    #[tool(
        description = "List cost codes for a job (budget vs committed vs actual), the best overview of job spend."
    )]
    async fn list_cost_codes_by_job(
        &self,
        Parameters(a): Parameters<JobIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::budgets::list_cost_codes_by_job(a.job_id))
    }

    #[tool(description = "Create a cost code under a budget.")]
    async fn create_cost_code(
        &self,
        Parameters(a): Parameters<NewCostCodeArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::budgets::create_cost_code(a.into()))
    }

    #[tool(description = "Update a cost code by id.")]
    async fn update_cost_code(
        &self,
        Parameters(a): Parameters<UpdateCostCodeArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::budgets::update_cost_code(a.id, a.fields.into()))
    }

    #[tool(description = "Delete a cost code by id.")]
    async fn delete_cost_code(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run_unit(commands::budgets::delete_cost_code(a.id))
    }

    #[tool(
        description = "Export a job's budget (cost codes with allocated/committed/actual) and all \
                       purchase orders to an Excel file saved to ~/Desktop. Returns the file path."
    )]
    async fn export_budget_to_excel(
        &self,
        Parameters(a): Parameters<JobIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::excel_export::export_budget_to_excel(a.job_id))
    }

    // --- Purchase orders & line items -------------------------------------------

    #[tool(description = "List purchase orders for a job (includes computed total_amount).")]
    async fn list_purchase_orders(
        &self,
        Parameters(a): Parameters<JobIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::purchase_orders::list_purchase_orders(a.job_id))
    }

    #[tool(description = "Get a purchase order by id.")]
    async fn get_purchase_order(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::purchase_orders::get_purchase_order(a.id))
    }

    #[tool(description = "Create a purchase order. The po_number is generated automatically.")]
    async fn create_purchase_order(
        &self,
        Parameters(a): Parameters<NewPurchaseOrderArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::purchase_orders::create_purchase_order(a.into()))
    }

    #[tool(description = "Update a purchase order by id.")]
    async fn update_purchase_order(
        &self,
        Parameters(a): Parameters<UpdatePurchaseOrderArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::purchase_orders::update_purchase_order(
            a.id,
            a.fields.into(),
        ))
    }

    #[tool(description = "Delete a purchase order by id (cascades to its line items).")]
    async fn delete_purchase_order(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run_unit(commands::purchase_orders::delete_purchase_order(a.id))
    }

    #[tool(description = "List line items for a purchase order.")]
    async fn list_line_items(
        &self,
        Parameters(a): Parameters<PurchaseOrderIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::purchase_orders::list_line_items(
            a.purchase_order_id,
        ))
    }

    #[tool(description = "Create a line item on a purchase order.")]
    async fn create_line_item(
        &self,
        Parameters(a): Parameters<NewLineItemArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::purchase_orders::create_line_item(a.into()))
    }

    #[tool(description = "Update a line item by id.")]
    async fn update_line_item(
        &self,
        Parameters(a): Parameters<UpdateLineItemArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::purchase_orders::update_line_item(
            a.id,
            a.fields.into(),
        ))
    }

    #[tool(description = "Delete a line item by id.")]
    async fn delete_line_item(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run_unit(commands::purchase_orders::delete_line_item(a.id))
    }

    // --- Receipts ---------------------------------------------------------------

    #[tool(description = "List receipts for a purchase order.")]
    async fn list_receipts(
        &self,
        Parameters(a): Parameters<PurchaseOrderIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::receipts::list_receipts(a.purchase_order_id))
    }

    #[tool(
        description = "Record a receipt against a PO: per-line claimed quantities; total_ex_tax and PO status are computed."
    )]
    async fn create_receipt(
        &self,
        Parameters(a): Parameters<NewReceiptArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::receipts::create_receipt(a.into()))
    }

    #[tool(
        description = "Update a receipt's invoice reference and date (claimed quantities are not edited here)."
    )]
    async fn update_receipt(
        &self,
        Parameters(a): Parameters<UpdateReceiptArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::receipts::update_receipt(
            a.id,
            a.invoice_reference,
            a.date,
        ))
    }

    #[tool(description = "Delete a receipt by id (reverses the quantities it claimed).")]
    async fn delete_receipt(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run_unit(commands::receipts::delete_receipt(a.id))
    }

    // --- Export -----------------------------------------------------------------

    #[tool(
        description = "Export a purchase order to PDF using the company Word template. \
        Fills {{}} placeholders, converts via Microsoft Word on macOS, saves the PDF to \
        ~/Desktop/{po_number}.pdf, opens it, and returns the absolute path. \
        Requires the SBP JMS app to have been launched at least once (to install the template)."
    )]
    async fn export_po(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        // 1. Collect all template data
        let data = match sbp_jms_lib::commands::export::get_po_export_data(a.id) {
            Ok(d) => d,
            Err(e) => return Ok(CallToolResult::error(vec![Content::text(e)])),
        };

        // 2. Read the template the app installed on first launch
        let template_bytes = match sbp_jms_lib::commands::export::read_mcp_template() {
            Ok(b) => b,
            Err(e) => return Ok(CallToolResult::error(vec![Content::text(e)])),
        };

        // 3. Fill the template (Rust-side XML manipulation)
        let filled = match sbp_jms_lib::commands::export::fill_docx_template(template_bytes, &data) {
            Ok(b) => b,
            Err(e) => return Ok(CallToolResult::error(vec![Content::text(e)])),
        };

        // 4. Convert to PDF via Word and open
        let po_number = data.po_number.clone();
        match sbp_jms_lib::commands::export::convert_docx_bytes_to_pdf(filled, &po_number, &data.supplier_name) {
            Ok(path) => run(Ok(serde_json::json!({
                "path": path,
                "po_number": po_number,
            }))),
            Err(e) => Ok(CallToolResult::error(vec![Content::text(e)])),
        }
    }

    // --- Suppliers --------------------------------------------------------------

    #[tool(description = "List all suppliers, alphabetically.")]
    async fn list_suppliers(&self) -> Result<CallToolResult, McpError> {
        run(commands::suppliers::list_suppliers())
    }

    #[tool(description = "Get a supplier by id.")]
    async fn get_supplier(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::suppliers::get_supplier(a.id))
    }

    #[tool(description = "Create a supplier.")]
    async fn create_supplier(
        &self,
        Parameters(a): Parameters<NewSupplierArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::suppliers::create_supplier(a.into()))
    }

    #[tool(description = "Update a supplier by id.")]
    async fn update_supplier(
        &self,
        Parameters(a): Parameters<UpdateSupplierArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::suppliers::update_supplier(a.id, a.fields.into()))
    }

    #[tool(description = "Delete a supplier by id.")]
    async fn delete_supplier(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run_unit(commands::suppliers::delete_supplier(a.id))
    }

    // --- Programme: versions ----------------------------------------------------

    #[tool(description = "List a job's programme (Gantt) versions, ordered by display_order.")]
    async fn list_programme_versions(
        &self,
        Parameters(a): Parameters<JobIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::programme::list_programme_versions(a.job_id))
    }

    #[tool(description = "Create a programme (Gantt) version for a job.")]
    async fn create_programme_version(
        &self,
        Parameters(a): Parameters<NewProgrammeVersionArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::programme::create_programme_version(a.into()))
    }

    #[tool(description = "Update a programme version by id.")]
    async fn update_programme_version(
        &self,
        Parameters(a): Parameters<UpdateProgrammeVersionArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::programme::update_programme_version(
            a.id,
            a.fields.into(),
        ))
    }

    #[tool(description = "Delete a programme version by id (cascades to its tasks and dependencies).")]
    async fn delete_programme_version(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run_unit(commands::programme::delete_programme_version(a.id))
    }

    #[tool(
        description = "Duplicate a programme version (copies all tasks and dependencies, remapping ids) under a new name."
    )]
    async fn duplicate_programme_version(
        &self,
        Parameters(a): Parameters<DuplicateProgrammeVersionArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::programme::duplicate_programme_version(
            a.id, a.new_name,
        ))
    }

    // --- Programme: tasks -------------------------------------------------------

    #[tool(description = "List tasks for a programme version, each with its dependencies attached.")]
    async fn list_programme_tasks(
        &self,
        Parameters(a): Parameters<VersionIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::programme::list_programme_tasks(a.version_id))
    }

    #[tool(description = "Create a task (or milestone/section) on a programme version.")]
    async fn create_programme_task(
        &self,
        Parameters(a): Parameters<NewProgrammeTaskArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::programme::create_programme_task(a.into()))
    }

    #[tool(description = "Update a programme task by id.")]
    async fn update_programme_task(
        &self,
        Parameters(a): Parameters<UpdateProgrammeTaskArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::programme::update_programme_task(
            a.id,
            a.fields.into(),
        ))
    }

    #[tool(
        description = "Update many programme tasks at once (e.g. after a drag/reorder). Each update carries the task's id and full field set."
    )]
    async fn bulk_update_programme_tasks(
        &self,
        Parameters(a): Parameters<BulkUpdateProgrammeTasksArg>,
    ) -> Result<CallToolResult, McpError> {
        run_unit(commands::programme::bulk_update_programme_tasks(
            a.updates.into_iter().map(Into::into).collect(),
        ))
    }

    #[tool(description = "Delete a programme task by id (cascades to its dependencies).")]
    async fn delete_programme_task(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run_unit(commands::programme::delete_programme_task(a.id))
    }

    // --- Programme: dependencies ------------------------------------------------

    #[tool(description = "Add a dependency between two tasks (predecessor → successor).")]
    async fn add_task_dependency(
        &self,
        Parameters(a): Parameters<NewTaskDependencyArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::programme::add_task_dependency(a.into()))
    }

    #[tool(description = "Update a task dependency's lag_days and dependency_type by id.")]
    async fn update_task_dependency(
        &self,
        Parameters(a): Parameters<UpdateTaskDependencyArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::programme::update_task_dependency(
            a.id,
            a.lag_days,
            a.dependency_type,
        ))
    }

    #[tool(description = "Delete a task dependency by id.")]
    async fn delete_task_dependency(
        &self,
        Parameters(a): Parameters<IdArg>,
    ) -> Result<CallToolResult, McpError> {
        run_unit(commands::programme::delete_task_dependency(a.id))
    }

    #[tool(
        description = "Export a programme version as a Gantt-style Excel grid (tasks with \
                       coloured bar cells across a date axis) saved to ~/Desktop. Returns the \
                       file path."
    )]
    async fn export_programme_to_excel(
        &self,
        Parameters(a): Parameters<VersionIdArg>,
    ) -> Result<CallToolResult, McpError> {
        run(commands::excel_export::export_programme_to_excel(a.version_id))
    }
}

#[tool_handler]
impl ServerHandler for SbpServer {
    fn get_info(&self) -> ServerInfo {
        // ServerInfo is #[non_exhaustive]; build from Default and set fields.
        let mut info = ServerInfo::default();
        info.protocol_version = ProtocolVersion::LATEST;
        info.capabilities = ServerCapabilities::builder().enable_tools().build();
        // Identify as THIS crate (from_build_env would report rmcp's own name/version).
        let mut implementation = Implementation::default();
        implementation.name = env!("CARGO_PKG_NAME").to_string();
        implementation.version = env!("CARGO_PKG_VERSION").to_string();
        info.server_info = implementation;
        info.instructions = Some(
            "SBP Job Management System — local construction job data (jobs, budgets, \
             cost codes, purchase orders, line items, receipts, suppliers, and programme \
             (Gantt) versions/tasks/dependencies). Tools read and write the same local \
             SQLite database the desktop app uses. For job spend, prefer \
             list_cost_codes_by_job (budget vs committed vs actual)."
                .into(),
        );
        info
    }
}
