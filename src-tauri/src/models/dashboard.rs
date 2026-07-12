use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DashboardKpis {
    pub active_jobs_count: i64,
    pub open_pos_count: i64,
    pub pos_value_this_month: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RecentPurchaseOrder {
    pub id: i64,
    pub po_number: String,
    pub status: String,
    pub total_amount: f64,
    pub created_at: String,
    pub job_id: i64,
    pub supplier_name: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DashboardTask {
    pub id: i64,
    pub name: String,
    pub start_date: String,
    pub end_date: String,
    pub bar_color: Option<String>,
    pub job_id: i64,
    pub job_name: String,
    pub version_name: String,
}
