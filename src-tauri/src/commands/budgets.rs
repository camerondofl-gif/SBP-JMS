use crate::db::connection::with_db;
use crate::models::budget::{Budget, CostCode, NewBudget, NewCostCode};
use rusqlite::{params, Connection, Row};

fn row_to_budget(row: &Row) -> rusqlite::Result<Budget> {
    Ok(Budget {
        id: row.get(0)?,
        job_id: row.get(1)?,
        total_amount: row.get(2)?,
        created_at: row.get(3)?,
        updated_at: row.get(4)?,
    })
}

fn row_to_cost_code(row: &Row) -> rusqlite::Result<CostCode> {
    Ok(CostCode {
        id: row.get(0)?,
        budget_id: row.get(1)?,
        code: row.get(2)?,
        name: row.get(3)?,
        trade: row.get(4)?,
        allocated_amount: row.get(5)?,
        committed_amount: row.get(6)?,
        actual_amount: row.get(7)?,
    })
}

const COST_CODE_SELECT: &str = "
    SELECT
        cc.id, cc.budget_id, cc.code, cc.name, cc.trade, cc.allocated_amount,
        COALESCE((
            SELECT SUM(li.quantity * li.unit_price)
            FROM line_items li
            JOIN purchase_orders po ON li.purchase_order_id = po.id
            WHERE li.cost_code_id = cc.id AND po.status NOT IN ('draft', 'cancelled')
        ), 0) as committed_amount,
        COALESCE((
            SELECT SUM(li.received_quantity * li.unit_price)
            FROM line_items li
            JOIN purchase_orders po ON li.purchase_order_id = po.id
            WHERE li.cost_code_id = cc.id AND po.status NOT IN ('draft', 'cancelled')
        ), 0) as actual_amount,
        cc.created_at, cc.updated_at
    FROM cost_codes cc";

fn fetch_budget_by_id(conn: &Connection, id: i64) -> rusqlite::Result<Budget> {
    conn.query_row(
        "SELECT id, job_id, total_amount, created_at, updated_at FROM budgets WHERE id = ?1",
        params![id],
        row_to_budget,
    )
}

fn fetch_cost_code_by_id(conn: &Connection, id: i64) -> rusqlite::Result<CostCode> {
    let sql = format!("{} WHERE cc.id = ?1", COST_CODE_SELECT);
    conn.query_row(&sql, params![id], row_to_cost_code)
}

#[tauri::command]
pub fn list_budgets(job_id: i64) -> Result<Vec<Budget>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, job_id, total_amount, created_at, updated_at FROM budgets WHERE job_id = ?1",
        )?;
        let budgets = stmt
            .query_map(params![job_id], row_to_budget)?
            .collect::<rusqlite::Result<Vec<Budget>>>()?;
        Ok(budgets)
    })
}

#[tauri::command]
pub fn get_budget(id: i64) -> Result<Budget, String> {
    with_db(|conn| fetch_budget_by_id(conn, id))
}

#[tauri::command]
pub fn get_or_create_budget(job_id: i64) -> Result<Budget, String> {
    with_db(|conn| {
        let existing: rusqlite::Result<Budget> = conn.query_row(
            "SELECT id, job_id, total_amount, created_at, updated_at FROM budgets WHERE job_id = ?1",
            params![job_id],
            row_to_budget,
        );
        match existing {
            Ok(budget) => Ok(budget),
            Err(rusqlite::Error::QueryReturnedNoRows) => {
                conn.execute(
                    "INSERT INTO budgets (job_id, total_amount) VALUES (?1, 0)",
                    params![job_id],
                )?;
                let id = conn.last_insert_rowid();
                fetch_budget_by_id(conn, id)
            }
            Err(e) => Err(e),
        }
    })
}

#[tauri::command]
pub fn create_budget(budget: NewBudget) -> Result<Budget, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO budgets (job_id, total_amount) VALUES (?1, ?2)",
            params![budget.job_id, budget.total_amount],
        )?;
        let id = conn.last_insert_rowid();
        fetch_budget_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_budget(id: i64, budget: NewBudget) -> Result<Budget, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE budgets SET job_id = ?1, total_amount = ?2, updated_at = datetime('now') WHERE id = ?3",
            params![budget.job_id, budget.total_amount, id],
        )?;
        fetch_budget_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_budget(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute("DELETE FROM budgets WHERE id = ?1", params![id])?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_cost_codes(budget_id: i64) -> Result<Vec<CostCode>, String> {
    with_db(|conn| {
        let sql = format!("{} WHERE cc.budget_id = ?1 ORDER BY cc.code", COST_CODE_SELECT);
        let mut stmt = conn.prepare(&sql)?;
        let codes = stmt
            .query_map(params![budget_id], row_to_cost_code)?
            .collect::<rusqlite::Result<Vec<CostCode>>>()?;
        Ok(codes)
    })
}

#[tauri::command]
pub fn list_cost_codes_by_job(job_id: i64) -> Result<Vec<CostCode>, String> {
    with_db(|conn| {
        let sql = format!(
            "{} JOIN budgets b ON cc.budget_id = b.id WHERE b.job_id = ?1 ORDER BY cc.code",
            COST_CODE_SELECT
        );
        let mut stmt = conn.prepare(&sql)?;
        let codes = stmt
            .query_map(params![job_id], row_to_cost_code)?
            .collect::<rusqlite::Result<Vec<CostCode>>>()?;
        Ok(codes)
    })
}

#[tauri::command]
pub fn create_cost_code(cost_code: NewCostCode) -> Result<CostCode, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO cost_codes (budget_id, code, name, trade, allocated_amount) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                cost_code.budget_id,
                cost_code.code,
                cost_code.name,
                cost_code.trade,
                cost_code.allocated_amount,
            ],
        )?;
        let id = conn.last_insert_rowid();
        fetch_cost_code_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_cost_code(id: i64, cost_code: NewCostCode) -> Result<CostCode, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE cost_codes SET budget_id = ?1, code = ?2, name = ?3, trade = ?4, allocated_amount = ?5, updated_at = datetime('now') WHERE id = ?6",
            params![
                cost_code.budget_id,
                cost_code.code,
                cost_code.name,
                cost_code.trade,
                cost_code.allocated_amount,
                id,
            ],
        )?;
        fetch_cost_code_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_cost_code(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute("DELETE FROM cost_codes WHERE id = ?1", params![id])?;
        Ok(())
    })
}
