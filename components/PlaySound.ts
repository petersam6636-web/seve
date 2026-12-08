
let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;

  const AudioContextClass =
    window.AudioContext ||
    (window as typeof window & {
      webkitAudioContext?: typeof AudioContext;
    }).webkitAudioContext;

  if (!AudioContextClass) return null;

  audioContext ??= new AudioContextClass();

  return audioContext;
}

export async function unlockSound(): Promise<void> {
  const context = getAudioContext();

  if (context && context.state === "suspended") {
    await context.resume();
  }
}

async function playTone(
  frequency: number,
  duration: number,
  volume: number
): Promise<void> {
  const context = getAudioContext();

  if (!context) return;

  if (context.state === "suspended") {
    await context.resume();
  }

  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = "sine";
  oscillator.frequency.value = frequency;

  gain.gain.setValueAtTime(volume, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(
    0.001,
    context.currentTime + duration
  );

  oscillator.connect(gain);
  gain.connect(context.destination);

  oscillator.start();
  oscillator.stop(context.currentTime + duration);
}

export async function playSentSound(): Promise<void> {
  await playTone(880, 0.09, 0.83);
}

export async function playReceivedSound(): Promise<void> {
  await playTone(660, 0.12, 0.95);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await playTone(880, 0.14, 1.01);
}