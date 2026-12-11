use std::fs::File;
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread::sleep;
use std::time::Duration;
use tauri::{Manager, RunEvent};

struct PythonBackendState(Mutex<Option<Child>>);

static BACKEND_STARTED: AtomicBool = AtomicBool::new(false);
static STATIC_SERVER: Mutex<Option<Child>> = Mutex::new(None);

fn resolve_dist_dir() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            candidates.push(parent.join("_up_").join("dist"));
            candidates.push(parent.join("dist"));
        }
    }
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("dist"));
        candidates.push(cwd.join("..").join("dist"));
    }
    candidates.into_iter().find(|p| p.join("index.html").exists())
}

fn wait_for_http(port: u16) {
    for _ in 0..100 {
        if TcpStream::connect(("127.0.0.1", port)).is_ok() {
            return;
        }
        sleep(Duration::from_millis(50));
    }
}

fn spawn_static_server() -> Option<Child> {
    let dist_dir = resolve_dist_dir()?;
    let (python_bin, python_pre) = get_python_executable();
    let mut cmd = Command::new(python_bin);
    cmd.args(python_pre)
        .arg("-m")
        .arg("http.server")
        .arg("18421")
        .arg("--bind")
        .arg("127.0.0.1")
        .current_dir(dist_dir)
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    quiet(&mut cmd);
    let child = cmd.spawn().ok()?;
    wait_for_http(18421);
    Some(child)
}

#[tauri::command]
fn get_backend_url() -> String {
    "http://127.0.0.1:18420".to_string()
}

fn quiet(cmd: &mut Command) -> &mut Command {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd
}

fn probe(bin: &str, pre: &[&str]) -> bool {
    let mut c = Command::new(bin);
    c.args(pre).arg("-c").arg("import fastapi, uvicorn")
        .stdout(Stdio::null()).stderr(Stdio::null());
    quiet(&mut c).status().map(|s| s.success()).unwrap_or(false)
}

/// Returns (program, leading args). Prefers an interpreter that already has the backend deps.
fn get_python_executable() -> (String, Vec<String>) {
    if let Ok(custom) = std::env::var("COINRECOVER_PYTHON") {
        return (custom, vec![]);
    }
    let candidates: [(&str, &[&str]); 3] = [("py", &["-3"]), ("python", &[]), ("python3", &[])];
    for (bin, pre) in candidates.iter() {
        if probe(bin, pre) {
            return (bin.to_string(), pre.iter().map(|s| s.to_string()).collect());
        }
    }
    ("python".to_string(), vec![])
}

fn now_str() -> String {
    format!("{:?}", std::time::SystemTime::now())
}

fn resolve_backend_script(app: &tauri::AppHandle) -> Option<(PathBuf, PathBuf)> {
    // 1. Check bundled resource directory (production Windows installer)
    // Tauri 将 ../python_backend 打包到 _up_/python_backend
    if let Ok(resource_dir) = app.path().resource_dir() {
        // 尝试多个可能的路径
        let candidates = [
            resource_dir.join("python_backend").join("main.py"),
            resource_dir.join("_up_").join("python_backend").join("main.py"),
            resource_dir.join("..").join("python_backend").join("main.py"),
        ];
        
        for candidate in &candidates {
            if candidate.exists() {
                let work_dir = candidate.parent().unwrap().to_path_buf();
                println!("找到后端脚本: {:?}", candidate);
                println!("工作目录: {:?}", work_dir);
                return Some((candidate.clone(), work_dir));
            }
        }
    }

    // 2. Check workspace root during local development
    if let Ok(cwd) = std::env::current_dir() {
        let candidates = [
            cwd.join("python_backend").join("main.py"),
            cwd.join("..").join("python_backend").join("main.py"),
        ];
        for candidate in candidates {
            if candidate.exists() {
                let root = candidate
                    .parent()
                    .and_then(|p| p.parent())
                    .map(PathBuf::from)
                    .unwrap_or(cwd.clone());
                println!("开发环境找到后端脚本: {:?}", candidate);
                return Some((candidate, root));
            }
        }
    }
    
    println!("未找到后端脚本");
    None
}

