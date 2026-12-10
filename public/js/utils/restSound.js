let audioContext = null

export function prepareRestSound() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (!AudioContext) return
    audioContext ??= new AudioContext()
    if (audioContext.state !== 'running') audioContext.resume().catch(() => {})
  } catch {
    // Audio may be unavailable on this device.
  }
}

export async function playRestSound() {
  try {
    await new Audio('/sounds/timer-end.mp3').play()
    return
  } catch {
    // Use the context unlocked by the set validation if media playback is blocked.
  }

  if (audioContext?.state !== 'running') return
  try {
    const oscillator = audioContext.createOscillator()
    const gain = audioContext.createGain()
    const start = audioContext.currentTime
    oscillator.connect(gain)
    gain.connect(audioContext.destination)
    oscillator.frequency.value = 880
    gain.gain.setValueAtTime(0.3, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5)
    oscillator.start(start)
    oscillator.stop(start + 0.5)
  } catch {
    // Leave the visual notice and vibration available if audio fails.
  }
}
