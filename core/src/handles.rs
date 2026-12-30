//! Things that stay here while JavaScript has only a number for them, a *handle*.

use dtl::{Engine, Value};
use std::cell::RefCell;
use std::sync::Arc;

/// Keeps things under the numbers 0, 1, 2 and so on. The number of something that was
/// removed is used again.
struct Shelf<T>(Vec<Option<T>>);

impl<T> Shelf<T> {
    fn add(&mut self, thing: T) -> usize {
        let free = self.0.iter().position(|place| place.is_none());
        match free {
            Some(handle) => {
                self.0[handle] = Some(thing);
                handle
            }
            None => {
                self.0.push(Some(thing));
                self.0.len() - 1
            }
        }
    }

    fn get(&mut self, handle: usize) -> &mut T {
        self.0[handle].as_mut().expect("JavaScript only uses handles that it has not freed")
    }

    fn remove(&mut self, handle: usize) {
        self.0[handle] = None;
    }
}

thread_local! {
    static ENGINES: RefCell<Shelf<Arc<Engine>>> = const { RefCell::new(Shelf(Vec::new())) };
    static PREPARED: RefCell<Shelf<Value>> = const { RefCell::new(Shelf(Vec::new())) };
}

pub fn add_engine(engine: Engine) -> usize {
    ENGINES.with_borrow_mut(|engines| engines.add(Arc::new(engine)))
}

/// A run holds on to the engine it started with, and so a helper can change the engine
/// that is running it.
pub fn engine(handle: usize) -> Arc<Engine> {
    ENGINES.with_borrow_mut(|engines| engines.get(handle).clone())
}

/// Changes an engine. If something is running on it, that goes on with the old one.
pub fn change_engine<T>(handle: usize, change: impl FnOnce(&mut Engine) -> T) -> T {
    ENGINES.with_borrow_mut(|engines| change(Arc::make_mut(engines.get(handle))))
}

pub fn free_engine(handle: usize) {
    ENGINES.with_borrow_mut(|engines| engines.remove(handle));
}

pub fn add_prepared(value: Value) -> usize {
    PREPARED.with_borrow_mut(|values| values.add(value))
}

pub fn prepared(handle: usize) -> Value {
    PREPARED.with_borrow_mut(|values| values.get(handle).clone())
}

pub fn free_prepared(handle: usize) {
    PREPARED.with_borrow_mut(|values| values.remove(handle));
}
