/**
 * soundService.ts — Browser Web Audio API sound alerts for Emergency Dispatch
 * Generates an attention-grabbing medical chime/siren without external audio files.
 */

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

/**
 * Play a double-tone high-priority dispatch chime (800Hz -> 1000Hz)
 */
export function playEmergencyAlertSound() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    // Two-tone attention tone
    osc.frequency.setValueAtTime(880, now);
    osc.frequency.setValueAtTime(1174.66, now + 0.15);
    osc.frequency.setValueAtTime(880, now + 0.3);
    osc.frequency.setValueAtTime(1174.66, now + 0.45);

    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.7);
  } catch {
    // Audio autostart might be blocked until user interacts with document
  }
}

/**
 * Dispatcher Notification Webhook Trigger (Twilio / Slack / Custom SMS Webhook)
 */
export async function notifyDispatcherWebhook(emergencyData: any) {
  const webhookUrl = (import.meta as any).env?.VITE_DISPATCH_WEBHOOK_URL as string | undefined;
  if (!webhookUrl || !webhookUrl.startsWith('http')) return;

  try {
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'EMERGENCY_DISPATCH_REQUESTED',
        timestamp: new Date().toISOString(),
        emergencyId: emergencyData.emergencyId,
        patientName: emergencyData.patientName,
        phone: emergencyData.contactNumber,
        address: emergencyData.address,
        emergencyType: emergencyData.emergencyType,
        numberOfPatients: emergencyData.numberOfPatients,
        severity: emergencyData.severity,
        coordinates: {
          lat: emergencyData.latitude,
          lng: emergencyData.longitude,
        },
      }),
    });
  } catch (err) {
    console.warn('[Webhook] Dispatch notification webhook could not be delivered:', err);
  }
}
