use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Document {
    pub id: i64,
    pub job_id: i64,
    pub document_type: String,
    pub reference_number: String,
    pub title: String,
    pub status: String,
    pub file_path: Option<String>,
    pub issued_date: Option<String>,
    pub due_date: Option<String>,
    pub resolved_date: Option<String>,
    pub notes: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct NewDocument {
    pub job_id: i64,
    pub document_type: String,
    pub reference_number: String,
    pub title: String,
    pub status: String,
    pub file_path: Option<String>,
    pub issued_date: Option<String>,
    pub due_date: Option<String>,
    pub notes: Option<String>,
}
