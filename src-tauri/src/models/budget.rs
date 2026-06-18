use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Budget {
    pub id: i64,
    pub job_id: i64,
    pub name: String,
    pub total_amount: f64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct NewBudget {
    pub job_id: i64,
    pub name: String,
    pub total_amount: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct CostCode {
    pub id: i64,
    pub budget_id: i64,
    pub code: String,
    pub description: String,
    pub allocated_amount: f64,
    pub committed_amount: f64,
    pub actual_amount: f64,
    pub trade_id: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct NewCostCode {
    pub budget_id: i64,
    pub code: String,
    pub description: String,
    pub allocated_amount: f64,
    pub trade_id: Option<i64>,
}
