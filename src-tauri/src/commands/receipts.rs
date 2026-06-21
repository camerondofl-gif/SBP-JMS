use crate::db::connection::with_db;
use crate::models::receipt::{NewReceipt, Receipt};
use rusqlite::{params, Connection, Row};

fn row_to_receipt(row: &Row) -> rusqlite::Result<Receipt> {
    Ok(Receipt {
        id: row.get(0)?,
        purchase_order_id: row.get(1)?,
        invoice_reference: row.get(2)?,
        date: row.get(3)?,
        total_ex_tax: row.get(4)?,
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

fn fetch_receipt_by_id(conn: &Connection, id: i64) -> rusqlite::Result<Receipt> {
    conn.query_row(
        "SELECT id, purchase_order_id, invoice_reference, date, total_ex_tax, created_at, updated_at FROM receipts WHERE id = ?1",
        params![id],
        row_to_receipt,
    )
}

/// Recompute PO status from its line items' received quantities.
/// (Mirrors purchase_orders::update_po_status; duplicated here to honour the
/// "commands import only from models/ and db/" convention.)
fn update_po_status(conn: &Connection, po_id: i64) -> rusqlite::Result<()> {
    let mut stmt =
        conn.prepare("SELECT quantity, received_quantity FROM line_items WHERE purchase_order_id = ?1")?;
    let items: Vec<(f64, f64)> = stmt
        .query_map(params![po_id], |row| Ok((row.get(0)?, row.get(1)?)))?
        .collect::<rusqlite::Result<Vec<(f64, f64)>>>()?;

    if items.is_empty() {
        return Ok(());
    }

    let any_received = items.iter().any(|(_, recv)| *recv > 0.0);
    let all_received = items.iter().all(|(qty, recv)| *recv >= *qty);

    if all_received {
        conn.execute(
            "UPDATE purchase_orders SET status = 'received', updated_at = datetime('now') WHERE id = ?1 AND status NOT IN ('cancelled')",
            params![po_id],
        )?;
    } else if any_received {
        conn.execute(
            "UPDATE purchase_orders SET status = 'partially_received', updated_at = datetime('now') WHERE id = ?1 AND status NOT IN ('cancelled')",
            params![po_id],
        )?;
    } else {
        // Nothing received (e.g. all claims deleted) — revert a received-state PO back to issued.
        conn.execute(
            "UPDATE purchase_orders SET status = 'issued', updated_at = datetime('now') WHERE id = ?1 AND status IN ('partially_received','received')",
            params![po_id],
        )?;
    }

    Ok(())
}

#[tauri::command]
pub fn list_receipts(purchase_order_id: i64) -> Result<Vec<Receipt>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, purchase_order_id, invoice_reference, date, total_ex_tax, created_at, updated_at FROM receipts WHERE purchase_order_id = ?1 ORDER BY date ASC, created_at ASC",
        )?;
        let receipts = stmt
            .query_map(params![purchase_order_id], row_to_receipt)?
            .collect::<rusqlite::Result<Vec<Receipt>>>()?;
        Ok(receipts)
    })
}

/// Create a receipt event: stores the per-line claimed quantities, increments each
/// line item's received_quantity by that amount, and computes total_ex_tax from the
/// line items' unit prices.
#[tauri::command]
pub fn create_receipt(receipt: NewReceipt) -> Result<Receipt, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO receipts (purchase_order_id, invoice_reference, date, total_ex_tax) VALUES (?1, ?2, ?3, 0)",
            params![receipt.purchase_order_id, receipt.invoice_reference, receipt.date],
        )?;
        let receipt_id = conn.last_insert_rowid();

        let mut total_ex_tax = 0.0;
        for line in &receipt.lines {
            let unit_price: f64 = conn.query_row(
                "SELECT unit_price FROM line_items WHERE id = ?1",
                params![line.line_item_id],
                |row| row.get(0),
            )?;
            conn.execute(
                "INSERT INTO receipt_line_items (receipt_id, line_item_id, quantity) VALUES (?1, ?2, ?3)",
                params![receipt_id, line.line_item_id, line.quantity],
            )?;
            conn.execute(
                "UPDATE line_items SET received_quantity = received_quantity + ?1, updated_at = datetime('now') WHERE id = ?2",
                params![line.quantity, line.line_item_id],
            )?;
            total_ex_tax += line.quantity * unit_price;
        }

        conn.execute(
            "UPDATE receipts SET total_ex_tax = ?1 WHERE id = ?2",
            params![total_ex_tax, receipt_id],
        )?;
        update_po_status(conn, receipt.purchase_order_id)?;
        fetch_receipt_by_id(conn, receipt_id)
    })
}

/// Update only the metadata of a receipt (invoice reference + date). The claimed
/// quantities and total are derived from the per-line breakdown and are not edited here.
#[tauri::command]
pub fn update_receipt(
    id: i64,
    invoice_reference: Option<String>,
    date: String,
) -> Result<Receipt, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE receipts SET invoice_reference = ?1, date = ?2, updated_at = datetime('now') WHERE id = ?3",
            params![invoice_reference, date, id],
        )?;
        fetch_receipt_by_id(conn, id)
    })
}

/// Delete a receipt and reverse the quantities it added back out of the line items,
/// so the per-line claim figures and PO status reconcile.
#[tauri::command]
pub fn delete_receipt(id: i64) -> Result<(), String> {
    with_db(|conn| {
        let po_id: i64 = conn.query_row(
            "SELECT purchase_order_id FROM receipts WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )?;

        let mut stmt =
            conn.prepare("SELECT line_item_id, quantity FROM receipt_line_items WHERE receipt_id = ?1")?;
        let lines: Vec<(i64, f64)> = stmt
            .query_map(params![id], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<rusqlite::Result<Vec<(i64, f64)>>>()?;

        for (line_item_id, quantity) in lines {
            conn.execute(
                "UPDATE line_items SET received_quantity = MAX(received_quantity - ?1, 0), updated_at = datetime('now') WHERE id = ?2",
                params![quantity, line_item_id],
            )?;
        }

        conn.execute("DELETE FROM receipts WHERE id = ?1", params![id])?;
        update_po_status(conn, po_id)?;
        Ok(())
    })
}
