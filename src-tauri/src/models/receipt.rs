use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Receipt {
    pub id: i64,
    pub purchase_order_id: i64,
    pub invoice_reference: Option<String>,
    pub date: String,
    pub total_ex_tax: f64,
    pub created_at: String,
    pub updated_at: String,
}

/// One line in a receipt: how much of a given line item was claimed in this receipt event.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewReceiptLine {
    pub line_item_id: i64,
    pub quantity: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewReceipt {
    pub purchase_order_id: i64,
    pub invoice_reference: Option<String>,
    pub date: String,
    /// Per-line-item quantities claimed in this receipt (deltas). total_ex_tax is
    /// computed server-side from these and each line item's unit price.
    pub lines: Vec<NewReceiptLine>,
}
