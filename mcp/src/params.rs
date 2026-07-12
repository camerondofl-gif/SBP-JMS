//! Tool input structs.
//!
//! These mirror the `New*` models in `sbp_jms_lib::models` but add a
//! `schemars::JsonSchema` derive so rmcp can publish a JSON Schema for each tool's
//! arguments. The app's `New*` models intentionally derive only `Deserialize`, so we
//! keep `schemars` out of the app crate and convert here instead.
//!
//! When a command's input changes, update the matching struct here AND the `From`/
//! conversion below. See docs/MCP.md.

use rmcp::schemars;
use serde::Deserialize;

use sbp_jms_lib::models::budget::{NewBudget, NewCostCode};

// Explicit schema for optional integers — schemars 1.x may emit `{}` for Option<i64>
// which causes agents to pass strings. This forces the correct JSON Schema type.
fn optional_integer_schema(_gen: &mut schemars::SchemaGenerator) -> schemars::Schema {
    serde_json::json!({"type": ["integer", "null"]})
        .try_into()
        .expect("valid schema literal")
}

// Accept both integer and string representations of an optional i64 so that
// agents passing "14" instead of 14 still work.
fn deser_opt_i64_or_str<'de, D>(d: D) -> Result<Option<i64>, D::Error>
where
    D: serde::Deserializer<'de>,
{
    use serde::de::{self, Unexpected};
    struct V;
    impl<'de> de::Visitor<'de> for V {
        type Value = Option<i64>;
        fn expecting(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
            write!(f, "an integer, a string containing an integer, or null")
        }
        fn visit_none<E: de::Error>(self) -> Result<Self::Value, E> { Ok(None) }
        fn visit_unit<E: de::Error>(self) -> Result<Self::Value, E> { Ok(None) }
        fn visit_some<D2: serde::Deserializer<'de>>(self, d: D2) -> Result<Self::Value, D2::Error> {
            d.deserialize_any(V)
        }
        fn visit_i64<E: de::Error>(self, v: i64) -> Result<Self::Value, E> { Ok(Some(v)) }
        fn visit_u64<E: de::Error>(self, v: u64) -> Result<Self::Value, E> {
            Ok(Some(v as i64))
        }
        fn visit_str<E: de::Error>(self, v: &str) -> Result<Self::Value, E> {
            if v.is_empty() { return Ok(None); }
            v.parse::<i64>().map(Some).map_err(|_| de::Error::invalid_value(Unexpected::Str(v), &self))
        }
    }
    d.deserialize_option(V)
}
use sbp_jms_lib::models::job::NewJob;
use sbp_jms_lib::models::programme::{
    BulkTaskUpdate, NewProgrammeTask, NewProgrammeVersion, NewTaskDependency,
};
use sbp_jms_lib::models::purchase_order::{NewLineItem, NewPurchaseOrder};
use sbp_jms_lib::models::receipt::{NewReceipt, NewReceiptLine};
use sbp_jms_lib::models::supplier::NewSupplier;

