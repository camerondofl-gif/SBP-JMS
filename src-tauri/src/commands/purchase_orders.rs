use crate::db::connection::with_db;
use crate::models::purchase_order::{LineItem, NewLineItem, NewPurchaseOrder, PurchaseOrder};
use rusqlite::{params, Connection, Row};

fn row_to_po(row: &Row) -> rusqlite::Result<PurchaseOrder> {
    Ok(PurchaseOrder {
        id: row.get(0)?,
        job_id: row.get(1)?,
        po_number: row.get(2)?,
        supplier_id: row.get(3)?,
        status: row.get(4)?,
        issued_date: row.get(5)?,
        notes: row.get(6)?,
        supplier_invoice_ref: row.get(7)?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
        total_amount: row.get(10)?,
    })
}

fn row_to_line_item(row: &Row) -> rusqlite::Result<LineItem> {
    Ok(LineItem {
        id: row.get(0)?,
        purchase_order_id: row.get(1)?,
        description: row.get(2)?,
        quantity: row.get(3)?,
        unit_price: row.get(4)?,
        unit: row.get(5)?,
        cost_code_id: row.get(6)?,
        received_quantity: row.get(7)?,
    })
}

fn fetch_po_by_id(conn: &Connection, id: i64) -> rusqlite::Result<PurchaseOrder> {
    conn.query_row(
        "SELECT po.id, po.job_id, po.po_number, po.supplier_id, po.status,
                po.issued_date, po.notes, po.supplier_invoice_ref, po.created_at, po.updated_at,
                COALESCE(SUM(li.quantity * li.unit_price), 0) as total_amount
         FROM purchase_orders po
         LEFT JOIN line_items li ON li.purchase_order_id = po.id
         WHERE po.id = ?1
         GROUP BY po.id",
        params![id],
        row_to_po,
    )
}

fn fetch_line_item_by_id(conn: &Connection, id: i64) -> rusqlite::Result<LineItem> {
    conn.query_row(
        "SELECT id, purchase_order_id, description, quantity, unit_price, unit, cost_code_id, received_quantity FROM line_items WHERE id = ?1",
        params![id],
        row_to_line_item,
    )
}

/// Update PO status based on received quantities of all line items.
fn update_po_status(conn: &Connection, po_id: i64) -> rusqlite::Result<()> {
    struct ItemStatus {
        total_qty: f64,
        received_qty: f64,
    }

    let mut stmt = conn.prepare(
        "SELECT quantity, received_quantity FROM line_items WHERE purchase_order_id = ?1",
    )?;
    let items: rusqlite::Result<Vec<ItemStatus>> = stmt
        .query_map(params![po_id], |row| {
            Ok(ItemStatus {
                total_qty: row.get(0)?,
                received_qty: row.get(1)?,
            })
        })?
        .collect();
    let items = items?;

    if items.is_empty() {
        return Ok(());
    }

    let any_received = items.iter().any(|i| i.received_qty > 0.0);
    let all_received = items.iter().all(|i| i.received_qty >= i.total_qty);

    if all_received {
        conn.execute(
            "UPDATE purchase_orders SET status = 'received', updated_at = datetime('now') WHERE id = ?1",
            params![po_id],
        )?;
    } else if any_received {
        conn.execute(
            "UPDATE purchase_orders SET status = 'partially_received', updated_at = datetime('now') WHERE id = ?1",
            params![po_id],
        )?;
    }

    Ok(())
}

#[tauri::command]
pub fn list_purchase_orders(job_id: i64) -> Result<Vec<PurchaseOrder>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT po.id, po.job_id, po.po_number, po.supplier_id, po.status,
                    po.issued_date, po.notes, po.supplier_invoice_ref, po.created_at, po.updated_at,
                    COALESCE(SUM(li.quantity * li.unit_price), 0) as total_amount
             FROM purchase_orders po
             LEFT JOIN line_items li ON li.purchase_order_id = po.id
             WHERE po.job_id = ?1
             GROUP BY po.id
             ORDER BY po.created_at DESC",
        )?;
        let pos = stmt
            .query_map(params![job_id], row_to_po)?
            .collect::<rusqlite::Result<Vec<PurchaseOrder>>>()?;
        Ok(pos)
    })
}

#[tauri::command]
pub fn get_purchase_order(id: i64) -> Result<PurchaseOrder, String> {
    with_db(|conn| fetch_po_by_id(conn, id))
}

