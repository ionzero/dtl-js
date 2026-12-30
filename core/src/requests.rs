//! Everything that JavaScript can ask for.

use crate::host::{ask, InPlace, Run};
use crate::{handles, helper, options};
use dtl::values::{from_json, to_json, Array};
use dtl::{Engine, Error, Value};
use std::sync::Arc;

/// Does what a message asks. The reply is a list: `[true, result]`, or
/// `[false, kind of error, message]`.
pub fn perform(message: Value) -> Value {
    let Value::Array(message) = message else { panic!("a message is a list") };
    let name = text(&message, 0);
    match dispatch(&name, &message) {
        Ok(result) => Value::from(vec![Value::from(true), result]),
        Err(error) => {
            let kind = Value::text(kind_of(&error));
            let explanation = Value::text(error.to_string());
            Value::from(vec![Value::from(false), kind, explanation])
        }
    }
}

fn dispatch(name: &str, message: &Array) -> Result<Value, Error> {
    match name {
        "version" => return Ok(Value::text(env!("CARGO_PKG_VERSION"))),
        "new_engine" => return Ok(handle_value(handles::add_engine(new_engine()))),
        "free_engine" => handles::free_engine(number(message, 1)),
        "prepare" => return Ok(handle_value(handles::add_prepared(value(message, 1)))),
        "free_prepared" => handles::free_prepared(number(message, 1)),
        "set_timezone" => {
            let timezone = text(message, 2);
            handles::change_engine(number(message, 1), |engine| engine.set_timezone(&timezone))?;
        }
        "add_helper" => return Ok(Value::from(add_helper(message))),
        "apply" => return apply(message),
        "transform" => {
            return helper::transform(number(message, 1), value(message, 2), &value(message, 3));
        }
        "validate" => return Ok(validate(message)),
        other => panic!("there is no request {other}"),
    }
    Ok(Value::Undefined)
}

/// An engine that gets its time zones from JavaScript.
fn new_engine() -> Engine {
    let mut engine = Engine::new();
    engine.set_zone_lookup(Arc::new(|zone, time| {
        let question = vec![Value::text("zone"), Value::text(zone), Value::from(time)];
        match ask(question) {
            Some(Value::Number(minutes)) => minutes.to_i64(),
            _ => None,
        }
    }));
    engine
}

/// `["add_helper", engine, name, type, function]`. False if there is no such type.
fn add_helper(message: &Array) -> bool {
    let (name, kind) = (text(message, 2), text(message, 3));
    let Some(helper) = helper::make(&name, &kind, value(message, 4)) else {
        return false;
    };
    handles::change_engine(number(message, 1), |engine| engine.register(helper));
    true
}

/// `["apply", engine, input, transforms, name, options]`
fn apply(message: &Array) -> Result<Value, Error> {
    let engine = handles::engine(number(message, 1));
    let input = value(message, 2);
    let transforms = value(message, 3);
    let name = match value(message, 4) {
        Value::Text(name) => Some(name),
        _ => None,
    };
    let Value::Object(settings) = value(message, 5) else { panic!("options are an object") };

    let run = Arc::new(Run::default());
    let result = options::with(&settings, &run, |options| {
        if options::is_on(&settings, "stays_in_javascript") {
            let host = Arc::new(InPlace(run.clone()));
            engine.apply_host(host, &transforms, name.as_deref(), options)
        } else {
            engine.apply(&input, &transforms, name.as_deref(), options)
        }
    })?;
    if options::is_on(&settings, "as_json") {
        // There is no JSON for undefined.
        let json = to_json(&result);
        return Ok(json.map_or(Value::Undefined, |json| Value::text(json.to_string())));
    }
    Ok(result)
}

/// `["validate", engine, transform]`
fn validate(message: &Array) -> Value {
    let engine = handles::engine(number(message, 1));
    let transform = to_json(&value(message, 2)).unwrap_or_default();
    let report = engine.validate(&transform);
    let report = serde_json::to_value(report).expect("a report is plain data");
    from_json(report)
}

/// A short name for each kind of error, which users find in `error.code`.
fn kind_of(error: &Error) -> &'static str {
    match error {
        Error::Parse { .. } => "parse",
        Error::Regex { .. } => "regex",
        Error::RegexFailed { .. } => "regex_failed",
        Error::RegexTimeLimit { .. } => "regex_time_limit",
        Error::TimeLimit { .. } => "time_limit",
        Error::TooDeep { .. } => "too_deep",
        Error::TooLarge { .. } | Error::RangeTooLong { .. } => "too_large",
        Error::UnknownHelper(_) => "unknown_helper",
        Error::UnknownTimezone(_) => "timezone",
        Error::Unusable(_) | Error::MissingPath { .. } => "tetchy",
        // JavaScript has an exception for each of these, and throws that instead.
        Error::Stopped | Error::Helper { .. } | Error::Host { .. } => "exception",
    }
}

fn value(message: &Array, index: usize) -> Value {
    message.get(index).unwrap_or_default()
}

fn text(message: &Array, index: usize) -> Arc<str> {
    match value(message, index) {
        Value::Text(text) => text,
        other => panic!("part {index} of the message is {}, and not text", other.kind()),
    }
}

fn number(message: &Array, index: usize) -> usize {
    to_usize(&value(message, index))
}

pub fn to_usize(value: &Value) -> usize {
    match value {
        Value::Number(number) => number.to_i64().and_then(|n| n.try_into().ok()).unwrap_or(0),
        other => panic!("{} is not a number", other.kind()),
    }
}

fn handle_value(handle: usize) -> Value {
    Value::from(handle as i64)
}
