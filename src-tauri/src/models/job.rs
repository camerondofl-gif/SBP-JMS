use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Job {
    pub id: i64,
    pub job_number: String,
    pub name: String,
    pub client_name: String,
    pub address: String,
    pub status: String,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewJob {
    pub job_number: String,
    pub name: String,
    pub client_name: String,
    pub address: String,
    pub status: String,
    pub start_date: Option<String>,
    pub end_date: Option<String>,
}