fn get_log_file_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            let log_dir = PathBuf::from(&local_app_data).join("CoinRecover").join("logs");
            let _ = std::fs::create_dir_all(&log_dir);
            return log_dir.join("backend.log");
        }
    }
    
    // 回退到临时目录
    let temp_dir = std::env::temp_dir();
    let log_dir = temp_dir.join("CoinRecover").join("logs");
    let _ = std::fs::create_dir_all(&log_dir);
    log_dir.join("backend.log")
}

fn get_data_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            let data_dir = PathBuf::from(&local_app_data).join("CoinRecover").join("data");
            let _ = std::fs::create_dir_all(&data_dir);
            return data_dir;
        }
    }
    
    // 回退到临时目录
    let temp_dir = std::env::temp_dir();
    let data_dir = temp_dir.join("CoinRecover").join("data");
    let _ = std::fs::create_dir_all(&data_dir);
    data_dir
}

fn spawn_python_backend(app: &tauri::AppHandle) -> Option<Child> {
    let (script_path, work_dir) = resolve_backend_script(app)?;
    let (python_bin, python_pre) = get_python_executable();
    
    println!("使用 Python 可执行文件: {} {:?}", python_bin, python_pre);
    println!("后端脚本路径: {:?}", script_path);
    println!("工作目录: {:?}", work_dir);
    
    let log_file = get_log_file_path();
    let data_dir = get_data_dir();
    
    println!("日志文件: {:?}", log_file);
    println!("数据目录: {:?}", data_dir);
    
    let mut cmd = Command::new(&python_bin);
    cmd.args(&python_pre)
        .arg(&script_path)
        .current_dir(&work_dir)
        .env("COINRECOVER_HOST", "127.0.0.1")
        .env("COINRECOVER_PORT", "18420")
        .env("COINRECOVER_DATA_DIR", data_dir.to_string_lossy().to_string());
    
    // 设置输出重定向到日志文件
    match File::create(&log_file) {
        Ok(log_file_handle) => {
            match log_file_handle.try_clone() {
                Ok(out) => {
                    cmd.stdout(Stdio::from(out)).stderr(Stdio::from(log_file_handle));
                }
                Err(_) => {
                    cmd.stdout(Stdio::null()).stderr(Stdio::from(log_file_handle));
                }
            }
        }
        Err(e) => {
            eprintln!("无法创建日志文件 {:?}: {}", log_file, e);
            cmd.stdout(Stdio::null()).stderr(Stdio::null());
        }
    }
    
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    
    match cmd.spawn() {
        Ok(child) => {
            println!("成功启动后端进程，PID: {:?}", child.id());
            
            // 记录启动信息到日志
            let _ = std::fs::write(
                log_file.with_extension("startup.log"),
                format!("启动时间: {}\nPython: {} {:?}\n脚本: {:?}\n工作目录: {:?}\n数据目录: {:?}\n",
                    now_str(),
                    python_bin,
                    python_pre,
                    script_path,
                    work_dir,
                    data_dir
                )
            );
            
            Some(child)
        }
        Err(e) => {
            eprintln!("启动后端失败: {}", e);
            
            // 记录错误到日志
            let _ = std::fs::write(
                log_file.with_extension("error.log"),
                format!("启动失败时间: {}\n错误: {}\nPython: {}\n脚本: {:?}\n",
                    now_str(),
                    e,
                    python_bin,
                    script_path
                )
            );
            
            None
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    if let Some(child) = spawn_static_server() {
        if let Ok(mut guard) = STATIC_SERVER.lock() {
            *guard = Some(child);
        }
    }

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(PythonBackendState(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![get_backend_url])
        .build(tauri::generate_context!())
        .expect("error while building CoinRecover Tauri application");

    app.run(|app_handle, event| {
        if !BACKEND_STARTED.swap(true, Ordering::SeqCst) {
            let child = spawn_python_backend(app_handle);
            let state = app_handle.state::<PythonBackendState>();
            if let Ok(mut guard) = state.0.lock() {
                *guard = child;
            };
        }

        if let RunEvent::Exit = event {
            let state = app_handle.state::<PythonBackendState>();
            if let Ok(mut guard) = state.0.lock() {
                if let Some(mut child) = guard.take() {
                    let _ = child.kill();
                    let _ = child.wait();
                }
            };
            if let Ok(mut guard) = STATIC_SERVER.lock() {
                if let Some(mut child) = guard.take() {
                    let _ = child.kill();
                    let _ = child.wait();
                }
            }
        }
    });
}
