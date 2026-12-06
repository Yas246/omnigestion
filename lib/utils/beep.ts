// Bip de confirmation du scan (Web Audio). Le son est un confort : il ne lève jamais d'erreur.

let audioContext: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Constructor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Constructor) return null;
  if (!audioContext) audioContext = new Constructor();
  return audioContext;
}

/** À appeler pendant une interaction (clic, touche) : autorise le son sur mobile. */
export function unlockAudio(): void {
  getContext()?.resume().catch(() => {});
}

export function playBeep(kind: 'success' | 'error'): void {
  try {
    const context = getContext();
    if (!context) return;
    if (context.state !== 'running') {
      unlockAudio();
      return;
    }
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.connect(gain);
    gain.connect(context.destination);

    const now = context.currentTime;
    const duration = kind === 'success' ? 0.12 : 0.25;
    oscillator.frequency.setValueAtTime(kind === 'success' ? 1050 : 300, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.15, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  } catch {
    // jamais bloquant
  }
}
