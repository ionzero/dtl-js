//! The format of messages, which can hold any DTL value. `src/message.js` is the
//! same for JavaScript, and the two must always change together.
//!
//! JSON would be simpler, but it has no undefined and no bytes, and it writes the keys
//! of every row of a table again.
//!
//! A value is one byte that says what it is, and then:
//!
//! | Byte | Value | What follows |
//! | --- | --- | --- |
//! | 0 | undefined | |
//! | 1 | null | |
//! | 2 | false | |
//! | 3 | true | |
//! | 4 | a whole number of 32 bits | the number |
//! | 5 | another number | 64-bit floating point |
//! | 6 | a number that floating point cannot hold | text |
//! | 7 | text | text |
//! | 8 | bytes | a length and the bytes |
//! | 9 | a list | a length and the items |
//! | 10 | an object | a length, and a key and a value for each field |
//! | 11 | a prepared value, only towards DTL | its handle |
//!
//! Text is a length in bytes and then UTF-8. All numbers are little-endian, and lengths
//! and handles have 32 bits.
//!
//! A key is a number: its place in the list of keys that this message has had so far.
//! If it is one past the end of that list, the key is new, and its text follows.

use crate::handles;
use dtl::values::Number;
use dtl::Value;
use std::collections::HashMap;
use std::sync::Arc;

const UNDEFINED: u8 = 0;
const NULL: u8 = 1;
const FALSE: u8 = 2;
const TRUE: u8 = 3;
const INTEGER: u8 = 4;
const FLOAT: u8 = 5;
const LONG_NUMBER: u8 = 6;
const TEXT: u8 = 7;
const BYTES: u8 = 8;
const ARRAY: u8 = 9;
const OBJECT: u8 = 10;
const PREPARED: u8 = 11;

// ---- Reading ----

/// Reads a message from JavaScript. A malformed one is a mistake in this package, and
/// so it stops the program. JavaScript then starts it again.
pub fn read(message: &[u8]) -> Value {
    let mut reader = Reader { rest: message, keys: Vec::new() };
    reader.value()
}

struct Reader<'m> {
    /// What has not been read yet.
    rest: &'m [u8],
    /// The keys so far. Objects with the same keys share their text.
    keys: Vec<Arc<str>>,
}

impl<'m> Reader<'m> {
    fn value(&mut self) -> Value {
        match self.bytes(1)[0] {
            UNDEFINED => Value::Undefined,
            NULL => Value::Null,
            FALSE => Value::Boolean(false),
            TRUE => Value::Boolean(true),
            INTEGER => {
                let number = i32::from_le_bytes(self.array());
                Value::from(i64::from(number))
            }
            // NaN and infinity become undefined.
            FLOAT => {
                let number = f64::from_le_bytes(self.array());
                Value::from(Number::from_f64(number))
            }
            LONG_NUMBER => {
                let digits = self.text();
                Value::from(Number::parse(digits))
            }
            TEXT => Value::text(self.text()),
            BYTES => {
                let length = self.length();
                Value::bytes(self.bytes(length))
            }
            ARRAY => self.list(),
            OBJECT => self.object(),
            PREPARED => handles::prepared(self.length()),
            other => panic!("{other} is not a type of value"),
        }
    }

    fn list(&mut self) -> Value {
        let length = self.length();
        let mut items = Vec::with_capacity(length);
        for _ in 0..length {
            items.push(self.value());
        }
        Value::from(items)
    }

    fn object(&mut self) -> Value {
        let length = self.length();
        let mut fields = Vec::with_capacity(length);
        for _ in 0..length {
            let key = self.key();
            let value = self.value();
            fields.push((key, value));
        }
        Value::Object(fields.into_iter().collect())
    }

    fn key(&mut self) -> Arc<str> {
        let place = self.length();
        if place == self.keys.len() {
            let text = self.text();
            self.keys.push(text.into());
        }
        self.keys[place].clone()
    }

    fn text(&mut self) -> &'m str {
        let length = self.length();
        let bytes = self.bytes(length);
        std::str::from_utf8(bytes).expect("JavaScript writes text as UTF-8")
    }

    fn length(&mut self) -> usize {
        u32::from_le_bytes(self.array()) as usize
    }

    fn array<const N: usize>(&mut self) -> [u8; N] {
        let bytes = self.bytes(N);
        bytes.try_into().expect("bytes() gives as many as it is asked for")
    }

    fn bytes(&mut self, count: usize) -> &'m [u8] {
        let (taken, rest) = self.rest.split_at(count);
        self.rest = rest;
        taken
    }
}

// ---- Writing ----

/// JavaScript's numbers are exact up to this, and so is every whole number below it.
const LARGEST_EXACT: i64 = 1 << 53;

/// Writes a message for JavaScript.
pub fn write(value: &Value) -> Vec<u8> {
    let mut writer = Writer { message: Vec::new(), keys: HashMap::new() };
    writer.value(value);
    writer.message
}

struct Writer {
    message: Vec<u8>,
    /// The place of every key that this message has had so far.
    keys: HashMap<Arc<str>, usize>,
}

impl Writer {
    fn value(&mut self, value: &Value) {
        match value {
            Value::Undefined => self.message.push(UNDEFINED),
            Value::Null => self.message.push(NULL),
            Value::Boolean(false) => self.message.push(FALSE),
            Value::Boolean(true) => self.message.push(TRUE),
            Value::Number(number) => self.number(number),
            Value::Text(text) => {
                self.message.push(TEXT);
                self.bytes(text.as_bytes());
            }
            Value::Bytes(bytes) => {
                self.message.push(BYTES);
                self.bytes(bytes);
            }
            Value::Array(items) => {
                self.message.push(ARRAY);
                self.length(items.len());
                for item in items.iter() {
                    self.value(&item);
                }
            }
            Value::Object(fields) => {
                self.message.push(OBJECT);
                self.length(fields.len());
                for (key, field) in fields.iter() {
                    self.key(key);
                    self.value(&field);
                }
            }
            // JavaScript's regexes are not quite the same, so it gets the text.
            Value::Regex(regex) => {
                let text = format!("/{}/{}", regex.pattern, regex.flags);
                self.message.push(TEXT);
                self.bytes(text.as_bytes());
            }
        }
    }

    fn number(&mut self, number: &Number) {
        if !number.is_whole() {
            self.float(number.to_f64());
            return;
        }
        match number.to_i64() {
            Some(whole) if whole.abs() <= LARGEST_EXACT => match i32::try_from(whole) {
                Ok(small) => {
                    self.message.push(INTEGER);
                    self.message.extend_from_slice(&small.to_le_bytes());
                }
                Err(_) => self.float(whole as f64),
            },
            // JavaScript decides whether to make this a BigInt.
            _ => {
                let digits = number.to_string();
                self.message.push(LONG_NUMBER);
                self.bytes(digits.as_bytes());
            }
        }
    }

    fn float(&mut self, number: f64) {
        self.message.push(FLOAT);
        self.message.extend_from_slice(&number.to_le_bytes());
    }

    fn key(&mut self, key: Arc<str>) {
        if let Some(place) = self.keys.get(&key) {
            self.length(*place);
            return;
        }
        let place = self.keys.len();
        self.length(place);
        self.bytes(key.as_bytes());
        self.keys.insert(key, place);
    }

    fn bytes(&mut self, bytes: &[u8]) {
        self.length(bytes.len());
        self.message.extend_from_slice(bytes);
    }

    fn length(&mut self, length: usize) {
        // WebAssembly has 32-bit addresses, so every length fits.
        self.message.extend_from_slice(&(length as u32).to_le_bytes());
    }
}
