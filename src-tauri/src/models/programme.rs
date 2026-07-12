use serde::{Deserialize, Serialize};

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProgrammeVersion {
    pub id: i64,
    pub job_id: i64,
    pub name: String,
    pub description: Option<String>,
    pub display_order: f64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewProgrammeVersion {
    pub job_id: i64,
    pub name: String,
    pub description: Option<String>,
    pub display_order: f64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProgrammeTask {
    pub id: i64,
    pub version_id: i64,
    pub name: String,
    pub task_type: String,
    pub start_date: String,
    pub end_date: String,
    pub bar_color: Option<String>,
    pub is_bold: bool,
    pub is_italic: bool,
    pub is_underline: bool,
    pub supplier_id: Option<i64>,
    pub parent_id: Option<i64>,
    pub display_order: f64,
    pub collapsed: bool,
    pub dependencies: Vec<TaskDependency>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewProgrammeTask {
    pub version_id: i64,
    pub name: String,
    pub task_type: String,
    pub start_date: String,
    pub end_date: String,
    pub bar_color: Option<String>,
    pub is_bold: bool,
    pub is_italic: bool,
    pub is_underline: bool,
    pub supplier_id: Option<i64>,
    pub parent_id: Option<i64>,
    pub display_order: f64,
    pub collapsed: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct TaskDependency {
    pub id: i64,
    pub task_id: i64,
    pub depends_on_id: i64,
    pub lag_days: i64,
    pub dependency_type: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewTaskDependency {
    pub task_id: i64,
    pub depends_on_id: i64,
    pub lag_days: i64,
    pub dependency_type: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BulkTaskUpdate {
    pub id: i64,
    pub task: NewProgrammeTask,
}
