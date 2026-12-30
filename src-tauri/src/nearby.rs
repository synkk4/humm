use super::*;
use spake2::{Ed25519Group, Identity, Password, Spake2};
#[cfg(desktop)]
use std::time::Instant;

pub const MAGIC: &[u8; 8] = b"HUMMPAIR";
#[cfg(desktop)]
pub struct Invite {
    code: String,
    issued: Instant,
}

#[cfg(mobile)]
pub struct Invite;

#[cfg(mobile)]
#[tauri::command]
pub fn invite() -> Result<String> {
    Err("open humm on your computer".into())
}

#[cfg(desktop)]
#[tauri::command]
pub fn invite(state: tauri::State<Shared>) -> Result<String> {
    let mut store = state.lock().map_err(error)?;
    if !store.data.enabled {
        return Err("enable home sync first".into());
    }
    // Never store a short code on disk or advertise it with the service.
    let random = Cipher::generate_nonce(&mut OsRng);
    let code = format!(
        "{:06}",
        u64::from_le_bytes(random[..8].try_into().unwrap()) % 1_000_000
    );
    store.invite = Some(Invite {
        code: code.clone(),
        issued: Instant::now(),
    });
    Ok(code)
}

fn exchange(stream: &mut TcpStream, code: &str, home: bool) -> Result<Cipher> {
    let a = Identity::new(b"humm-mobile-v1");
    let b = Identity::new(b"humm-home-v1");
    let password = Password::new(code.as_bytes());
    let (session, outgoing) = if home {
        Spake2::<Ed25519Group>::start_b(&password, &a, &b)
    } else {
        Spake2::<Ed25519Group>::start_a(&password, &a, &b)
    };
    let mut incoming = vec![0; outgoing.len()];
    stream.write_all(&outgoing).map_err(error)?;
    stream.read_exact(&mut incoming).map_err(error)?;
    let secret = session.finish(&incoming).map_err(|_| "pairing failed")?;
    Cipher::new_from_slice(&secret).map_err(error)
}

#[cfg(desktop)]
pub fn accept(stream: &mut TcpStream, state: &Shared) -> Result<()> {
    // Consume the invitation before reading peer data, including on failed attempts.
    let invite = state
        .lock()
        .map_err(error)?
        .invite
        .take()
        .ok_or("no invitation")?;
    if invite.issued.elapsed() >= Duration::from_secs(120) {
        return Err("code expired".into());
    }
    let session = exchange(stream, &invite.code, true)?;
    let store = state.lock().map_err(error)?;
    if !store.data.enabled {
        return Err("sync disabled".into());
    }
    let key = hex::decode(&store.data.key).map_err(error)?;
    drop(store);
    let nonce = Cipher::generate_nonce(&mut OsRng);
    let body = session.encrypt(&nonce, key.as_slice()).map_err(error)?;
    stream.write_all(&nonce).map_err(error)?;
    stream.write_all(&body).map_err(error)
}

fn join(stream: &mut TcpStream, code: &str) -> Result<String> {
    stream.write_all(MAGIC).map_err(error)?;
    let session = exchange(stream, code, false)?;
    let mut nonce = [0; 12];
    let mut body = [0; 48];
    stream.read_exact(&mut nonce).map_err(error)?;
    stream.read_exact(&mut body).map_err(error)?;
    let key = session
        .decrypt((&nonce).into(), body.as_slice())
        .map_err(|_| "check the code")?;
    Ok(hex::encode(key))
}

#[tauri::command]
pub async fn pair_home(host: String, code: String) -> Result<String> {
    if code.len() != 6 || !code.bytes().all(|b| b.is_ascii_digit()) {
        return Err("enter all six digits".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let mut stream =
            TcpStream::connect_timeout(&address(&host)?.into(), Duration::from_secs(4))
                .map_err(error)?;
        connection(&stream)?;
        join(&mut stream, &code)
            .map_err(|_| "ask your computer for a new code and try again".into())
    })
    .await
    .map_err(error)?
}

#[cfg(target_os = "linux")]
pub fn advertise() -> Option<mdns_sd::ServiceDaemon> {
    use mdns_sd::{ServiceDaemon, ServiceInfo};
    let name = fs::read_to_string("/etc/hostname").unwrap_or_default();
    let label: String = name
        .trim()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-')
        .take(40)
        .collect();
    let label = if label.is_empty() { "home" } else { &label };
    let info = ServiceInfo::new(
        "_humm._tcp.local.",
        label,
        &format!("{label}.local."),
        "",
        PORT,
        None,
    )
    .ok()?
    .enable_addr_auto();
    let daemon = ServiceDaemon::new().ok()?;
    if daemon.register(info).is_err() {
        let _ = daemon.shutdown();
        return None;
    }
    Some(daemon)
}

#[tauri::command]
pub async fn discover() -> Result<Vec<(String, String)>> {
    #[cfg(target_os = "ios")]
    return tauri::async_runtime::spawn_blocking(|| {
        extern "C" {
            fn humm_discover(out: *mut u8, capacity: i32) -> i32;
        }
        let mut buf = vec![0; 16384];
        let n = unsafe { humm_discover(buf.as_mut_ptr(), buf.len() as i32) };
        if n <= 0 {
            return Err("allow local network access to find your computer".to_owned());
        }
        serde_json::from_slice(&buf[..n as usize]).map_err(error)
    })
    .await
    .map_err(error)?;
    #[cfg(not(target_os = "ios"))]
    Ok(Vec::new())
}

#[cfg(all(test, desktop))]
mod tests {
    use super::*;
    #[test]
    fn one_attempt_per_invitation() {
        for (age, code) in [(0, "003457"), (0, "003456"), (130, "003456")] {
            let key = hex::encode(Cipher::generate_key(&mut OsRng));
            let data = Data {
                enabled: true,
                key: key.clone(),
                ..Default::default()
            };
            let state = Arc::new(Mutex::new(Store {
                path: PathBuf::new(),
                data,
                invite: Some(Invite {
                    code: "003456".into(),
                    issued: Instant::now() - Duration::from_secs(age),
                }),
            }));
            let server = state.clone();
            let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            let mut client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
            let handle = std::thread::spawn(move || serve(listener.accept().unwrap().0, &server));
            let result = join(&mut client, code);
            if code == "003456" && age == 0 {
                assert_eq!(result.unwrap(), key)
            } else {
                assert!(result.is_err())
            }
            let _ = handle.join().unwrap();
            assert!(state.lock().unwrap().invite.is_none());
        }
    }
}
