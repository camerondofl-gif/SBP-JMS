use crate::db::connection::with_db;
use crate::models::dashboard::{DashboardKpis, DashboardTask, RecentPurchaseOrder};
use rusqlite::{params, Row};

fn row_to_recent_po(row: &Row) -> rusqlite::Result<RecentPurchaseOrder> {
    Ok(RecentPurchaseOrder {
        id: row.get(0)?,
        po_number: row.get(1)?,
        status: row.get(2)?,
        total_amount: row.get(3)?,
        created_at: row.get(4)?,
        job_id: row.get(5)?,
        supplier_name: row.get(6)?,
    })
}

fn row_to_dashboard_task(row: &Row) -> rusqlite::Result<DashboardTask> {
    Ok(DashboardTask {
        id: row.get(0)?,
        name: row.get(1)?,
        start_date: row.get(2)?,
        end_date: row.get(3)?,
        bar_color: row.get(4)?,
        job_id: row.get(5)?,
        job_name: row.get(6)?,
        version_name: row.get(7)?,
    })
}

#[tauri::command]
pub fn get_dashboard_kpis() -> Result<DashboardKpis, String> {
    with_db(|conn| {
        let active_jobs_count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM jobs WHERE status = 'active'",
            [],
            |row| row.get(0),
        )?;

        let open_pos_count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM purchase_orders WHERE status IN ('draft', 'issued', 'partially_received')",
            [],
            |row| row.get(0),
        )?;

        let pos_value_this_month: f64 = conn.query_row(
            "SELECT COALESCE(SUM(li.quantity * li.unit_price), 0)
             FROM purchase_orders po
             JOIN line_items li ON li.purchase_order_id = po.id
             WHERE strftime('%Y-%m', po.created_at) = strftime('%Y-%m', 'now')",
            [],
            |row| row.get(0),
        )?;

        Ok(DashboardKpis {
            active_jobs_count,
            open_pos_count,
            pos_value_this_month,
        })
    })
}

#[tauri::command]
pub fn list_recent_purchase_orders(limit: i64) -> Result<Vec<RecentPurchaseOrder>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT po.id, po.po_number, po.status,
                    COALESCE(SUM(li.quantity * li.unit_price), 0) as total_amount,
                    po.created_at, po.job_id, s.name
             FROM purchase_orders po
             LEFT JOIN line_items li ON li.purchase_order_id = po.id
             LEFT JOIN suppliers s ON po.supplier_id = s.id
             GROUP BY po.id
             ORDER BY po.created_at DESC
             LIMIT ?1",
        )?;

        let pos = stmt
            .query_map(params![limit], row_to_recent_po)?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        Ok(pos)
    })
}

#[tauri::command]
pub fn list_tasks_for_date(date: String) -> Result<Vec<DashboardTask>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT pt.id, pt.name, pt.start_date, pt.end_date, pt.bar_color,
                    j.id, j.name, pv.name
             FROM programme_tasks pt
             JOIN programme_versions pv ON pt.version_id = pv.id
             JOIN jobs j ON pv.job_id = j.id
             WHERE pt.task_type = 'task'
               AND pt.start_date <= ?1
               AND pt.end_date >= ?1
               AND j.status = 'active'
             ORDER BY pt.start_date",
        )?;

        let tasks = stmt
            .query_map(params![&date], row_to_dashboard_task)?
            .collect::<rusqlite::Result<Vec<_>>>()?;

        Ok(tasks)
    })
}
