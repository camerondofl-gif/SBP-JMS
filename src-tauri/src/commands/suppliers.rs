use crate::db::connection::with_db;
use crate::models::supplier::{NewSupplier, Supplier};
use rusqlite::{params, Connection, Row};

fn row_to_supplier(row: &Row) -> rusqlite::Result<Supplier> {
    Ok(Supplier {
        id: row.get(0)?,
        name: row.get(1)?,
        contact_name: row.get(2)?,
        email: row.get(3)?,
        phone: row.get(4)?,
        abn: row.get(5)?,
        trades: row.get(6)?,
        created_at: row.get(7)?,
        updated_at: row.get(8)?,
    })
}

fn fetch_supplier_by_id(conn: &Connection, id: i64) -> rusqlite::Result<Supplier> {
    conn.query_row(
        "SELECT id, name, contact_name, email, phone, abn, trades, created_at, updated_at FROM suppliers WHERE id = ?1",
        params![id],
        row_to_supplier,
    )
}

#[tauri::command]
pub fn list_suppliers() -> Result<Vec<Supplier>, String> {
    with_db(|conn| {
        let mut stmt = conn.prepare(
            "SELECT id, name, contact_name, email, phone, abn, trades, created_at, updated_at FROM suppliers ORDER BY name ASC",
        )?;
        let suppliers = stmt
            .query_map([], row_to_supplier)?
            .collect::<rusqlite::Result<Vec<Supplier>>>()?;
        Ok(suppliers)
    })
}

#[tauri::command]
pub fn get_supplier(id: i64) -> Result<Supplier, String> {
    with_db(|conn| fetch_supplier_by_id(conn, id))
}

#[tauri::command]
pub fn create_supplier(supplier: NewSupplier) -> Result<Supplier, String> {
    with_db(|conn| {
        conn.execute(
            "INSERT INTO suppliers (name, contact_name, email, phone, abn, trades) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![
                supplier.name,
                supplier.contact_name,
                supplier.email,
                supplier.phone,
                supplier.abn,
                supplier.trades,
            ],
        )?;
        let id = conn.last_insert_rowid();
        fetch_supplier_by_id(conn, id)
    })
}

#[tauri::command]
pub fn update_supplier(id: i64, supplier: NewSupplier) -> Result<Supplier, String> {
    with_db(|conn| {
        conn.execute(
            "UPDATE suppliers SET name = ?1, contact_name = ?2, email = ?3, phone = ?4, abn = ?5, trades = ?6, updated_at = datetime('now') WHERE id = ?7",
            params![
                supplier.name,
                supplier.contact_name,
                supplier.email,
                supplier.phone,
                supplier.abn,
                supplier.trades,
                id,
            ],
        )?;
        fetch_supplier_by_id(conn, id)
    })
}

#[tauri::command]
pub fn delete_supplier(id: i64) -> Result<(), String> {
    with_db(|conn| {
        conn.execute("DELETE FROM suppliers WHERE id = ?1", params![id])?;
        Ok(())
    })
}
