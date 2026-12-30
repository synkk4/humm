mod nearby;
use chacha20poly1305::{
    aead::{Aead, AeadCore, OsRng},
    ChaCha20Poly1305 as Cipher, KeyInit,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::{BTreeMap, HashSet},
    fs,
    io::{Read, Write},
    net::{Ipv4Addr, SocketAddrV4, TcpStream},
    path::PathBuf,
    sync::{Arc, Mutex},
    time::Duration,
};
use tauri::Manager;
use uuid::Uuid;

type Result<T> = std::result::Result<T, String>;
type History = BTreeMap<String, Entry>;
type Shared = Arc<Mutex<Store>>;
#[derive(Clone, Deserialize, Serialize)]
struct Entry {
    day: String,
    kind: String,
    text: String,
    mood: i8,
    parent: String,
    #[serde(default)]
    clock: u64,
    #[serde(default)]
    home: bool,
}
#[derive(Default, Serialize, Deserialize)]
struct Data {
    entries: History,
    key: String,
    host: String,
    enabled: bool,
}
struct Store {
    invite: Option<nearby::Invite>,
    path: PathBuf,
    data: Data,
}
fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}
impl Store {
    fn save(&self, data: &Data) -> Result<()> {
        let tmp = self.path.with_extension("tmp");
        let mut file = fs::File::create(&tmp).map_err(error)?;
        serde_json::to_writer(&mut file, data).map_err(error)?;
        file.sync_all().map_err(error)?;
        fs::rename(tmp, &self.path).map_err(error)
    }
    fn merge(&mut self, mut incoming: History) -> Result<()> {
        incoming.retain(|id, _| !self.data.entries.contains_key(id));
        if incoming.is_empty() {
            return Ok(());
        }
        let ids: Vec<_> = incoming.keys().cloned().collect();
        self.data.entries.append(&mut incoming);
        // Retain immutable IDs for offline deduplication, but erase deleted content.
        let removed: HashSet<_> = self
            .data
            .entries
            .values()
            .filter(|e| e.kind == "remove")
            .map(|e| e.parent.clone())
            .collect();
        let mut erased = Vec::new();
        if !removed.is_empty() {
            for (id, item) in self.data.entries.iter_mut() {
                if item.kind != "remove"
                    && item.kind != "deleted"
                    && (removed.contains(id) || removed.contains(&item.parent))
                {
                    erased.push((id.clone(), item.clone()));
                    item.kind = "deleted".into();
                    item.text.clear();
                    item.mood = 0;
                }
            }
        }
        if let Err(e) = self.save(&self.data) {
            self.data.entries.extend(erased);
            for id in ids {
                self.data.entries.remove(&id);
            }
            return Err(e);
        }
        Ok(())
    }
}
#[tauri::command]
fn entry_count(state: tauri::State<Shared>) -> Result<usize> {
    Ok(state.lock().map_err(error)?.data.entries.len())
}
#[tauri::command]
fn journal(state: tauri::State<Shared>, entry: Option<Entry>) -> Result<History> {
    let mut store = state.lock().map_err(error)?;
    if let Some(mut e) = entry {
        e.clock = store
            .data
            .entries
            .values()
            .map(|e| e.clock)
            .max()
            .unwrap_or(0)
            .saturating_add(1);
        e.home = cfg!(desktop);
        store.merge([(Uuid::new_v4().to_string(), e)].into())?;
    }
    Ok(store.data.entries.clone())
}
#[tauri::command]
fn pairing(
    state: tauri::State<Shared>,
    config: Option<(String, String, bool)>,
) -> Result<(String, String, bool, bool)> {
    let mut store = state.lock().map_err(error)?;
    if let Some((host, key, enabled)) = config {
        if enabled {
            if !cfg!(desktop) {
                address(&host)?;
            }
            cipher(&key)?;
        }
        let data = Data {
            host,
            key,
            enabled,
            entries: store.data.entries.clone(),
        };
        store.save(&data)?;
        store.invite = None;
        store.data = data;
    }
    let data = &store.data;
    let mut host = data.host.clone();
    if cfg!(desktop) {
        if let Ok(socket) = std::net::UdpSocket::bind("0.0.0.0:0") {
            if socket.connect("192.0.2.1:80").is_ok() {
                host = socket.local_addr().map_err(error)?.ip().to_string()
            }
        }
    }
    Ok((host, data.key.clone(), data.enabled, cfg!(desktop)))
}

