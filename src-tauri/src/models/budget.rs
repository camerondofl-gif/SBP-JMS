use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Budget {
    pub id: i64,
    pub job_id: i64,
    pub total_amount: f64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewBudget {
    pub job_id: i64,
    pub total_amount: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct CostCode {
    pub id: i64,
    pub budget_id: i64,
    pub code: String,
    pub name: String,
    pub trade: Option<String>,
    pub allocated_amount: f64,
    pub committed_amount: f64,
    pub actual_amount: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewCostCode {
    pub budget_id: i64,
    pub code: String,
    pub name: String,
    pub trade: Option<String>,
    pub allocated_amount: f64,
}
