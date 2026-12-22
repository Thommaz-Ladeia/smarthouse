/** WhatsApp e ligação de voz via Twilio REST API. */
const PLACEHOLDER = /^seu_|^your_/i;

function creds() {
  return {
    sid: process.env.TWILIO_ACCOUNT_SID?.trim() ?? '',
    token: process.env.TWILIO_AUTH_TOKEN?.trim() ?? '',
    whatsappFrom: process.env.TWILIO_WHATSAPP_NUMBER?.trim() || 'whatsapp:+14155238886',
    voiceFrom: process.env.TWILIO_VOICE_NUMBER?.trim() ?? '',
  };
}

export function isTwilioConfigured(): boolean {
  const c = creds();
  return Boolean(c.sid && c.token && !PLACEHOLDER.test(c.sid) && !PLACEHOLDER.test(c.token));
}

async function twilioPost(resource: 'Messages' | 'Calls', form: Record<string, string>): Promise<{ success: boolean; message: string }> {
  if (!isTwilioConfigured()) return { success: false, message: 'Twilio não configurado (TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN).' };
  const c = creds();
  try {
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${c.sid}/${resource}.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${c.sid}:${c.token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(form).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return { success: true, message: resource === 'Messages' ? 'WhatsApp enviado.' : 'Ligação iniciada.' };
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    return { success: false, message: `Erro na Twilio: ${err.message || res.statusText}` };
  } catch (err) {
    return { success: false, message: `Falha de conexão com a Twilio: ${(err as Error).message}` };
  }
}

export function sendWhatsApp(to: string, body: string) {
  const from = creds().whatsappFrom;
  return twilioPost('Messages', {
    From: from.startsWith('whatsapp:') ? from : `whatsapp:${from}`,
    To: to.startsWith('whatsapp:') ? to : `whatsapp:${to}`,
    Body: body,
  });
}

export function makeVoiceCall(to: string, speech: string) {
  const from = creds().voiceFrom;
  if (!from) return Promise.resolve({ success: false, message: 'TWILIO_VOICE_NUMBER não configurado para ligações.' });
  const twiml = `<Response><Say language="pt-BR">${speech.replace(/[<&>]/g, '')}</Say></Response>`;
  return twilioPost('Calls', { From: from, To: to, Twiml: twiml });
}
