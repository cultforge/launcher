//! Download settings shared by every downloader: how many files at once and
//! a bandwidth cap. The cap paces all streams together: each chunk books its
//! share of time on one clock and sleeps until its slot.

use once_cell::sync::Lazy;
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

static PARALLEL: AtomicUsize = AtomicUsize::new(6);
static BYTES_PER_SEC: AtomicU64 = AtomicU64::new(0);
static NEXT_FREE: Lazy<Mutex<Instant>> = Lazy::new(|| Mutex::new(Instant::now()));

/// Files downloaded at once (1–16).
pub fn parallel() -> usize {
    PARALLEL.load(Ordering::Relaxed).clamp(1, 16)
}

/// How long this chunk has to wait so the total stays under the cap.
fn book(bytes: usize, rate: u64, now: Instant) -> Duration {
    if rate == 0 || bytes == 0 {
        return Duration::ZERO;
    }
    let cost = Duration::from_secs_f64(bytes as f64 / rate as f64);
    let mut next = NEXT_FREE.lock().unwrap();
    // Idle time doesn't bank more than a quarter second of burst.
    let start = (*next).max(now.checked_sub(Duration::from_millis(250)).unwrap_or(now));
    *next = start + cost;
    next.saturating_duration_since(now)
}

/// Call after each received chunk.
pub async fn throttle(bytes: usize) {
    let wait = book(bytes, BYTES_PER_SEC.load(Ordering::Relaxed), Instant::now());
    if !wait.is_zero() {
        tokio::time::sleep(wait).await;
    }
}

#[tauri::command]
pub fn set_download_limits(parallel: u32, kbps: u32) {
    PARALLEL.store((parallel as usize).clamp(1, 16), Ordering::Relaxed);
    BYTES_PER_SEC.store(u64::from(kbps.min(1_000_000)) * 1024, Ordering::Relaxed);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pacing_books_time_per_byte() {
        let now = Instant::now() + Duration::from_secs(5);
        *NEXT_FREE.lock().unwrap() = now;
        assert_eq!(book(1024, 0, now), Duration::ZERO, "no cap, no wait");
        let first = book(1024, 1024, now);
        let second = book(1024, 1024, now);
        assert!(first >= Duration::from_millis(990) && first <= Duration::from_millis(1010), "{first:?}");
        assert!(second >= Duration::from_millis(1990), "{second:?}");
        set_download_limits(99, 0);
        assert_eq!(parallel(), 16);
        set_download_limits(0, 0);
        assert_eq!(parallel(), 1);
        set_download_limits(6, 0);
    }
}
