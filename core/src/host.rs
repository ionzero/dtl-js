//! Asking JavaScript for something while a transform runs.

use crate::requests::to_usize;
use crate::{block, message};
use dtl::values::host::{Host, Reply, Step};
use dtl::Value;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::sync::Arc;

#[link(wasm_import_module = "dtl")]
extern "C" {
    /// Gives JavaScript a message, and gets a block with its answer.
    fn answer(start: *const u8, length: usize) -> *mut u8;
}

/// The message of errors that nobody sees: JavaScript throws the real one.
const RAISED: &str = "it threw an exception";

/// What this program knows about one call to `apply()`.
#[derive(Default)]
pub struct Run {
    /// Whether a function in JavaScript has thrown an exception. JavaScript keeps it,
    /// and throws it again when the run has ended, which should then be soon.
    pub has_failed: AtomicBool,
}

impl Run {
    /// Asks JavaScript something. The answer is nothing if that threw an exception.
    pub fn ask(&self, question: Vec<Value>) -> Option<Value> {
        let answer = ask(question);
        if answer.is_none() {
            self.has_failed.store(true, Relaxed);
        }
        answer
    }
}

/// Asks JavaScript something that is not part of a run. An answer is a list with the
/// result, or an empty list after an exception.
pub fn ask(question: Vec<Value>) -> Option<Value> {
    let question = message::write(&Value::from(question));
    let answer = unsafe { block::take(answer(question.as_ptr(), question.len())) };
    match message::read(&answer) {
        Value::Array(result) => result.get(0),
        other => panic!("{} is not an answer", other.kind()),
    }
}

/// Input that stays in JavaScript.
pub struct InPlace(pub Arc<Run>);

impl Host for InPlace {
    fn read(&self, path: &[Step]) -> Result<Reply, String> {
        let question = vec![Value::text("read"), path_value(path)];
        let Some(Value::Array(found)) = self.0.ask(question) else {
            return Err(RAISED.to_string());
        };
        // ["value", data], ["array", length] or ["object"]
        let detail = found.get(1).unwrap_or_default();
        let Some(Value::Text(kind)) = found.get(0) else {
            panic!("the answer to read starts with a name");
        };
        Ok(match &*kind {
            "object" => Reply::Object,
            "array" => Reply::Array { length: to_usize(&detail) },
            _ => Reply::Value(detail),
        })
    }

    fn keys(&self, path: &[Step]) -> Result<Vec<Arc<str>>, String> {
        let question = vec![Value::text("keys"), path_value(path)];
        let Some(Value::Array(keys)) = self.0.ask(question) else {
            return Err(RAISED.to_string());
        };
        let mut result = Vec::with_capacity(keys.len());
        for key in keys.iter() {
            if let Value::Text(key) = key {
                result.push(key);
            }
        }
        Ok(result)
    }
}

/// A path as a list of texts and numbers.
fn path_value(path: &[Step]) -> Value {
    let mut steps = Vec::with_capacity(path.len());
    for step in path {
        steps.push(match step {
            Step::Index(index) => Value::from(*index as i64),
            Step::Key(key) => Value::Text(key.clone()),
        });
    }
    Value::from(steps)
}
