use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct PurchaseOrder {
    pub id: i64,
    pub job_id: i64,
    pub po_number: String,
    pub supplier_id: i64,
    pub cost_code_id: Option<i64>,
    pub status: String,
    pub issued_date: Option<String>,
    pub total_amount: f64,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct NewPurchaseOrder {
    pub job_id: i64,
    pub po_number: String,
    pub supplier_id: i64,
    pub cost_code_id: Option<i64>,
    pub status: String,
    pub issued_date: Option<String>,
    pub total_amount: f64,
    pub notes: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct LineItem {
    pub id: i64,
    pub purchase_order_id: i64,
    pub description: String,
    pub quantity: f64,
    pub unit_price: f64,
    pub unit: Option<String>,
    pub cost_code_id: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub struct NewLineItem {
    pub purchase_order_id: i64,
    pub description: String,
    pub quantity: f64,
    pub unit_price: f64,
    pub unit: Option<String>,
    pub cost_code_id: Option<i64>,
}
