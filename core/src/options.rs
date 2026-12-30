//! The options of one run.

use crate::host::Run;
use dtl::values::{Object, Value};
use dtl::{Options, Settings};
use std::sync::atomic::Ordering::Relaxed;
use std::sync::Arc;
use std::time::Duration;

/// Reads the settings from the object that `src/options.js` makes. It has already
/// checked them. One that is missing keeps its default, and null means no limit.
pub fn read_settings(options: &Object) -> Settings {
    let mut settings = Settings::default();
    settings.tetchy = is_on(options, "tetchy");
    if let Some(Some(depth)) = read_limit(options, "depth") {
        settings.depth = depth;
    }
    if let Some(Some(size)) = read_limit(options, "host_cache_size") {
        settings.host_cache_size = size;
    }
    if let Some(limit) = read_limit(options, "max_value_size") {
        settings.max_value_size = limit;
    }
    if let Some(limit) = read_limit(options, "max_total_size") {
        settings.max_total_size = limit;
    }
    if let Some(limit) = read_limit(options, "time_limit_ms") {
        settings.time_limit = limit.map(milliseconds);
    }
    if let Some(limit) = read_limit(options, "regex_time_limit_ms") {
        settings.regex_time_limit = limit.map(milliseconds);
    }
    settings
}

/// Whether an option is there, and true.
pub fn is_on(options: &Object, name: &str) -> bool {
    matches!(options.get(name), Some(Value::Boolean(true)))
}

fn milliseconds(count: usize) -> Duration {
    Duration::from_millis(count as u64)
}

/// Nothing if the option is missing, and `Some(None)` if it is null.
fn read_limit(options: &Object, name: &str) -> Option<Option<usize>> {
    match options.get(name)? {
        Value::Null => Some(None),
        Value::Number(number) => {
            // More than WebAssembly can address is the same as all of it.
            let number = number.to_i64().unwrap_or(i64::MAX);
            Some(Some(usize::try_from(number).unwrap_or(usize::MAX)))
        }
        _ => None,
    }
}

/// Calls `body` with the options for a run. The options contain functions that ask
/// JavaScript, so they can only exist during this call.
pub fn with<T>(options: &Object, run: &Arc<Run>, body: impl FnOnce(&Options) -> T) -> T {
    let usual = Options::default();
    let has_clock = is_on(options, "has_clock");
    let has_random = is_on(options, "has_random");
    let timezone = match options.get("timezone") {
        Some(Value::Text(name)) => Some(name),
        _ => None,
    };

    let debug = |label: &str, value: &Value| {
        run.ask(vec![Value::text("debug"), Value::text(label), value.clone()]);
    };
    let warn = |advice: &str| {
        run.ask(vec![Value::text("warn"), Value::text(advice)]);
    };
    let clock = || {
        if !has_clock {
            return (usual.clock)();
        }
        match run.ask(vec![Value::text("clock")]) {
            Some(Value::Number(time)) => time.floor().to_i64().unwrap_or_default(),
            _ => 0,
        }
    };
    let random = |buffer: &mut [u8]| {
        if !has_random {
            return (usual.random)(buffer);
        }
        let count = Value::from(buffer.len() as i64);
        // JavaScript has checked that there are enough.
        if let Some(Value::Bytes(bytes)) = run.ask(vec![Value::text("random"), count]) {
            buffer.copy_from_slice(&bytes);
        }
    };

    body(&Options {
        settings: Some(read_settings(options)),
        timezone: timezone.as_deref(),
        stop: &|| run.has_failed.load(Relaxed),
        data: Some(run),
        debug: &debug,
        warn: &warn,
        clock: &clock,
        random: &random,
    })
}