#[tauri::command]
pub fn create_purchase_order(po: NewPurchaseOrder) -> Result<PurchaseOrder, String> {
    with_db(|conn| {
        let job_number: String = conn.query_row(
            "SELECT job_number FROM jobs WHERE id = ?1",
            params![po.job_id],
            |row| row.get(0),
        )?;
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM purchase_orders WHERE job_id = ?1",
            params![po.job_id],
            |row| row.get(0),
        )?;
        let job_num = job_number.trim_start_matches(|c: char| c == 'J' || c == 'j');
        let po_number = format!("PO{}-{:03}", job_num, count + 1);
        conn.execute(
            "INSERT INTO purchase_orders (job_id, supplier_id, po_number, status, issued_date, notes, supplier_invoice_ref) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                po.job_id,
                po.supplier_id,
                po_number,
                po.status,
                po.issued_date,
                po.notes,
                po.supplier_invoice_ref,
            ],
        )?;
        let id = conn.last_insert_rowid();
        if po.status == "issued" {
            if let Some(supplier_id) = po.supplier_id {
                crate::commands::swms::ensure_subcontractor_swms_for_supplier(
                    conn, po.job_id, supplier_id,
                )?;
            }
        }
        fetch_po_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_purchase_order(id: i64, po: NewPurchaseOrder) -> Result<PurchaseOrder, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE purchase_orders SET job_id = ?1, supplier_id = ?2, status = ?3, issued_date = ?4, notes = ?5, supplier_invoice_ref = ?6, updated_at = datetime('now') WHERE id = ?7",
            params![
                po.job_id,
                po.supplier_id,
                po.status,
                po.issued_date,
                po.notes,
                po.supplier_invoice_ref,
                id,
            ],
        )?;
        if po.status == "issued" {
            if let Some(supplier_id) = po.supplier_id {
                crate::commands::swms::ensure_subcontractor_swms_for_supplier(
                    conn, po.job_id, supplier_id,
                )?;
            }
        }
        fetch_po_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_purchase_order(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute("DELETE FROM purchase_orders WHERE id = ?1", params![id])?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_line_items(purchase_order_id: i64) -> Result<Vec<LineItem>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, purchase_order_id, description, quantity, unit_price, unit, cost_code_id, received_quantity FROM line_items WHERE purchase_order_id = ?1",
        )?;
        let items = stmt
            .query_map(params![purchase_order_id], row_to_line_item)?
            .collect::<rusqlite::Result<Vec<LineItem>>>()?;
        Ok(items)
    })
}

#[tauri::command]
pub fn list_line_items_by_job(job_id: i64) -> Result<Vec<LineItem>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT li.id, li.purchase_order_id, li.description, li.quantity, li.unit_price,
                    li.unit, li.cost_code_id, li.received_quantity
             FROM line_items li
             JOIN purchase_orders po ON po.id = li.purchase_order_id
             WHERE po.job_id = ?1",
        )?;
        let items = stmt
            .query_map(params![job_id], row_to_line_item)?
            .collect::<rusqlite::Result<Vec<LineItem>>>()?;
        Ok(items)
    })
}

#[tauri::command]
pub fn create_line_item(line_item: NewLineItem) -> Result<LineItem, String> {
    with_db(|conn| {
        let received_qty = line_item.received_quantity.unwrap_or(0.0);
        conn.execute(
            "INSERT INTO line_items (purchase_order_id, description, quantity, unit_price, unit, cost_code_id, received_quantity) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                line_item.purchase_order_id,
                line_item.description,
                line_item.quantity,
                line_item.unit_price,
                line_item.unit,
                line_item.cost_code_id,
                received_qty,
            ],
        )?;
        let id = conn.last_insert_rowid();
        update_po_status(conn, line_item.purchase_order_id)?;
        fetch_line_item_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_line_item(id: i64, line_item: NewLineItem) -> Result<LineItem, String> {
    with_db(|conn| {
        let received_qty = line_item.received_quantity.unwrap_or(0.0);
        conn.execute(
            "UPDATE line_items SET purchase_order_id = ?1, description = ?2, quantity = ?3, unit_price = ?4, unit = ?5, cost_code_id = ?6, received_quantity = ?7, updated_at = datetime('now') WHERE id = ?8",
            params![
                line_item.purchase_order_id,
                line_item.description,
                line_item.quantity,
                line_item.unit_price,
                line_item.unit,
                line_item.cost_code_id,
                received_qty,
                id,
            ],
        )?;
        update_po_status(conn, line_item.purchase_order_id)?;
        fetch_line_item_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_line_item(id: i64) -> Result<(), String> {
    with_db(|conn| {
        // Fetch the PO id before deleting so we can update status
        let po_id: i64 = conn.query_row(
            "SELECT purchase_order_id FROM line_items WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )?;
        conn.execute("DELETE FROM line_items WHERE id = ?1", params![id])?;
        update_po_status(conn, po_id)?;
        Ok(())
    })
}

#[tauri::command]
pub fn list_purchase_orders_by_cost_code(cost_code_id: i64) -> Result<Vec<PurchaseOrder>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT DISTINCT po.id, po.job_id, po.po_number, po.supplier_id, po.status,
                    po.issued_date, po.notes, po.supplier_invoice_ref, po.created_at, po.updated_at,
                    COALESCE((SELECT SUM(li2.quantity * li2.unit_price) FROM line_items li2 WHERE li2.purchase_order_id = po.id), 0) as total_amount
             FROM purchase_orders po
             JOIN line_items li ON li.purchase_order_id = po.id AND li.cost_code_id = ?1
             ORDER BY po.po_number",
        )?;
        let pos = stmt
            .query_map(params![cost_code_id], row_to_po)?
            .collect::<rusqlite::Result<Vec<PurchaseOrder>>>()?;
        Ok(pos)
    })
}
