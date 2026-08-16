// Audio.js — Clean, robust Web Audio player

let audioCtx = null;

function getAudioContext() {
  if (!audioCtx && typeof window !== 'undefined') {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  return audioCtx;
}

async function unlock() {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch (err) {
      // ignore
    }
  }
}

function isAudioUnlocked() {
  return audioCtx != null && audioCtx.state === 'running';
}

/**
 * Plays a loud, distinct alarm sequence and triggers hardware vibration.
 */
async function playAlarmSound() {
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch (err) {
      console.error('Audio resume error:', err.message);
    }
  }

  const beep = (delayMs, freq) => {
    setTimeout(() => {
      try {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.5, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
        osc.start();
        osc.stop(ctx.currentTime + 0.35);
      } catch (err) {
        console.error('Beep error:', err);
      }
    }, delayMs);
  };

  // 6-tone alarm melody
  beep(0, 880);
  beep(350, 988);
  beep(700, 1046);
  beep(1100, 880);
  beep(1450, 988);
  beep(1800, 1046);

  if (navigator.vibrate) {
    navigator.vibrate([400, 150, 400, 150, 600]);
  }
}

// Auto-unlock on first user interaction
if (typeof window !== 'undefined') {
  const onFirstInteraction = async () => {
    await unlock();
    if (audioCtx && audioCtx.state === 'running') {
      ['click', 'touchstart', 'pointerdown', 'keydown'].forEach((evt) => {
        document.removeEventListener(evt, onFirstInteraction);
      });
    }
  };

  ['click', 'touchstart', 'pointerdown', 'keydown'].forEach((evt) => {
    document.addEventListener(evt, onFirstInteraction, { passive: true });
  });
}

export {
  getAudioContext,
  unlock as ensureAudioUnlocked,
  isAudioUnlocked,
  playAlarmSound,
};