// --- Shared scalar args ---------------------------------------------------------

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct IdArg {
    /// Primary key (`id`) of the record.
    pub id: i64,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct LimitArg {
    /// Maximum number of records to return.
    pub limit: i64,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct DateArg {
    /// Date in YYYY-MM-DD format.
    pub date: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct JobIdArg {
    pub job_id: i64,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct BudgetIdArg {
    pub budget_id: i64,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct PurchaseOrderIdArg {
    pub purchase_order_id: i64,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct VersionIdArg {
    pub version_id: i64,
}

// --- Jobs -----------------------------------------------------------------------

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NewJobArg {
    pub job_number: String,
    pub name: String,
    pub client_name: String,
    pub address: String,
    /// One of: planning | active | on_hold | complete | cancelled.
    pub status: String,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
}

impl From<NewJobArg> for NewJob {
    fn from(a: NewJobArg) -> Self {
        NewJob {
            job_number: a.job_number,
            name: a.name,
            client_name: a.client_name,
            address: a.address,
            status: a.status,
            start_date: a.start_date,
            end_date: a.end_date,
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateJobArg {
    pub id: i64,
    #[serde(flatten)]
    pub fields: NewJobArg,
}

// --- Budgets & cost codes -------------------------------------------------------

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NewBudgetArg {
    pub job_id: i64,
    pub total_amount: f64,
}

impl From<NewBudgetArg> for NewBudget {
    fn from(a: NewBudgetArg) -> Self {
        NewBudget {
            job_id: a.job_id,
            total_amount: a.total_amount,
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateBudgetArg {
    pub id: i64,
    #[serde(flatten)]
    pub fields: NewBudgetArg,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NewCostCodeArg {
    pub budget_id: i64,
    pub code: String,
    pub name: String,
    pub trade: Option<String>,
    pub allocated_amount: f64,
}

impl From<NewCostCodeArg> for NewCostCode {
    fn from(a: NewCostCodeArg) -> Self {
        NewCostCode {
            budget_id: a.budget_id,
            code: a.code,
            name: a.name,
            trade: a.trade,
            allocated_amount: a.allocated_amount,
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateCostCodeArg {
    pub id: i64,
    #[serde(flatten)]
    pub fields: NewCostCodeArg,
}

// --- Purchase orders & line items -----------------------------------------------

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NewPurchaseOrderArg {
    pub job_id: i64,
    #[schemars(schema_with = "optional_integer_schema")]
    #[serde(default, deserialize_with = "deser_opt_i64_or_str")]
    pub supplier_id: Option<i64>,
    /// One of: draft | issued | partially_received | received | cancelled.
    pub status: String,
    pub issued_date: Option<String>,
    pub notes: Option<String>,
    pub supplier_invoice_ref: Option<String>,
}

impl From<NewPurchaseOrderArg> for NewPurchaseOrder {
    fn from(a: NewPurchaseOrderArg) -> Self {
        NewPurchaseOrder {
            job_id: a.job_id,
            supplier_id: a.supplier_id,
            status: a.status,
            issued_date: a.issued_date,
            notes: a.notes,
            supplier_invoice_ref: a.supplier_invoice_ref,
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdatePurchaseOrderArg {
    pub id: i64,
    #[serde(flatten)]
    pub fields: NewPurchaseOrderArg,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NewLineItemArg {
    pub purchase_order_id: i64,
    pub description: String,
    pub quantity: f64,
    pub unit_price: f64,
    pub unit: Option<String>,
    #[schemars(schema_with = "optional_integer_schema")]
    #[serde(default, deserialize_with = "deser_opt_i64_or_str")]
    pub cost_code_id: Option<i64>,
    pub received_quantity: Option<f64>,
}

impl From<NewLineItemArg> for NewLineItem {
    fn from(a: NewLineItemArg) -> Self {
        NewLineItem {
            purchase_order_id: a.purchase_order_id,
            description: a.description,
            quantity: a.quantity,
            unit_price: a.unit_price,
            unit: a.unit,
            cost_code_id: a.cost_code_id,
            received_quantity: a.received_quantity,
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateLineItemArg {
    pub id: i64,
    #[serde(flatten)]
    pub fields: NewLineItemArg,
}

// --- Receipts -------------------------------------------------------------------

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NewReceiptLineArg {
    pub line_item_id: i64,
    /// Quantity of this line item claimed in this receipt (a delta).
    pub quantity: f64,
}

impl From<NewReceiptLineArg> for NewReceiptLine {
    fn from(a: NewReceiptLineArg) -> Self {
        NewReceiptLine {
            line_item_id: a.line_item_id,
            quantity: a.quantity,
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NewReceiptArg {
    pub purchase_order_id: i64,
    pub invoice_reference: Option<String>,
    pub date: String,
    /// Per-line-item quantities claimed in this receipt. total_ex_tax is computed
    /// server-side from these and each line item's unit price.
    pub lines: Vec<NewReceiptLineArg>,
}

impl From<NewReceiptArg> for NewReceipt {
    fn from(a: NewReceiptArg) -> Self {
        NewReceipt {
            purchase_order_id: a.purchase_order_id,
            invoice_reference: a.invoice_reference,
            date: a.date,
            lines: a.lines.into_iter().map(Into::into).collect(),
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateReceiptArg {
    pub id: i64,
    pub invoice_reference: Option<String>,
    pub date: String,
}

// --- Suppliers ------------------------------------------------------------------

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NewSupplierArg {
    pub name: String,
    pub contact_name: Option<String>,
    pub phone: Option<String>,
    pub email: Option<String>,
    pub abn: Option<String>,
    pub trades: Option<String>,
}

impl From<NewSupplierArg> for NewSupplier {
    fn from(a: NewSupplierArg) -> Self {
        NewSupplier {
            name: a.name,
            contact_name: a.contact_name,
            phone: a.phone,
            email: a.email,
            abn: a.abn,
            trades: a.trades,
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateSupplierArg {
    pub id: i64,
    #[serde(flatten)]
    pub fields: NewSupplierArg,
}

// --- Programme (versions, tasks, dependencies) ----------------------------------

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NewProgrammeVersionArg {
    pub job_id: i64,
    pub name: String,
    pub description: Option<String>,
    /// Sort key among a job's versions (lower shows first).
    pub display_order: f64,
}

impl From<NewProgrammeVersionArg> for NewProgrammeVersion {
    fn from(a: NewProgrammeVersionArg) -> Self {
        NewProgrammeVersion {
            job_id: a.job_id,
            name: a.name,
            description: a.description,
            display_order: a.display_order,
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateProgrammeVersionArg {
    pub id: i64,
    #[serde(flatten)]
    pub fields: NewProgrammeVersionArg,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct DuplicateProgrammeVersionArg {
    /// Id of the version to copy (its tasks and dependencies are cloned).
    pub id: i64,
    pub new_name: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NewProgrammeTaskArg {
    pub version_id: i64,
    pub name: String,
    /// One of: task | milestone | section (a grouping header).
    pub task_type: String,
    /// ISO date (YYYY-MM-DD).
    pub start_date: String,
    /// ISO date (YYYY-MM-DD).
    pub end_date: String,
    /// Optional hex colour for the bar, e.g. "#4f8df0".
    pub bar_color: Option<String>,
    pub is_bold: bool,
    pub is_italic: bool,
    pub is_underline: bool,
    #[schemars(schema_with = "optional_integer_schema")]
    #[serde(default, deserialize_with = "deser_opt_i64_or_str")]
    pub supplier_id: Option<i64>,
    /// Id of the parent section/task for nesting, or null for a top-level row.
    #[schemars(schema_with = "optional_integer_schema")]
    #[serde(default, deserialize_with = "deser_opt_i64_or_str")]
    pub parent_id: Option<i64>,
    /// Sort key among sibling rows.
    pub display_order: f64,
    pub collapsed: bool,
}

impl From<NewProgrammeTaskArg> for NewProgrammeTask {
    fn from(a: NewProgrammeTaskArg) -> Self {
        NewProgrammeTask {
            version_id: a.version_id,
            name: a.name,
            task_type: a.task_type,
            start_date: a.start_date,
            end_date: a.end_date,
            bar_color: a.bar_color,
            is_bold: a.is_bold,
            is_italic: a.is_italic,
            is_underline: a.is_underline,
            supplier_id: a.supplier_id,
            parent_id: a.parent_id,
            display_order: a.display_order,
            collapsed: a.collapsed,
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateProgrammeTaskArg {
    pub id: i64,
    #[serde(flatten)]
    pub fields: NewProgrammeTaskArg,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct BulkTaskUpdateArg {
    pub id: i64,
    pub task: NewProgrammeTaskArg,
}

impl From<BulkTaskUpdateArg> for BulkTaskUpdate {
    fn from(a: BulkTaskUpdateArg) -> Self {
        BulkTaskUpdate {
            id: a.id,
            task: a.task.into(),
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct BulkUpdateProgrammeTasksArg {
    pub updates: Vec<BulkTaskUpdateArg>,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct NewTaskDependencyArg {
    pub task_id: i64,
    /// Id of the task this one depends on (its predecessor).
    pub depends_on_id: i64,
    /// Offset in days applied to the dependency (may be negative).
    pub lag_days: i64,
    /// One of: FS | SS | FF | SF (finish-to-start, start-to-start, etc.).
    pub dependency_type: String,
}

impl From<NewTaskDependencyArg> for NewTaskDependency {
    fn from(a: NewTaskDependencyArg) -> Self {
        NewTaskDependency {
            task_id: a.task_id,
            depends_on_id: a.depends_on_id,
            lag_days: a.lag_days,
            dependency_type: a.dependency_type,
        }
    }
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
pub struct UpdateTaskDependencyArg {
    pub id: i64,
    pub lag_days: i64,
    /// One of: FS | SS | FF | SF.
    pub dependency_type: String,
}
