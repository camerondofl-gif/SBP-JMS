use serde::{Deserialize, Serialize};

// ---- Task library ------------------------------------------------------------

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SwmsTask {
    pub id: i64,
    pub name: String,
    pub description: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSwmsTask {
    pub name: String,
    pub description: Option<String>,
    pub sort_order: Option<i64>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SwmsTaskItem {
    pub id: i64,
    pub task_id: i64,
    pub hazard: String,
    pub control_measure: String,
    /// Risk level/score BEFORE controls are applied (e.g. "high" / "8").
    pub initial_risk_level: Option<String>,
    pub initial_risk_score: Option<String>,
    /// Risk level/score AFTER controls are applied (residual risk).
    pub risk_level: Option<String>,
    pub residual_risk_score: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSwmsTaskItem {
    pub task_id: i64,
    pub hazard: String,
    pub control_measure: String,
    pub initial_risk_level: Option<String>,
    pub initial_risk_score: Option<String>,
    pub risk_level: Option<String>,
    pub residual_risk_score: Option<String>,
    pub sort_order: Option<i64>,
}

/// Library task together with its hazard/control items (for the library UI,
/// the SWMS creation checkboxes, and PDF export).
#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SwmsTaskWithItems {
    #[serde(flatten)]
    pub task: SwmsTask,
    pub items: Vec<SwmsTaskItem>,
}

// ---- Company SWMS --------------------------------------------------------------

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Swms {
    pub id: i64,
    pub job_id: i64,
    pub title: String,
    pub activity_description: Option<String>,
    pub prepared_by: Option<String>,
    pub swms_date: Option<String>,
    pub contact_name: Option<String>,
    pub contact_position: Option<String>,
    pub contact_phone: Option<String>,
    pub status: String,
    pub pdf_path: Option<String>,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSwms {
    pub job_id: i64,
    pub title: String,
    pub activity_description: Option<String>,
    pub prepared_by: Option<String>,
    pub swms_date: Option<String>,
    pub contact_name: Option<String>,
    pub contact_position: Option<String>,
    pub contact_phone: Option<String>,
    pub status: String,
    pub notes: Option<String>,
}

// ---- Subcontractor SWMS --------------------------------------------------------

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SubcontractorSwms {
    pub id: i64,
    pub job_id: i64,
    pub supplier_id: Option<i64>,
    pub supplier_name: Option<String>, // joined from suppliers for display
    pub subcontractor_name: Option<String>,
    pub status: String,
    pub requested_date: Option<String>,
    pub received_date: Option<String>,
    pub file_path: Option<String>,
    pub review_outcome: Option<String>,
    pub reviewed_by: Option<String>,
    pub review_date: Option<String>,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSubcontractorSwms {
    pub job_id: i64,
    pub supplier_id: Option<i64>,
    pub subcontractor_name: Option<String>,
    pub status: String,
    pub requested_date: Option<String>,
    pub received_date: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkSwmsEmailResult {
    /// Display names of subcontractors skipped because they have no email on file.
    pub skipped: Vec<String>,
}

// ---- Review checklist ----------------------------------------------------------

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SwmsChecklistItem {
    pub id: i64,
    pub text: String,
    pub sort_order: i64,
    pub active: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSwmsChecklistItem {
    pub text: String,
    pub sort_order: Option<i64>,
    pub active: Option<bool>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SwmsReviewItem {
    pub id: i64,
    pub subcontractor_swms_id: i64,
    pub item_text: String,
    pub result: String,
    pub notes: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewSwmsReviewItem {
    pub item_text: String,
    pub result: String,
    pub notes: Option<String>,
}

// ---- App settings ---------------------------------------------------------------

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AppSetting {
    pub key: String,
    pub value: String,
    pub updated_at: String,
}