const PORT: u16 = 48627;
fn address(host: &str) -> Result<SocketAddrV4> {
    let ip: Ipv4Addr = host
        .parse()
        .map_err(|_| "enter your computer’s local ipv4 address")?;
    if !ip.is_private() && !ip.is_link_local() && !ip.is_loopback() {
        return Err("use a local address".into());
    }
    Ok(SocketAddrV4::new(ip, PORT))
}
fn cipher(key: &str) -> Result<Cipher> {
    Cipher::new_from_slice(&hex::decode(key).map_err(error)?)
        .map_err(|_| "check your pairing key".into())
}
fn connection(stream: &TcpStream) -> Result<()> {
    stream
        .set_read_timeout(Some(Duration::from_secs(8)))
        .map_err(error)?;
    stream
        .set_write_timeout(Some(Duration::from_secs(8)))
        .map_err(error)
}
fn send(stream: &mut TcpStream, key: &Cipher, id: &str, entries: &History) -> Result<()> {
    let nonce = Cipher::generate_nonce(&mut OsRng);
    let bytes = serde_json::to_vec(&(id, entries)).map_err(error)?;
    let body = key.encrypt(&nonce, bytes.as_slice()).map_err(error)?;
    stream
        .write_all(&(body.len() as u64).to_be_bytes())
        .map_err(error)?;
    stream.write_all(&nonce).map_err(error)?;
    stream.write_all(&body).map_err(error)
}
fn receive(stream: &mut TcpStream, key: &Cipher) -> Result<(String, History)> {
    let mut size = [0; 8];
    stream.read_exact(&mut size).map_err(error)?;
    receive_body(stream, key, size)
}
fn receive_body(stream: &mut TcpStream, key: &Cipher, size: [u8; 8]) -> Result<(String, History)> {
    let mut nonce = [0; 12];
    let len = u64::from_be_bytes(size);
    if len > 128 * 1024 * 1024 {
        return Err("sync exceeds 128 mb".into());
    }
    stream.read_exact(&mut nonce).map_err(error)?;
    let mut body = vec![0; len as usize];
    stream.read_exact(&mut body).map_err(error)?;
    let bytes = key
        .decrypt((&nonce).into(), body.as_slice())
        .map_err(|_| "check your pairing key")?;
    serde_json::from_slice(&bytes).map_err(error)
}
#[cfg(desktop)]
fn serve(mut stream: TcpStream, state: &Shared) -> Result<()> {
    connection(&stream)?;
    let key = {
        let store = state.lock().map_err(error)?;
        if !store.data.enabled {
            return Ok(());
        }
        store.data.key.clone()
    };
    let secret = cipher(&key)?;
    let mut size = [0; 8];
    stream.read_exact(&mut size).map_err(error)?;
    if &size == nearby::MAGIC {
        return nearby::accept(&mut stream, state);
    }
    let (id, incoming) = receive_body(&mut stream, &secret, size)?;
    let entries = {
        let mut store = state.lock().map_err(error)?;
        if !store.data.enabled || store.data.key != key {
            return Ok(());
        }
        store.merge(incoming)?;
        store.data.entries.clone()
    };
    send(&mut stream, &secret, &format!("reply-{id}"), &entries)
}
#[tauri::command]
async fn sync_home(state: tauri::State<'_, Shared>, candidate: Option<String>) -> Result<()> {
    let state = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let (host, key, entries) = {
            let store = state.lock().map_err(error)?;
            if !store.data.enabled {
                return Err("sync is off".into());
            }
            (
                store.data.host.clone(),
                store.data.key.clone(),
                store.data.entries.clone(),
            )
        };
        let mut stream = TcpStream::connect_timeout(
            &address(candidate.as_deref().unwrap_or(&host))?.into(),
            Duration::from_secs(4),
        )
        .map_err(error)?;
        connection(&stream)?;
        let secret = cipher(&key)?;
        let id = Uuid::new_v4().to_string();
        send(&mut stream, &secret, &id, &entries)?;
        let (reply, incoming) = receive(&mut stream, &secret)?;
        if reply != format!("reply-{id}") {
            return Err("invalid reply".into());
        }
        let mut store = state.lock().map_err(error)?;
        if store.data.enabled && store.data.key == key {
            store.merge(incoming)?;
            if let Some(next) = candidate {
                let old = std::mem::replace(&mut store.data.host, next);
                if let Err(e) = store.save(&store.data) {
                    store.data.host = old;
                    return Err(e);
                }
            }
        }
        Ok(())
    })
    .await
    .map_err(error)?
}
#[tauri::command]
fn effect(wave: String, volume: f64, strength: f64) {
    #[cfg(target_os = "ios")]
    unsafe {
        extern "C" {
            fn humm_play(wave: *const std::ffi::c_char, volume: f64, strength: f64);
        }
        if let Ok(data) = std::ffi::CString::new(wave) {
            humm_play(data.as_ptr(), volume, strength)
        }
    }
    #[cfg(not(target_os = "ios"))]
    let _ = (wave, volume, strength);
}
#[tauri::command]
fn feedback(snapshot: String, tap: bool) {
    #[cfg(target_os = "ios")]
    unsafe {
        extern "C" {
            fn humm_update(data: *const std::ffi::c_char, tap: bool);
        }
        if let Ok(value) = std::ffi::CString::new(snapshot) {
            humm_update(value.as_ptr(), tap)
        }
    }
    #[cfg(not(target_os = "ios"))]
    let _ = (snapshot, tap);
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            fs::create_dir_all(&dir)?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&dir, fs::Permissions::from_mode(0o700))?;
            }
            let path = dir.join("journal.json");
            let data = if path.try_exists()? {
                serde_json::from_reader(fs::File::open(&path)?)?
            } else {
                Data {
                    key: hex::encode(Cipher::generate_key(&mut OsRng)),
                    ..Default::default()
                }
            };
            let store = Store {
                path,
                data,
                invite: None,
            };
            store.save(&store.data)?;
            let state = Arc::new(Mutex::new(store));
            app.manage(state.clone());
            #[cfg(desktop)]
            std::thread::spawn(move || loop {
                if state.lock().unwrap().data.enabled {
                    if let Ok(listener) = std::net::TcpListener::bind(("0.0.0.0", PORT)) {
                        if listener.set_nonblocking(true).is_ok() {
                            #[cfg(target_os = "linux")]
                            let service = nearby::advertise();
                            while state.lock().unwrap().data.enabled {
                                if let Ok((stream, peer)) = listener.accept() {
                                    if address(&peer.ip().to_string()).is_ok() {
                                        let _ = serve(stream, &state);
                                    }
                                } else {
                                    std::thread::sleep(Duration::from_millis(500));
                                }
                            }
                            #[cfg(target_os = "linux")]
                            if let Some(service) = service {
                                let _ = service.shutdown();
                            }
                        }
                    }
                }
                std::thread::sleep(Duration::from_secs(1));
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            nearby::invite,
            nearby::pair_home,
            nearby::discover,
            entry_count,
            journal,
            pairing,
            sync_home,
            effect,
            feedback
        ])
        .run(tauri::generate_context!())
        .expect("could not open humm");
}

