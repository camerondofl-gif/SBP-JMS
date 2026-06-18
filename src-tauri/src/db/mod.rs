pub mod connection;

use std::path::PathBuf;

pub fn init(app_data_dir: PathBuf) -> Result<(), Box<dyn std::error::Error>> {
    connection::initialize(app_data_dir)?;
    Ok(())
}
