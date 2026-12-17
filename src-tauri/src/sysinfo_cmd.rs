//! Hardware summary used to recommend local models.
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub os: String,
    pub arch: String,
    pub cpu: String,
    pub cores: usize,
    pub ram_gb: f64,
    /// Apple Silicon shares RAM with the GPU, so local models run on the GPU.
    pub apple_silicon: bool,
}

pub fn get() -> SystemInfo {
    use sysinfo::System;
    let arch = std::env::consts::ARCH.to_string();
    let os = std::env::consts::OS.to_string();
    let (cpu, cores, ram) = match System::new() {
        Ok(mut sys) => {
            sys.refresh_memory();
            sys.refresh_cpu_all();
            let cpu = sys.cpus().first().map(|c| c.brand().trim().to_string()).unwrap_or_default();
            (cpu, sys.cpus().len(), sys.total_memory())
        }
        Err(_) => (String::new(), 0, 0), // UI then shows "unknown" and recommends nothing
    };
    SystemInfo {
        apple_silicon: os == "macos" && arch == "aarch64",
        cpu,
        cores,
        ram_gb: (ram as f64 / 1_073_741_824.0 * 10.0).round() / 10.0,
        os,
        arch,
    }
}