#[cfg(all(test, desktop))]
mod tests {
    use super::*;
    #[test]
    fn offline_changes_survive_reconnect_and_retry() {
        let path = std::env::temp_dir().join(Uuid::new_v4().to_string());
        let key = hex::encode(Cipher::generate_key(&mut OsRng));
        let entry = Entry {
            day: "2026-12-29".into(),
            text: "walk".into(),
            kind: "task".into(),
            parent: String::new(),
            mood: 0,
            clock: 1,
            home: true,
        };
        let data = Data {
            enabled: true,
            key: key.clone(),
            entries: [("home".into(), entry.clone())].into(),
            ..Default::default()
        };
        let state = Arc::new(Mutex::new(Store {
            path: path.clone(),
            invite: None,
            data,
        }));
        let phone: History = [(
            "phone".into(),
            Entry {
                home: false,
                text: "read".into(),
                ..entry
            },
        )]
        .into();
        for retry in 0..3 {
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let mut stream = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
            let server = state.clone();
            let handle = std::thread::spawn(move || serve(listener.accept().unwrap().0, &server));
            let secret = if retry == 0 {
                Cipher::new(&Cipher::generate_key(&mut OsRng))
            } else {
                cipher(&key).unwrap()
            };
            send(&mut stream, &secret, "test", &phone).unwrap();
            if retry == 0 {
                assert!(handle.join().unwrap().is_err());
                assert_eq!(state.lock().unwrap().data.entries.len(), 1);
            } else {
                let (id, merged) = receive(&mut stream, &secret).unwrap();
                assert_eq!(id, "reply-test");
                assert_eq!(merged.len(), 2);
                handle.join().unwrap().unwrap();
                let saved: Data = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
                assert_eq!(saved.entries["home"].text, "walk");
                assert_eq!(saved.entries["phone"].text, "read");
            }
        }
        let mut store = state.lock().unwrap();
        let mut removed = store.data.entries["phone"].clone();
        removed.kind = "remove".into();
        removed.parent = "phone".into();
        removed.text.clear();
        store
            .merge([("deletion".into(), removed.clone())].into())
            .unwrap();
        removed.kind = "more".into();
        removed.text = "offline thought".into();
        store.merge([("late".into(), removed)].into()).unwrap();
        let saved: Data = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        assert!(saved.entries["phone"].text.is_empty());
        assert!(saved.entries["late"].text.is_empty());
        fs::remove_file(path).unwrap();
    }
}
