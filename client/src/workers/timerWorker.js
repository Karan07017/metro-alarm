// timerWorker.js — Best-effort background timer
// Uses Date.now() as the source of truth to handle delayed ticks or OS throttling.

let intervalId = null;
let currentTargetMs = null;

function checkAndTick() {
  const now = Date.now();
  self.postMessage({ type: 'TICK', now });

  if (currentTargetMs && now >= currentTargetMs) {
    self.postMessage({ type: 'TRIGGER', now });
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
  }
}

self.onmessage = (e) => {
  const { action, targetTimeMs } = e.data || {};

  if (action === 'START') {
    currentTargetMs = targetTimeMs ? Number(targetTimeMs) : null;
    if (intervalId) clearInterval(intervalId);

    // Immediate check in case target already passed
    checkAndTick();

    // Best-effort 1-second interval
    intervalId = setInterval(checkAndTick, 1000);
  } else if (action === 'UPDATE_TARGET') {
    currentTargetMs = targetTimeMs ? Number(targetTimeMs) : null;
    checkAndTick();
  } else if (action === 'STOP') {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    currentTargetMs = null;
  }
};
