//! Standalone MCP server for SBP JMS, spoken over stdio for Claude Desktop.
//!
//! It opens the SAME SQLite database the desktop app uses and reuses the app's
//! command functions via `sbp_jms_lib`. See docs/MCP.md for the wiring and
//! docs/MCP-instructions.md for setup.

mod params;
mod server;

use std::path::PathBuf;

use rmcp::transport::stdio;
use rmcp::ServiceExt;

use server::SbpServer;

/// Resolve the directory holding `sbp-jms.db`.
///
/// Defaults to the same per-user app-data dir Tauri uses (macOS:
/// `~/Library/Application Support/com.sbp.jms`). Override with `SBP_JMS_DATA_DIR`
/// (a directory) for tests or non-default installs.
fn data_dir() -> anyhow::Result<PathBuf> {
    if let Ok(dir) = std::env::var("SBP_JMS_DATA_DIR") {
        return Ok(PathBuf::from(dir));
    }
    let base = dirs::data_dir()
        .ok_or_else(|| anyhow::anyhow!("could not resolve the OS data directory"))?;
    Ok(base.join("com.sbp.jms"))
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let dir = data_dir()?;
    std::fs::create_dir_all(&dir)?;
    // Populates the process-global connection in sbp_jms_lib against the same DB file
    // and runs the idempotent schema setup, so the server works even before the app
    // has been launched once.
    sbp_jms_lib::db::init(dir).map_err(|e| anyhow::anyhow!("db init failed: {e}"))?;

    let service = SbpServer::new().serve(stdio()).await?;
    service.waiting().await?;
    Ok(())
}
