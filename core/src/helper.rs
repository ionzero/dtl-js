//! Helpers that are written in JavaScript.

use crate::host::Run;
use dtl::values::Kind;
use dtl::{Context, Error, Helper, Value};
use std::cell::RefCell;
use std::sync::Arc;

/// The types that a helper can have a function for. Null as a first argument counts as
/// undefined.
const KINDS: [Kind; 8] = [
    Kind::Undefined,
    Kind::Boolean,
    Kind::Number,
    Kind::Text,
    Kind::Bytes,
    Kind::Array,
    Kind::Object,
    Kind::Regex,
];

thread_local! {
    /// The helpers that are running now, each called by the one before it.
    ///
    /// A helper can ask to run a transform, which needs the context of its call. That
    /// request comes from JavaScript, which cannot hold a context, only a number: the
    /// place in this list. The lifetime is not really 'static. `Calling` removes the
    /// pointer before the context ends.
    static CALLS: RefCell<Vec<*const Context<'static>>> = const { RefCell::new(Vec::new()) };
}

/// Keeps a context in `CALLS` for as long as this exists.
struct Calling {
    place: usize,
}

impl Calling {
    fn new(context: &Context) -> Self {
        let pointer: *const Context = context;
        let place = CALLS.with_borrow_mut(|calls| {
            calls.push(pointer.cast());
            calls.len() - 1
        });
        Calling { place }
    }
}

impl Drop for Calling {
    fn drop(&mut self) {
        CALLS.with_borrow_mut(|calls| calls.truncate(self.place));
    }
}

/// Makes a helper for one type of first argument, or for `*`, which is any type.
/// `function` is the number that JavaScript has for the function to call. The result is
/// nothing if there is no such type.
pub fn make(name: &str, kind: &str, function: Value) -> Option<Helper> {
    let owner = name.to_string();
    let body = move |context: &Context, args: &[Value]| {
        let calling = Calling::new(context);
        // There is always one argument, even if the expression has none.
        let given = &args[..context.argument_count()];
        let mut question =
            vec![Value::text("helper"), function.clone(), Value::from(calling.place as i64)];
        question.extend_from_slice(given);
        run_of(context).ask(question).ok_or_else(|| Error::Helper {
            name: owner.clone(),
            message: "it threw an exception".to_string(),
        })
    };
    let helper = Helper::new(&[name]);
    if kind == "*" {
        return Some(helper.on_any(body));
    }
    let kind = KINDS.into_iter().find(|known| known.to_string() == kind)?;
    Some(helper.on(kind, body))
}

fn run_of<'c>(context: &'c Context) -> &'c Arc<Run> {
    let data = context.host_data().and_then(|data| data.downcast_ref());
    data.expect("options.rs gives every run its data")
}

/// Runs a transform for a helper that is running now.
pub fn transform(place: usize, input: Value, transform: &Value) -> Result<Value, Error> {
    let context = CALLS.with_borrow(|calls| calls[place]);
    // The helper has not returned, because it is what asked for this. So its context
    // is still there.
    let context = unsafe { &*context };
    let result = context.transform(input, transform);
    if result.is_err() {
        // The helper gets this error now, and may be able to do without a result.
        let run = run_of(context);
        run.has_failed.store(false, std::sync::atomic::Ordering::Relaxed);
    }
    result
}
