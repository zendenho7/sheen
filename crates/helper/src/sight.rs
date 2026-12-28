//! Whether the dock can be seen. What only matters to somebody who looks waits here meanwhile.
use std::sync::{Condvar, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

#[derive(Default)]
pub struct Sight {
    state: Mutex<State>,
    changed: Condvar,
}

#[derive(Default)]
struct State {
    seen: bool,
    over: bool,
    /// Goes up when there is something new to look at.
    nudges: u64,
}

impl Sight {
    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
    fn change(&self, change: impl FnOnce(&mut State)) {
        change(&mut self.state());
        self.changed.notify_all();
    }

    pub fn set(&self, seen: bool) {
        self.change(|s| s.seen = seen);
    }
    /// Ends a [`Sight::rest`] early, since something was just changed.
    pub fn nudge(&self) {
        self.change(|s| s.nudges += 1);
    }
    /// Lets everybody who waits here go, for good.
    pub fn end(&self) {
        self.change(|s| s.over = true);
    }

    /// Waits until the dock is seen. False when it is over.
    #[cfg(unix)]
    pub fn wait(&self) -> bool {
        let state = self.changed.wait_while(self.state(), |s| !s.seen && !s.over);
        !state.unwrap_or_else(PoisonError::into_inner).over
    }
    /// Waits until the dock is seen, or for so long. False when it is over.
    pub fn wait_for(&self, time: Duration) -> bool {
        let waited = self.changed.wait_timeout_while(self.state(), time, |s| !s.seen && !s.over);
        !waited.unwrap_or_else(PoisonError::into_inner).0.over
    }
    /// Waits for so long, or until the dock is hidden. Says whether it is still seen.
    pub fn rest(&self, time: Duration) -> bool {
        let state = self.state();
        let nudges = state.nudges;
        let waited = self.changed.wait_timeout_while(state, time, |s| s.seen && !s.over && s.nudges == nudges);
        let state = waited.unwrap_or_else(PoisonError::into_inner).0;
        state.seen && !state.over
    }
}
