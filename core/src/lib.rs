//! The part of dtl-js that runs as WebAssembly. It passes values between JavaScript
//! and DTL, and has no rules of the language in it.
//!
//! Each side has one function that the other can call: JavaScript calls `request()`,
//! and this calls `answer()`. Both take a message and give one back. A message is
//! one DTL value, in the format that `message.rs` describes, and it is always a
//! list that starts with the name of what to do.
//!
//! WebAssembly here has only one thread. A helper can use DTL again while a transform
//! waits for it, so `request()` can be running more than once, one inside the other.

mod block;
mod handles;
mod helper;
mod host;
mod message;
mod options;
mod requests;

/// Does what a message asks. `start` and `length` say where it is, and the result is a
/// block with the reply (see `block.rs`), which JavaScript has to release.
///
/// # Safety
/// Only `src/instance.js` calls this, with memory that it got from `allocate()`.
#[no_mangle]
pub unsafe extern "C" fn request(start: *const u8, length: usize) -> *mut u8 {
    let message = std::slice::from_raw_parts(start, length);
    let reply = requests::perform(message::read(message));
    block::give(&message::write(&reply))
}
