// Ek hi shared AudioContext rakhte hain poori app ke liye. Har baar naya
// AudioContext() banane se browser ka autoplay policy usse "suspended"
// state mein create karta hai jab tak fresh user gesture na ho.
//
// Yahan hum ek hi instance banate hain aur har click/touch/interaction par usse resume
// karte hain, taaki jab bhi alarm khud-ba-khud (GPS ya timer callback se)
// fire ho, context already unlocked mile.

let audioCtx = null;

function getAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  return audioCtx;
}

async function unlock() {
  const ctx = getAudioContext();
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume();
      window.dispatchEvent(new CustomEvent('metro-alarm:audio-unlocked'));
    } catch (err) {
      console.log('Audio unlock failed:', err.message);
    }
  }
}

function isAudioUnlocked() {
  return audioCtx != null && audioCtx.state === 'running';
}

if (typeof window !== 'undefined') {
  ['click', 'touchstart', 'touchend', 'pointerdown', 'keydown'].forEach((event) => {
    document.addEventListener(event, unlock, { passive: true });
  });
}

export { getAudioContext, unlock as ensureAudioUnlocked, isAudioUnlocked };