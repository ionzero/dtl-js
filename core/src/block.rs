//! Memory that is passed between JavaScript and WebAssembly.
//!
//! JavaScript can see all the memory of this program, but only this program can
//! reserve some. A message on its way out is in a *block*: four bytes with the length
//! of the message (little-endian, as everything in WebAssembly), and then the message.

/// How many bytes the length takes.
const HEADER: usize = 4;

/// Reserves memory for JavaScript to write to.
#[no_mangle]
pub extern "C" fn allocate(size: usize) -> *mut u8 {
    let memory = vec![0u8; size].into_boxed_slice();
    Box::into_raw(memory).cast()
}

/// Frees memory from `allocate()`, or a whole block.
///
/// # Safety
/// The size must be the one that was reserved. For a block that includes the header.
#[no_mangle]
pub unsafe extern "C" fn release(start: *mut u8, size: usize) {
    let memory = std::ptr::slice_from_raw_parts_mut(start, size);
    drop(Box::from_raw(memory));
}

/// Makes a block for JavaScript, which has to release it.
pub fn give(message: &[u8]) -> *mut u8 {
    let mut block = Vec::with_capacity(HEADER + message.len());
    let length = message.len() as u32;
    block.extend_from_slice(&length.to_le_bytes());
    block.extend_from_slice(message);
    Box::into_raw(block.into_boxed_slice()).cast()
}

/// Copies the message out of a block that JavaScript made, and frees the block.
///
/// # Safety
/// `start` must be what `answer()` gave, and can be used only once.
pub unsafe fn take(start: *mut u8) -> Vec<u8> {
    let header = std::slice::from_raw_parts(start, HEADER);
    let length = u32::from_le_bytes([header[0], header[1], header[2], header[3]]) as usize;
    let message = std::slice::from_raw_parts(start.add(HEADER), length).to_vec();
    release(start, HEADER + length);
    message
}
