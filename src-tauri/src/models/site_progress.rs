use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct SiteProgressReport {
    pub id: i64,
    pub job_id: i64,
    pub report_date: String,
    pub author_name: String,
    pub weather_conditions: Option<String>,
    pub work_completed: String,
    pub issues_raised: Option<String>,
    pub next_steps: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct NewSiteProgressReport {
    pub job_id: i64,
    pub report_date: String,
    pub author_name: String,
    pub weather_conditions: Option<String>,
    pub work_completed: String,
    pub issues_raised: Option<String>,
    pub next_steps: Option<String>,
}
