// ver 1.10

// ========================= CONFIG =========================

const GENESYS_CLIENT_ID = '3f58b8d4-f9e5-4107-a51b-84f8cc913af3';
const GENESYS_REGION = 'mypurecloud.ie';
const GENESYS_REDIRECT_URI = window.location.origin + window.location.pathname;

let currentAudioBlob = null;        // WAV generato o caricato
let lastPlainText = '';             // testo pulito usato per TTS → default ttsString
let currentGenesysAudioBlob = null; // audio scaricato per preview


const DEFAULT_AZURE_TOKEN_ENDPOINT = 'https://westeurope.api.cognitive.microsoft.com/sts/v1.0/issueToken';
const AZURE_TTS_ENDPOINT_SUFFIX = '/cognitiveservices/v1';


// fallback statico (puoi espandere con altre lingue)
const GOOGLE_VOICE_MAP = {
  'it-IT': [
    { value: 'it-IT-Neural2-A', label: 'Neural2 A (Femminile)' },
    { value: 'it-IT-Neural2-C', label: 'Neural2 C (Maschile)' },
    { value: 'it-IT-Standard-A', label: 'Standard A (Femminile)' },
    { value: 'it-IT-Standard-B', label: 'Standard B (Femminile)' },
    { value: 'it-IT-Wavenet-A', label: 'Wavenet A (Femminile)' },
    { value: 'it-IT-Wavenet-B', label: 'Wavenet B (Femminile)' }
  ],
  'en-US': [
    { value: 'en-US-Neural2-F', label: 'Neural2 F (Femminile)' },
    { value: 'en-US-Neural2-J', label: 'Neural2 J (Maschile)' }
  ]
};

const AZURE_VOICE_MAP = {
  'it-IT': [
    { value: 'it-IT-ElsaNeural', label: 'Elsa Neural (Femminile)' },
    { value: 'it-IT-IsabellaNeural', label: 'Isabella Neural (Femminile)' },
    { value: 'it-IT-DiegoNeural', label: 'Diego Neural (Maschile)' }
  ],
  'en-US': [
    { value: 'en-US-JennyNeural', label: 'Jenny Neural (Femminile)' },
    { value: 'en-US-GuyNeural', label: 'Guy Neural (Maschile)' }
  ],
  'en-GB': [
    { value: 'en-GB-SoniaNeural', label: 'Sonia Neural (Femminile)' },
    { value: 'en-GB-RyanNeural', label: 'Ryan Neural (Maschile)' }
  ],
  'es-ES': [
    { value: 'es-ES-ElviraNeural', label: 'Elvira Neural (Femminile)' },
    { value: 'es-ES-AlvaroNeural', label: 'Alvaro Neural (Maschile)' }
  ],
  'fr-FR': [
    { value: 'fr-FR-DeniseNeural', label: 'Denise Neural (Femminile)' },
    { value: 'fr-FR-HenriNeural', label: 'Henri Neural (Maschile)' }
  ],
  'de-DE': [
    { value: 'de-DE-KatjaNeural', label: 'Katja Neural (Femminile)' },
    { value: 'de-DE-ConradNeural', label: 'Conrad Neural (Maschile)' }
  ]
};



// ========================= INIT =========================

window.onload = () => {
  loadProviderSettings();
  loadCachedVoices();
  loadHistory();

  updateGenesysStatus(false);
  checkGenesysAuth();
  log('App inizializzata');
};

function getSelectedProvider() {
  return document.getElementById('ttsProvider')?.value || 'google';
}

function loadProviderSettings() {
  const provider = localStorage.getItem('tts_provider') || 'google';
  const googleKey = localStorage.getItem('google_tts_key') || '';
  const azureEndpoint = localStorage.getItem('azure_tts_endpoint') || DEFAULT_AZURE_TOKEN_ENDPOINT;
  const azureSubscriptionKey = localStorage.getItem('azure_tts_subscription_key') || '';

  const providerSel = document.getElementById('ttsProvider');
  const googleKeyInput = document.getElementById('apiKey');
  const azureEndpointInput = document.getElementById('azureEndpoint');
  const azureSubscriptionKeyInput = document.getElementById('azureSubscriptionKey');

  if (providerSel) providerSel.value = provider;
  if (googleKeyInput) googleKeyInput.value = googleKey;
  if (azureEndpointInput) azureEndpointInput.value = azureEndpoint;
  if (azureSubscriptionKeyInput) azureSubscriptionKeyInput.value = azureSubscriptionKey;

  onProviderChange(false);
}

function saveProviderSettings() {
  const provider = getSelectedProvider();
  localStorage.setItem('tts_provider', provider);

  if (provider === 'google') {
    const key = document.getElementById('apiKey').value.trim();
    if (!key) {
      showStatus('❌ Inserisci una Google API key valida', 'error');
      log('Google API key non valida');
      return;
    }
    localStorage.setItem('google_tts_key', key);
    showStatus('✅ Impostazioni Google salvate', 'success');
    log('Google API key salvata in localStorage');
  } else {
    const endpoint = document.getElementById('azureEndpoint').value.trim() || DEFAULT_AZURE_TOKEN_ENDPOINT;
    const subscriptionKey = document.getElementById('azureSubscriptionKey').value.trim();

    if (!subscriptionKey) {
      showStatus('❌ Inserisci una Azure subscription key valida', 'error');
      log('Azure subscription key non valida');
      return;
    }

    localStorage.setItem('azure_tts_endpoint', endpoint);
    localStorage.setItem('azure_tts_subscription_key', subscriptionKey);
    showStatus('✅ Impostazioni Microsoft salvate', 'success');
    log('Azure endpoint e subscription key salvati in localStorage');
  }
}

function onProviderChange(reloadVoices = true) {
  const provider = getSelectedProvider();
  const googleBox = document.getElementById('googleSettings');
  const azureBox = document.getElementById('azureSettings');

  if (googleBox) googleBox.style.display = provider === 'google' ? 'block' : 'none';
  if (azureBox) azureBox.style.display = provider === 'azure' ? 'block' : 'none';

  localStorage.setItem('tts_provider', provider);

  if (reloadVoices) {
    updateVoices();
  }
}


// ========================= GOOGLE TTS =========================

function saveoldKey() {
    const key = document.getElementById('apiKey').value.trim();
    if (!key) {
        showStatus('❌ Inserisci una API key valida', 'error');
         log('API key non valida');
        return;
    }
    localStorage.setItem('google_tts_key', key);
    showStatus('✅ API Key salvata', 'success');
    log('API key salvata in Local Storage');
}

// ========================= VOCI  TTS =========================

function getVoiceCacheKey(provider, lang) {
  return `voices_${provider}_${lang}`;
}

function loadCachedVoices() {
  const provider = getSelectedProvider();
  const lang = document.getElementById('language').value;
  const cached = localStorage.getItem(getVoiceCacheKey(provider, lang));

  if (cached) {
    updateVoiceSelect(JSON.parse(cached));
  } else {
    updateVoices();
  }
}



function updateVoices() {
  const provider = getSelectedProvider();
  const lang = document.getElementById('language').value;
  const cached = localStorage.getItem(getVoiceCacheKey(provider, lang));

  if (cached) {
    updateVoiceSelect(JSON.parse(cached));
    return;
  }

  const voices = provider === 'google'
    ? (GOOGLE_VOICE_MAP[lang] || [])
    : (AZURE_VOICE_MAP[lang] || []);

  updateVoiceSelect(voices);
}

function updateVoiceSelect(voices) {
  const sel = document.getElementById('voice');
  sel.innerHTML = voices.map(v =>
    `<option value="${v.value}">${v.label}</option>`
  ).join('');
}


function getAzureRegionFromTokenEndpoint(tokenEndpoint) {
  const url = new URL(tokenEndpoint);
  const hostParts = url.hostname.split('.');
  if (!hostParts.length || !hostParts[0]) {
    throw new Error('Impossibile ricavare la region dall’endpoint Azure');
  }
  return hostParts[0];
}

function buildAzureVoicesListEndpoint(tokenEndpoint) {
  const region = getAzureRegionFromTokenEndpoint(tokenEndpoint);
  return `https://${region}.tts.speech.microsoft.com/cognitiveservices/voices/list`;
}


async function refreshVoices() {
  const provider = getSelectedProvider();
  const lang = document.getElementById('language').value;

  if (provider === 'google') {
    const key = localStorage.getItem('google_tts_key');
    if (!key) {
      showStatus('❌ Salva prima la Google API key per refreshare le voci', 'error');
      return;
    }

    showStatus('⏳ Caricamento voci da Google TTS...', 'info');
    log(`Refresh voci Google per ${lang}...`);

    try {
      const res = await fetch(`https://texttospeech.googleapis.com/v1/voices?key=${key}&languageCode=${lang}`);
      if (!res.ok) throw new Error(`Errore ${res.status}`);
      const data = await res.json();

      const voices = (data.voices || []).map(v => {
        const name = v.name;
        const parts = name.split('-');

        let type = 'Standard';
        if (name.toLowerCase().includes('chirp3')) type = 'Chirp3 HD';
        else if (name.toLowerCase().includes('chirp')) type = 'Chirp HD';
        else if (name.toLowerCase().includes('neural2')) type = 'Neural2';
        else if (name.toLowerCase().includes('wavenet')) type = 'WaveNet';
        else if (name.toLowerCase().includes('standard')) type = 'Standard';
        else type = 'Altro';

        const variant = parts[parts.length - 1];
        const gender = v.ssmlGender || 'UNKNOWN';

        return {
          value: name,
          label: `${type} ${variant} (${gender})`
        };
      });

      localStorage.setItem(getVoiceCacheKey(provider, lang), JSON.stringify(voices));
      updateVoiceSelect(voices);
      showStatus(`✅ ${voices.length} voci Google caricate`, 'success');
    } catch (e) {
      showStatus(`❌ Errore refresh voci Google: ${e.message}`, 'error');
      log(e.message);
    }

    return;
  }

  const tokenEndpoint = localStorage.getItem('azure_tts_endpoint') || DEFAULT_AZURE_TOKEN_ENDPOINT;
  const subscriptionKey = localStorage.getItem('azure_tts_subscription_key');

  if (!subscriptionKey) {
    showStatus('❌ Salva prima la Azure subscription key per refreshare le voci', 'error');
    return;
  }

  showStatus('⏳ Caricamento voci da Microsoft Azure...', 'info');
  log(`Refresh voci Azure per ${lang}...`);

  try {
    const url = buildAzureVoicesListEndpoint(tokenEndpoint);

    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'Ocp-Apim-Subscription-Key': subscriptionKey
      }
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Errore ${res.status} ${txt}`.trim());
    }

    const data = await res.json();

    let voices = (data || [])
      .filter(v => v.Locale === lang || (v.SecondaryLocaleList || []).includes(lang))
      .map(v => {
        const shortName = v.ShortName;
        const displayName = v.DisplayName || shortName;
        const gender = v.Gender || 'UNKNOWN';
        const voiceType = v.VoiceType || 'Voice';
        const styles = Array.isArray(v.StyleList) && v.StyleList.length
          ? ` – stili: ${v.StyleList.slice(0, 3).join(', ')}`
          : '';

        return {
          value: shortName,
          label: `${displayName} (${voiceType}, ${gender})${styles}`
        };
      });

    voices.sort((a, b) => a.label.localeCompare(b.label));

    if (!voices.length) {
      showStatus(`ℹ️ Nessuna voce Azure trovata per ${lang}, uso fallback locale`, 'info');
      log(`Nessuna voce Azure trovata per ${lang}, fallback locale`);
      voices = AZURE_VOICE_MAP[lang] || [];
    }

    localStorage.setItem(getVoiceCacheKey(provider, lang), JSON.stringify(voices));
    updateVoiceSelect(voices);
    showStatus(`✅ ${voices.length} voci Microsoft caricate`, 'success');
  } catch (e) {
    showStatus(`❌ Errore refresh voci Microsoft: ${e.message}`, 'error');
    log(e.message);

    const fallback = AZURE_VOICE_MAP[lang] || [];
    updateVoiceSelect(fallback);
  }
}


function updateSliderValue(type) {
    const slider = document.getElementById(type);
    const span = document.getElementById(type + 'Value');
    span.textContent = type === 'speed' ? slider.value + 'x' : slider.value;
}

function insertSSML(type) {
    const ta = document.getElementById('ssmlText');
    if (!ta) {
        showStatus('❌ Campo testo/SSML non trovato (ssmlText)', 'error');
        return;
    }

    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    let insert = '';

    switch (type) {
        case 'wrap':
            if (ta.value.includes('<speak>')) {
                ta.value = ta.value.replace(/<\/?speak[^>]*>/g, '').trim();
            } else {
                ta.value = `<speak>${ta.value}</speak>`;
            }
            return;
        case 'break-500':
            insert = '<break time="500ms"/>';
            break;
        case 'break-1s':
            insert = '<break time="1s"/>';
            break;
        case 'emphasis':
            insert = '<emphasis level="strong">testo</emphasis>';
            break;
    }

    ta.value = ta.value.substring(0, start) + insert + ta.value.substring(end);
    ta.focus();
    ta.setSelectionRange(start + insert.length, start + insert.length);
}


function stripSSML(ssml) {
    // rimuove tag <speak>, <break>, <emphasis>, <prosody>, ecc.
    return ssml.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}


// SSML lungo → chunk per frasi
function chunkSSML(ssml) {
    const clean = ssml.replace(/<[^>]*>/g, ' ');
    if (clean.length < 4000) return [ssml];

    const sentences = clean.split(/([.!?]+)/);
    const chunks = [];
    let current = '';

    for (let i = 0; i < sentences.length; i += 2) {
        const sentence = (sentences[i] || '').trim();
        const punct = sentences[i + 1] || '';
        const full = (sentence + punct + ' ').trim();
        if (!full) continue;

        if ((current + ' ' + full).length > 3500) {
            if (current) chunks.push(`<speak>${current.trim()}</speak>`);
            current = full;
        } else {
            current += ' ' + full;
        }
    }
    if (current) chunks.push(`<speak>${current.trim()}</speak>`);

    return chunks;
}

// Testo puro lungo → chunk per frasi
function chunkPlainText(text) {
    if (text.length < 4000) return [text];

    const sentences = text.split(/([.!?]+)/);
    const chunks = [];
    let current = '';

    for (let i = 0; i < sentences.length; i += 2) {
        const sentence = (sentences[i] || '').trim();
        const punct = sentences[i + 1] || '';
        const full = (sentence + punct + ' ').trim();
        if (!full) continue;

        if ((current + ' ' + full).length > 3500) {
            if (current) chunks.push(current.trim());
            current = full;
        } else {
            current += ' ' + full;
        }
    }
    if (current) chunks.push(current.trim());

    return chunks;
}

function parseWavChunks(buf) {
    if (!buf || buf.byteLength < 12) {
        throw new Error('File WAV troppo piccolo o non valido');
    }

    const view = new DataView(buf);
    const readStr = (offset, len) => {
        let s = '';
        for (let i = 0; i < len; i++) s += String.fromCharCode(view.getUint8(offset + i));
        return s;
    };

    if (readStr(0, 4) !== 'RIFF' || readStr(8, 4) !== 'WAVE') {
        throw new Error('Header WAV non valido');
    }

    let fmt = null;
    let dataOffset = -1;
    let dataLen = 0;
    let offset = 12;

    while (offset + 8 <= buf.byteLength) {
        const chunkId = readStr(offset, 4);
        const chunkSize = view.getUint32(offset + 4, true);
        const chunkDataStart = offset + 8;

        if (chunkId === 'fmt ' && chunkDataStart + 16 <= buf.byteLength) {
            fmt = {
                audioFormat: view.getUint16(chunkDataStart, true),
                channels: view.getUint16(chunkDataStart + 2, true),
                sampleRate: view.getUint32(chunkDataStart + 4, true),
                byteRate: view.getUint32(chunkDataStart + 8, true),
                blockAlign: view.getUint16(chunkDataStart + 12, true),
                bitsPerSample: view.getUint16(chunkDataStart + 14, true)
            };
        } else if (chunkId === 'data') {
            dataOffset = chunkDataStart;
            dataLen = Math.min(chunkSize, buf.byteLength - chunkDataStart);
            break;
        }

        // I chunk RIFF sono allineati a byte pari
        offset = chunkDataStart + chunkSize + (chunkSize % 2);
    }

    if (!fmt) {
        throw new Error('Chunk fmt WAV non trovato');
    }
    if (dataOffset < 0) {
        throw new Error('Chunk data WAV non trovato');
    }

    return { ...fmt, dataOffset, dataLen };
}

// concatena WAV LINEAR16 8kHz
async function concatWavBlobs(blob1, blob2) {
    const buf1 = await blob1.arrayBuffer();
    const buf2 = await blob2.arrayBuffer();

    const info1 = parseWavChunks(buf1);
    const info2 = parseWavChunks(buf2);

    const body1 = new Uint8Array(buf1, info1.dataOffset, info1.dataLen);
    const body2 = new Uint8Array(buf2, info2.dataOffset, info2.dataLen);

    const joinedBody = new Uint8Array(body1.length + body2.length);
    joinedBody.set(body1, 0);
    joinedBody.set(body2, body1.length);

    const totalDataLen = joinedBody.length;
    const result = new Uint8Array(44 + totalDataLen);
    const view = new DataView(result.buffer);

    const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + totalDataLen, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, info1.audioFormat, true);
    view.setUint16(22, info1.channels, true);
    view.setUint32(24, info1.sampleRate, true);
    view.setUint32(28, info1.byteRate, true);
    view.setUint16(32, info1.blockAlign, true);
    view.setUint16(34, info1.bitsPerSample, true);
    writeStr(36, 'data');
    view.setUint32(40, totalDataLen, true);
    result.set(joinedBody, 44);

    return new Blob([result], { type: 'audio/wav' });
}

async function generateTTS(preview = false) {
  const provider = getSelectedProvider();
  const text = document.getElementById('ssmlText').value.trim();
  const lang = document.getElementById('language').value;
  const voice = document.getElementById('voice').value;
  const speed = parseFloat(document.getElementById('speed').value);
  const pitch = parseFloat(document.getElementById('pitch').value);

  if (!text) {
    showStatus('❌ Inserisci del testo / SSML', 'error');
    log('Nessun testo da riprodurre');
    return;
  }

  if (!voice) {
    showStatus('❌ Seleziona una voce', 'error');
    log('Voce non selezionata');
    return;
  }

  if (provider === 'google' && !localStorage.getItem('google_tts_key')) {
    showStatus('❌ Inserisci e salva la Google API key', 'error');
    log('Google API key non presente');
    return;
  }

  if (provider === 'azure' && !localStorage.getItem('azure_tts_subscription_key')) {
    showStatus('❌ Inserisci e salva la Azure subscription key', 'error');
    log('Azure subscription key non presente');
    return;
  }

  const isSSML = isSSMLText(text);

  lastPlainText = stripSSML(text);
  const ttsField = document.getElementById('ttsString');
  if (ttsField && !ttsField.value) ttsField.value = lastPlainText;

  const chunks = isSSML ? chunkSSML(text) : chunkPlainText(text);

  log(`=== GENERAZIONE START ===`);
  log(`Provider: ${provider} | Tipo input: ${isSSML ? 'SSML' : 'Testo'} | chunk: ${chunks.length}`);
  showStatus(`⏳ Generazione audio ${provider}...`, 'info');

  try {
    let fullBlob = null;

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      log(`Chiamata TTS ${provider} chunk ${i + 1}/${chunks.length}, len=${chunk.length}`);

      let blob;

      if (provider === 'google') {
        const key = localStorage.getItem('google_tts_key');
        const url = `https://texttospeech.googleapis.com/v1/text:synthesize?key=${key}`;
        const payload = {
          input: isSSML ? { ssml: chunk } : { text: chunk },
          voice: { languageCode: lang, name: voice },
          audioConfig: {
            audioEncoding: 'LINEAR16',
            sampleRateHertz: 8000,
            speakingRate: speed,
            pitch
          }
        };

        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const txt = await res.text();
        if (!res.ok) {
          let msg = `Errore ${res.status}`;
          try {
            msg = JSON.parse(txt).error?.message || msg;
          } catch {}
          throw new Error(msg);
        }

        const data = JSON.parse(txt);
        blob = base64ToBlob(data.audioContent, 'audio/wav');
      } else {
        blob = await azureTextToSpeechChunk(chunk, lang, voice, speed, pitch, isSSML);
      }

      fullBlob = fullBlob ? await concatWavBlobs(fullBlob, blob) : blob;
      showStatus(`⏳ Generazione audio ${provider}... chunk ${i + 1}/${chunks.length}`, 'info');
    }

    log('=== GENERAZIONE END ===');
    currentAudioBlob = fullBlob;

    //const flag = document.getElementById('ttsGeneratedFlag');
    //if (flag) flag.textContent = `✅ File TTS ${provider === 'google' ? 'Google' : 'Microsoft'} pronto per upload`;

    await updateAudioDiagnosticFlag(`File TTS ${getSelectedProviderSafe()} pronto per upload`);

    const o = URL.createObjectURL(fullBlob);

    if (preview) {
      stopCurrentAudio();
      currentAudio = new Audio(o);
      currentAudio.play();
      showStatus(`▶️ Preview in riproduzione - ✅ File TTS ${provider === 'google' ? 'Google' : 'Microsoft'} pronto per upload`, 'success');
    } else {
      const a = document.createElement('a');
      const fn = `genesys_${provider}_${lang}_${Date.now()}.wav`;
      a.href = o;
      a.download = fn;
      a.click();
      URL.revokeObjectURL(o);
      showStatus('✅ WAV scaricato', 'success');
      log(`File WAV scaricato: ${fn}`);
    }

    addToHistory(text, lang, `${provider}:${voice}`, speed, pitch);
  } catch (e) {
    showStatus(`❌ Errore: ${e.message}`, 'error');
    log(`Errore: ${e.message}`);
  }
}



function base64ToBlob(base64, mime) {
    const bytes = atob(base64);
    const arr = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) arr[i] = bytes.charCodeAt(i);
    return new Blob([arr], { type: mime });
}


function isSSMLText(text) {
  return /<speak[\s>]|<break[\s>]|<emphasis[\s>]|<prosody[\s>]/i.test(text);
}

function buildAzureTtsEndpoint(tokenEndpoint) {
  const url = new URL(tokenEndpoint);
  const hostParts = url.hostname.split('.');

  if (!hostParts.length) {
    throw new Error('Endpoint Azure non valido');
  }

  const region = hostParts[0];
  return `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;
}

async function getAzureAccessToken() {
  const tokenEndpoint = localStorage.getItem('azure_tts_endpoint') || DEFAULT_AZURE_TOKEN_ENDPOINT;
  const subscriptionKey = localStorage.getItem('azure_tts_subscription_key');

  if (!subscriptionKey) {
    throw new Error('Azure subscription key non configurata');
  }

  const res = await fetch(tokenEndpoint, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': subscriptionKey,
      'Content-Type': 'application/x-www-form-urlencoded'
    }
  });

  if (!res.ok) {
    throw new Error(`Token Azure non ottenuto (${res.status})`);
  }

  return {
    accessToken: await res.text(),
    tokenEndpoint
  };
}

function validateBasicSsmlForAzure(ssml) {
  const hasSpeak = /<speak[\s>]/i.test(ssml);
  const hasUnsupportedGoogleOnly = /<(audio|par|seq)\b/i.test(ssml);

  if (!hasSpeak) {
    return {
      valid: false,
      message: 'SSML non valido: manca il tag <speak>.'
    };
  }

  if (hasUnsupportedGoogleOnly) {
    return {
      valid: true,
      warning: 'SSML con tag potenzialmente non compatibili con Azure (audio/par/seq). Verrà inviato comunque.'
    };
  }

  return { valid: true };
}


function buildAzureSsml(text, lang, voice, speed, pitch, alreadySsml) {
  const ratePct = `${Math.round((speed - 1) * 100)}%`;
  const pitchPct = `${pitch >= 0 ? '+' : ''}${pitch}%`;

  if (alreadySsml) {
    let ssml = text.trim();

    if (!/<speak[\s>]/i.test(ssml)) {
      throw new Error('SSML Azure non valido: manca il tag <speak>.');
    }

    if (!/xmlns\s*=\s*["']http:\/\/www\.w3\.org\/2001\/10\/synthesis["']/i.test(ssml)) {
      ssml = ssml.replace(
        /<speak\b/i,
        '<speak xmlns="http://www.w3.org/2001/10/synthesis"'
      );
    }

    if (!/version\s*=\s*["']1\.0["']/i.test(ssml)) {
      ssml = ssml.replace(/<speak\b/i, '<speak version="1.0"');
    }

    if (!/xml:lang\s*=\s*["'][^"']+["']/i.test(ssml)) {
      ssml = ssml.replace(/<speak\b/i, `<speak xml:lang="${lang}"`);
    }

    if (!/<voice\b[^>]*name\s*=\s*["'][^"']+["'][^>]*>/i.test(ssml)) {
      ssml = ssml
        .replace(/<speak([^>]*)>/i, `<speak$1><voice name="${voice}"><prosody rate="${ratePct}" pitch="${pitchPct}">`)
        .replace(/<\/speak>\s*$/i, '</prosody></voice></speak>');
    }

    return ssml;
  }

  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `
<speak version="1.0"
       xmlns="http://www.w3.org/2001/10/synthesis"
       xml:lang="${lang}">
  <voice name="${voice}">
    <prosody rate="${ratePct}" pitch="${pitchPct}">
      ${escaped}
    </prosody>
  </voice>
</speak>`.trim();
}

async function azureTextToSpeechChunk(chunk, lang, voice, speed, pitch, isSSML) {
  const { accessToken, tokenEndpoint } = await getAzureAccessToken();
  const ttsEndpoint = buildAzureTtsEndpoint(tokenEndpoint);

  let ssml = buildAzureSsml(chunk, lang, voice, speed, pitch, isSSML);

  if (isSSML) {
    const check = validateBasicSsmlForAzure(ssml);
    if (!check.valid) {
      throw new Error(check.message);
    }
    if (check.warning) {
      log(check.warning);
      showStatus(`⚠️ ${check.warning}`, 'info');
    }
  }

  const res = await fetch(ttsEndpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'riff-8khz-16bit-mono-pcm',
      'User-Agent': 'tts-genesys-poc'
    },
    body: ssml
  });

  if (!res.ok) {
    const msg = await res.text().catch(() => '');
    throw new Error(`Azure TTS errore ${res.status} ${msg}`.trim());
  }

  return await res.blob();
}


async function saveAsWAV() {
    if (!currentAudioBlob) {
        showStatus('❌ Nessun WAV: genera o carica un file', 'error');
        log(`Errore: Nessun WAV da salvare`);
        return;
    }
    try {
        if ('showSaveFilePicker' in window) {
            const handle = await window.showSaveFilePicker({
                suggestedName: `genesys_prompt_${Date.now()}.wav`,
                types: [{ description: 'WAV', accept: { 'audio/wav': ['.wav'] } }]
            });
            const fileName = handle.name;
            const w = await handle.createWritable();
            await w.write(currentAudioBlob);
            await w.close();
            showStatus('✅ File salvato', 'success');
            log(`File WAV salvato come: ${fileName}`);
        } else {
            showStatus('❌ Save As non supportato', 'error');
            log(`Errore: Save As non supportato`);
        }
    } catch (e) {
        if (e.name !== 'AbortError') {
            showStatus(`❌ Errore salvataggio: ${e.message}`, 'error');
            log(`Errore: ${e.message}`);
        }
    }
}

// ========================= HISTORY / LOG =========================

function showStatus(message, type) {
    const div = document.getElementById('status');
    div.textContent = message;
    div.className = `status show ${type}`;
    div.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setTimeout(() => div.classList.remove('show'), 5000);
}

function log(msg) {
    const div = document.getElementById('debugLog');
    const ts = new Date().toLocaleTimeString();
    div.innerHTML += `<div>[${ts}] ${msg}</div>`;
    div.scrollTop = div.scrollHeight;
    console.log('[TTSAPP]', msg);
}

function toggleDebug() {
    document.getElementById('debugLog').classList.toggle('show');
}

function addToHistory(text, lang, voice, speed, pitch) {
    const safeText = (text || '').toString();
    const h = JSON.parse(localStorage.getItem('tts_history') || '[]');
    h.unshift({
        text: safeText.substring(0, 200),
        lang,
        voice,
        speed,
        pitch,
        timestamp: new Date().toISOString()
    });
    localStorage.setItem('tts_history', JSON.stringify(h.slice(0, 5)));
    loadHistory();
}

function escapeHtml(str) {
    return (str || '').toString()
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function loadHistory() {
    const h = JSON.parse(localStorage.getItem('tts_history') || '[]');
    const container = document.getElementById('history');
    const body = document.getElementById('historyBody');

    if (!container || !body) return;

    if (!h.length) {
        body.innerHTML = '<div class="history-item"><em>Nessun elemento in history</em></div>';
        return;
    }

    body.innerHTML =
        h.map((x, i) => `
            <div class="history-item">
                <small>${new Date(x.timestamp).toLocaleString()}</small><br>
                <strong>${escapeHtml(x.lang)}</strong> | ${escapeHtml(x.voice)} | ${x.speed}x | Pitch: ${x.pitch}<br>
                <em>"${escapeHtml(x.text)}..."</em><br>
                <button class="btn-secondary btn-small" onclick="loadFromHistory(${i})">Ricarica</button>
            </div>
        `).join('');
}

function loadFromHistory(index) {
    const h = JSON.parse(localStorage.getItem('tts_history') || '[]');
    const item = h[index];
    if (!item) {
        showStatus('❌ Elemento history non trovato', 'error');
        return;
    }

    let provider = getSelectedProvider();
    let voiceName = item.voice || '';
    if (voiceName.includes(':')) {
        const [prov, ...rest] = voiceName.split(':');
        provider = prov;
        voiceName = rest.join(':');
    }

    const providerSel = document.getElementById('ttsProvider');
    if (providerSel && (provider === 'google' || provider === 'azure')) {
        providerSel.value = provider;
        onProviderChange(false);
    }

    const langSel = document.getElementById('language');
    if (langSel && item.lang) {
        langSel.value = item.lang;
    }

    updateVoices();

    const voiceSel = document.getElementById('voice');
    if (voiceSel && voiceName) {
        const hasOption = Array.from(voiceSel.options).some(o => o.value === voiceName);
        if (!hasOption) {
            const opt = document.createElement('option');
            opt.value = voiceName;
            opt.textContent = voiceName;
            voiceSel.appendChild(opt);
        }
        voiceSel.value = voiceName;
    }

    const ssmlField = document.getElementById('ssmlText');
    if (ssmlField) ssmlField.value = item.text || '';

    const speedInput = document.getElementById('speed');
    if (speedInput && item.speed !== undefined) {
        speedInput.value = item.speed;
        updateSliderValue('speed');
    }

    const pitchInput = document.getElementById('pitch');
    if (pitchInput && item.pitch !== undefined) {
        pitchInput.value = item.pitch;
        updateSliderValue('pitch');
    }

    showStatus('✅ Impostazioni ricaricate dalla history', 'success');
    log(`Ricaricato elemento history #${index}`);
}


// ========================= TABS =========================

// HTML: onclick="switchTab('gen', this)"
function switchTab(tab, el) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  document.getElementById(`tab-${tab}`).classList.add('active');
}

function togglePromptMode() {
    const mode = document.querySelector('input[name="promptMode"]:checked').value;
    document.getElementById('newPromptSection').style.display = mode === 'new' ? 'block' : 'none';
    document.getElementById('existingPromptSection').style.display = mode === 'existing' ? 'block' : 'none';
}

// ========================= GENESYS OAUTH (PKCE) =========================

function generateCodeVerifier() {
    const arr = new Uint8Array(32);
    crypto.getRandomValues(arr);
    return btoa(String.fromCharCode.apply(null, arr))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

async function generateCodeChallenge(verifier) {
    const enc = new TextEncoder();
    const data = enc.encode(verifier);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return btoa(String.fromCharCode.apply(null, new Uint8Array(hash)))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function isInIframe() {
    try {
        return window.self !== window.top;
    } catch {
        return true;
    }
}

function handleOAuthAuthSuccess() {
    const token = localStorage.getItem('genesys_token');
    const expiry = localStorage.getItem('genesys_token_expiry');
    if (token && expiry && Date.now() < parseInt(expiry, 10)) {
        updateGenesysStatus(true);
        showStatus('✅ Autenticazione Genesys completata', 'success');
    }
}

window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (event.data?.type === 'genesys-oauth-success') {
        handleOAuthAuthSuccess();
    } else if (event.data?.type === 'genesys-oauth-error') {
        showStatus(`❌ Errore autenticazione: ${event.data.message || 'Errore sconosciuto'}`, 'error');
    }
});

window.addEventListener('storage', (event) => {
    if (event.key === 'genesys_token' && event.newValue) {
        handleOAuthAuthSuccess();
    }
});

if ('BroadcastChannel' in window) {
    const oauthChannel = new BroadcastChannel('genesys_oauth');
    oauthChannel.onmessage = (event) => {
        if (event.data?.type === 'genesys-oauth-success') {
            handleOAuthAuthSuccess();
        } else if (event.data?.type === 'genesys-oauth-error') {
            showStatus(`❌ Errore autenticazione: ${event.data.message || 'Errore sconosciuto'}`, 'error');
        }
    };
}

async function loginGenesys() {
    const verifier = generateCodeVerifier();
    const challenge = await generateCodeChallenge(verifier);
    localStorage.setItem('pkce_verifier', verifier);

    const url = `https://login.${GENESYS_REGION}/oauth/authorize` +
        `?response_type=code&client_id=${GENESYS_CLIENT_ID}` +
        `&redirect_uri=${encodeURIComponent(GENESYS_REDIRECT_URI)}` +
        `&code_challenge=${challenge}&code_challenge_method=S256&scope=architect`;

    // Dentro un iframe (es. Genesys Cloud Client App), login.mypurecloud.* blocca l'iframe con CSP frame-ancestors 'none'
    if (isInIframe()) {
        const popup = window.open(
            url,
            'genesys_oauth_popup',
            'width=520,height=700,resizable=yes,scrollbars=yes'
        );
        if (!popup || popup.closed) {
            showStatus('❌ Popup bloccato dal browser: consenti i popup per effettuare il login Genesys', 'error');
            log('Popup OAuth bloccato dal browser');
            return;
        }
        showStatus('⏳ Completa il login Genesys nella finestra popup...', 'info');
        log('Aperto popup OAuth Genesys (esecuzione in iframe)');
        return;
    }

    window.location.href = url;
}

function notifyOAuthOpenerAndClose(payload) {
    try {
        if (window.opener && !window.opener.closed) {
            window.opener.postMessage(payload, window.location.origin);
        }
    } catch {}
    try {
        if ('BroadcastChannel' in window) {
            const ch = new BroadcastChannel('genesys_oauth');
            ch.postMessage(payload);
            ch.close();
        }
    } catch {}

    if (window.opener || window.name === 'genesys_oauth_popup') {
        window.close();
    }
}

async function checkGenesysAuth() {
  const params = new URLSearchParams(window.location.search);
  const error = params.get('error');
  const code = params.get('code');

  if (error) {
    const desc = params.get('error_description') || error;
    showStatus(`❌ Errore autenticazione: ${desc}`, 'error');
    if (window.opener || window.name === 'genesys_oauth_popup') {
      notifyOAuthOpenerAndClose({ type: 'genesys-oauth-error', message: desc });
      return;
    }
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  if (code) {
    const ok = await exchangeCodeForToken(code);
    if (window.opener || window.name === 'genesys_oauth_popup') {
      notifyOAuthOpenerAndClose(
        ok
          ? { type: 'genesys-oauth-success' }
          : { type: 'genesys-oauth-error', message: 'Scambio token fallito' }
      );
      return;
    }
    window.history.replaceState({}, document.title, window.location.pathname);
    return; // abbiamo appena fatto login, niente altro
  }

    const token = localStorage.getItem('genesys_token');
    const expiry = localStorage.getItem('genesys_token_expiry');
    if (token && expiry && Date.now() < parseInt(expiry, 10)) {
      updateGenesysStatus(true);
    } else {
      localStorage.removeItem('genesys_token');
      localStorage.removeItem('genesys_token_expiry');
      updateGenesysStatus(false);
    }
}


async function exchangeCodeForToken(code) {
    const verifier = localStorage.getItem('pkce_verifier');
    try {
        const res = await fetch(`https://login.${GENESYS_REGION}/oauth/token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                grant_type: 'authorization_code',
                code,
                redirect_uri: GENESYS_REDIRECT_URI,
                client_id: GENESYS_CLIENT_ID,
                code_verifier: verifier
            })
        });
        const data = await res.json();
        if (!data.access_token) throw new Error('Token non ricevuto');
        localStorage.setItem('genesys_token', data.access_token);
        localStorage.setItem('genesys_token_expiry', Date.now() + ((data.expires_in || 86400) * 1000)); // ← EXPIRE
        updateGenesysStatus(true);
        showStatus('✅ Autenticazione Genesys completata', 'success');
        return true;
    } catch (e) {
        showStatus(`❌ Errore autenticazione: ${e.message}`, 'error');
        return false;
    }
}

// logoutGenesys()
function logoutGenesys() {
  localStorage.removeItem('genesys_token');
  localStorage.removeItem('pkce_verifier');        // ← AGGIUNGERE
  localStorage.removeItem('genesys_prompt_search'); // ← bonus: pulisce cache
  updateGenesysStatus(false);
  showStatus('✅ Logout Genesys completato', 'success');
  log('Logout Genesys');
  // Opzionale: redirect alla pagina pulita
  // setTimeout(() => window.location.href = window.location.pathname, 1000);
}


function updateGenesysStatus(on) {
    const s = document.getElementById('genesysStatus');
    const uploadSection = document.getElementById('genesysUploadSection');
    const btnLogin = document.getElementById('btnLoginGenesys');
    const btnLogout = document.getElementById('btnLogoutGenesys');
    if (on) {
        s.textContent = '✅ Autenticato su Genesys Cloud';
        s.className = 'genesys-status connected';
        if (uploadSection) uploadSection.style.display = 'block';
        if (btnLogin) btnLogin.style.display = 'none';
         if (btnLogout) btnLogout.style.display = 'inline-block';
        log(`Autenticato su Genesys`);
    } else {
        s.textContent = '❌ Non autenticato';
        s.className = 'genesys-status';
        if (uploadSection) uploadSection.style.display = 'none';
        if (btnLogin) btnLogin.style.display = 'inline-block';
        if (btnLogout) btnLogout.style.display = 'none';
        log(`Non autenticato su Genesys`);
    }
}

// ========================= GENESYS PROMPTS =========================

// ricerca prompt per nameOrDescription (usa direttamente mediaUri/resources)
async function searchGenesysPromptByDesc() {
    const token = localStorage.getItem('genesys_token');
    if (!token) {
        showStatus('❌ Effettua login Genesys', 'error');
        log(`Errore: non autenticato`);
        return;
    }
    const q = document.getElementById('promptSearch').value.trim();
    if (!q) {
        showStatus('❌ Inserisci descrizione/nome da cercare', 'error');
        log(`Errore: Descrizione vuota`);
        return;
    }
    showStatus('⏳ Ricerca prompt...', 'info');
    log(`Search prompt: "${q}"`);

    try {
        const url = `https://api.${GENESYS_REGION}/api/v2/architect/prompts?nameOrDescription=${encodeURIComponent(q)}`;
        const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();

        const entities = data.entities || [];
        localStorage.setItem('genesys_prompt_search', JSON.stringify(entities));

        const sel = document.getElementById('existingPrompt');
        if (entities.length === 1) {
            // seleziona automaticamente
            const p = entities[0];
            sel.innerHTML = `<option value="${p.id}">${p.name} - ${p.description || ''}</option>`;
            sel.value = p.id;
            loadPromptResources();
        } else {
            sel.innerHTML = '<option value="">-- Seleziona prompt --</option>' +
                entities.map(p =>
                    `<option value="${p.id}">${p.name} - ${p.description || ''}</option>`
                ).join('');
            document.getElementById('promptResources').innerHTML = '';
        }

        if (!data.entities.length) {
            showStatus('ℹ️ Nessun prompt trovato', 'info');
           log(`Nessun prompt trovato`); 
        } else {
            showStatus(`✅ Trovati ${data.entities.length} prompt`, 'success');
            log(`Trovati ${data.entities.length} prompt`); 
        }
    } catch (e) {
        showStatus(`❌ Errore ricerca: ${e.message}`, 'error');
        log(e.message);
    }
}

// mostra resources del prompt selezionato usando entities.resources (hai mediaUri, duration, uploadUri,…)
async function loadPromptResources() {
  const token = localStorage.getItem('genesys_token');
  const promptId = document.getElementById('existingPrompt').value;
  if (!token || !promptId) return;

  const langSel = document.getElementById('promptLanguage').value; // es: it-IT
  const listDiv = document.getElementById('promptResources');

  const entities = JSON.parse(localStorage.getItem('genesys_prompt_search') || '[]');
  const prompt = entities.find(p => p.id === promptId);
  const resources = prompt?.resources || [];

  // 1) blocco “Lingua selezionata” (se disponibile lato API)
  let selectedBlock = '';
  try {
    const res = await fetch(
      `https://api.${GENESYS_REGION}/api/v2/architect/prompts/${promptId}/resources/${langSel.toLowerCase()}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) {
      const r = await res.json();
      const ttsField = document.getElementById('ttsString');
      if (ttsField) ttsField.value = r.ttsString || r.text || '';

        // blocco selected language
        selectedBlock = `
          <div class="selected-language" id="selectedLanguageBlock">
            <strong>Lingua selezionata: ${r.language}</strong>
            ${r.durationSeconds ? ` – ${r.durationSeconds.toFixed(2)}s` : ''}
            <br><small>ttsString: "${r.ttsString || ''}"</small>
          </div>
          <hr>
        `;
    }
  } catch (e) {
    log(`Errore GET resource: ${e.message}`);
  }

  // 2) card per tutte le risorse
  const cards = resources.map(r => {
    const media = r.mediaUris && r.mediaUris.length ? r.mediaUris[0] : r.mediaUri;
    const safeMedia = media ? media.replace(/"/g, '&quot;') : '';
    const lang = r.language;
    const isSelected = (lang || '').toLowerCase() === langSel.toLowerCase();

    return `
      <div class="resource-card ${isSelected ? 'selected' : ''}"
           data-lang="${lang}"
           onclick="selectLanguageResource('${promptId}','${lang}')">
        <div class="resource-card-header">
          <strong>${lang}</strong>
          ${r.durationSeconds ? ` – ${r.durationSeconds.toFixed(2)}s` : ''}
        </div>
        <div class="resource-card-body">
          <small>uploadStatus: ${r.uploadStatus}</small>
        </div>
        <div class="resource-card-actions">
          ${safeMedia ? `
            <button type="button" onclick="event.stopPropagation(); playPromptMedia('${safeMedia}')">▶️ Ascolta</button>
            <button type="button" onclick="event.stopPropagation(); downloadPromptMedia('${safeMedia}', '${lang}')">⬇️ Download</button>
          ` : '<small>Nessun mediaUri</small>'}
        </div>
      </div>
    `;
  }).join('');

  listDiv.innerHTML = selectedBlock + cards;
}

async function selectLanguageResource(promptId, lang) {
  const token = localStorage.getItem('genesys_token');
  if (!token) return;

  // 1. aggiorna il dropdown
  const langSelect = document.getElementById('promptLanguage');
  if (langSelect) langSelect.value = lang;

  // 2. aggiorna visivamente le card (selected/non selected)
  document.querySelectorAll('.resource-card').forEach(card => {
    card.classList.toggle('selected', card.dataset.lang === lang);
  });

  // 3. carica ttsString per la lingua scelta
  try {
    showStatus(`⏳ Carico dettagli lingua ${lang}...`, 'info');
    const res = await fetch(
      `https://api.${GENESYS_REGION}/api/v2/architect/prompts/${promptId}/resources/${lang.toLowerCase()}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.ok) {
      const r = await res.json();
      const ttsField = document.getElementById('ttsString');
      if (ttsField) ttsField.value = r.ttsString || r.text || '';
      showStatus(`✅ Lingua selezionata: ${r.language}`, 'success');

      // aggiorna blocco selected-language
      const selDiv = document.getElementById('selectedLanguageBlock');
      if (selDiv) {
        selDiv.innerHTML = `
          <strong>Lingua selezionata: ${r.language}</strong>
          ${r.durationSeconds ? ` – ${r.durationSeconds.toFixed(2)}s` : ''}
          <br><small>ttsString: "${r.ttsString || ''}"</small>
        `;
      }
    }
  } catch (e) {
    showStatus(`❌ Errore lingua ${lang}: ${e.message}`, 'error');
  }
}



let currentAudio = null;
// Helper centralizzato
function stopCurrentAudio() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio.src = '';
    currentAudio = null;
    log('Stop Play Audio');
  }
}


// Riproduce l'audio usando direttamente la mediaUri (signed URL di Genesys)
function playPromptMedia(mediaUri) {
    if (!mediaUri) {
        showStatus('❌ Nessun mediaUri disponibile per questo prompt', 'error');
        return;
    }
    stopCurrentAudio();
    currentAudio  = new Audio(mediaUri);
    currentAudio.play();
    log('Play mediaUri');
}

function downloadPromptMedia(mediaUri, nameBase) {
    if (!mediaUri) {
        showStatus('❌ Nessun mediaUri disponibile', 'error');
        return;
    }
    const a = document.createElement('a');
    a.href = mediaUri;
    a.download = `${nameBase}.wav`;
    a.click();
    log('Download mediaUri');
}

//Helper
function audioBufferToWavBlob(audioBuffer) {
  const numChannels = 1; // mono
  const sampleRate = audioBuffer.sampleRate; // 8000
  const samples = audioBuffer.getChannelData(0);
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    pcm[i] = Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767)));
  }

  const dataLen = pcm.byteLength;
  const buffer = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buffer);

  // WAV header
  const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);       // PCM chunk size
  view.setUint16(20, 1, true);        // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true);        // block align
  view.setUint16(34, 16, true);       // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);
  new Int16Array(buffer, 44).set(pcm);

  return new Blob([buffer], { type: 'audio/wav' });
}


// carica WAV locale
async function loadLocalWav(e) {
  const file = e.target.files[0];
  if (!file) return;

  showStatus('⏳ Conversione audio in corso...', 'info');
  try {
    await convertAndSetBlob(file, `File convertito: ${file.name}`);
  } catch (err) {
    showStatus(`❌ Errore conversione: ${err.message}`, 'error');
  }
}

async function convertAndSetBlob(inputBlob, label) {
  const arrayBuffer = await inputBlob.arrayBuffer();
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 8000 });
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);

    const offlineCtx = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * 8000)), 8000);
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);
    const rendered = await offlineCtx.startRendering();

    currentAudioBlob = audioBufferToWavBlob(rendered);
    await updateAudioDiagnosticFlag(label);
    showStatus(`✅ ${label} convertita in WAV`, 'success');
  } finally {
    if (audioCtx.state !== 'closed') {
      await audioCtx.close().catch(() => {});
    }
  }
}


//recording
let mediaRecorder, recordedChunks = [], activeMediaStream = null;

async function startRecording() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    activeMediaStream = stream;
    mediaRecorder = new MediaRecorder(stream);
    recordedChunks = [];
    mediaRecorder.ondataavailable = e => recordedChunks.push(e.data);
    mediaRecorder.onstop = async () => {
      try {
        const blob = new Blob(recordedChunks, { type: 'audio/webm' });
        await convertAndSetBlob(blob, 'Registrazione microfono');
      } catch (err) {
        showStatus(`❌ Errore conversione registrazione: ${err.message}`, 'error');
      } finally {
        if (activeMediaStream) {
          activeMediaStream.getTracks().forEach(t => t.stop());
          activeMediaStream = null;
        }
        setRecordUI(false);
      }
    };
    mediaRecorder.start();
    setRecordUI(true);
    showStatus('🔴 Registrazione in corso... premi Stop per terminare', 'info');
  } catch (err) {
    showStatus(`❌ Impossibile accedere al microfono: ${err.message}`, 'error');
    log(`Errore microfono: ${err.message}`);
  }
}

function stopRecording() {
  if (mediaRecorder?.state === 'recording') {
    mediaRecorder.stop();
    showStatus('⏹️ Registrazione terminata, conversione in corso...', 'info');
  }
}

function setRecordUI(active) {
  const rs = document.getElementById('recordStatus');
  if (!rs) return;
  if (active) {
    rs.textContent = '🔴 Registrazione in corso... premi Stop per terminare';
    rs.classList.add('active');
  } else {
    rs.textContent = 'Nessuna registrazione in corso';
    rs.classList.remove('active');
  }
    const btnRec = document.getElementById('btnRecord');
    const btnStop = document.getElementById('btnStopRec');
    if (btnRec && btnStop) {
      btnRec.disabled = active;
      btnStop.disabled = !active;
    }
}


function playBlobAudio() {
    if (!currentAudioBlob) {
        showStatus('❌ Nessun WAV da riprodurre', 'error');
        return;
    }
        stopCurrentAudio();
        currentAudio = new Audio(URL.createObjectURL(currentAudioBlob));
        currentAudio .play();
        showStatus('▶️ Preview in riproduzione', 'success');
}

function clearCurrentAudio() {
    currentAudioBlob = null;
    const flag = document.getElementById('ttsGeneratedFlag');
    if (flag) flag.textContent = 'Nessun file TTS generato o caricato';
    showStatus('ℹ️ File audio corrente rimosso', 'info');
     log(`Blob audio rimosso`); 
}

// ========================= UPLOAD (prompt → resource → uploadUri) =========================


function getSelectedProviderSafe() {
  const sel = document.getElementById('ttsProvider');
  return sel ? sel.value : 'google';
}

async function inspectWavBlob(blob) {
  if (!blob) throw new Error('Blob audio assente');

  const buf = await blob.arrayBuffer();
  const info = parseWavChunks(buf);
  const durationSeconds = info.byteRate > 0 ? info.dataLen / info.byteRate : 0;

  return {
    sizeBytes: blob.size,
    audioFormat: info.audioFormat,
    channels: info.channels,
    sampleRate: info.sampleRate,
    bitsPerSample: info.bitsPerSample,
    durationSeconds
  };
}

async function updateAudioDiagnosticFlag(prefix = 'File audio pronto') {
  const flag = document.getElementById('ttsGeneratedFlag');
  if (!flag) return;

  if (!currentAudioBlob) {
    flag.textContent = 'Nessun file TTS generato o caricato';
    return;
  }

  try {
    const info = await inspectWavBlob(currentAudioBlob);
    const provider = getSelectedProviderSafe();
    flag.textContent =
      `✅ ${prefix} | provider=${provider} | ${info.sampleRate}Hz | ${info.channels}ch | ${info.bitsPerSample}bit | ${info.durationSeconds.toFixed(2)}s | ${(info.sizeBytes / 1024).toFixed(1)}KB`;
  } catch (e) {
    flag.textContent = `⚠️ File audio presente ma diagnostica fallita: ${e.message}`;
  }
}

async function refreshPromptAfterUpload(promptId, lang) {
  if (!promptId || !lang) return;

  const existingPromptSel = document.getElementById('existingPrompt');
  const promptSearchInput = document.getElementById('promptSearch');

  try {
    if (existingPromptSel) {
      existingPromptSel.value = promptId;
    }

    await loadPromptResources();

    // piccola attesa per consentire a Genesys di esporre la nuova resource
    await new Promise(resolve => setTimeout(resolve, 800));

    await loadPromptResources();
    await selectLanguageResource(promptId, lang);

    if (existingPromptSel) {
      existingPromptSel.value = promptId;
    }

    if (promptSearchInput && !promptSearchInput.value.trim()) {
      promptSearchInput.value = promptId;
    }

    log(`Refresh post-upload completato per prompt=${promptId}, lang=${lang}`);
  } catch (e) {
    log(`Refresh post-upload fallito: ${e.message}`);
    showStatus(`⚠️ Upload ok, ma refresh risorse fallito: ${e.message}`, 'info');
  }
}


async function uploadToGenesys() {
  const token = localStorage.getItem('genesys_token');
  if (!token) {
    showStatus('❌ Effettua login Genesys', 'error');
    return;
  }

  if (!currentAudioBlob) {
    showStatus('❌ Nessun WAV da caricare (genera TTS o carica file)', 'error');
    return;
  }

  const mode = document.querySelector('input[name="promptMode"]:checked').value;
  const lang = document.getElementById('promptLanguage').value.toLowerCase();
  const ttsStringInput = document.getElementById('ttsString');
  const ttsString = (ttsStringInput?.value || '').trim();

  if (!ttsString) {
    showStatus('ℹ️ TTS String non presente', 'info');
    // return;
  }

  let wavInfo;
  try {
    wavInfo = await inspectWavBlob(currentAudioBlob);
    log(`UPLOAD CHECK | provider=${getSelectedProviderSafe()} | size=${wavInfo.sizeBytes} | format=${wavInfo.audioFormat} | ch=${wavInfo.channels} | rate=${wavInfo.sampleRate} | bits=${wavInfo.bitsPerSample} | dur=${wavInfo.durationSeconds.toFixed(2)}s`);

    if (wavInfo.audioFormat !== 1) {
      throw new Error(`Formato WAV non PCM (${wavInfo.audioFormat})`);
    }
    if (wavInfo.channels !== 1) {
      throw new Error(`Canali non validi: ${wavInfo.channels} (atteso mono)`);
    }
    if (wavInfo.sampleRate !== 8000) {
      throw new Error(`Sample rate non valido: ${wavInfo.sampleRate} Hz (atteso 8000)`);
    }
    if (wavInfo.bitsPerSample !== 16) {
      throw new Error(`Bits per sample non validi: ${wavInfo.bitsPerSample} (atteso 16)`);
    }

    await updateAudioDiagnosticFlag('WAV validato per upload Genesys');
  } catch (e) {
    showStatus(`❌ Controllo WAV fallito: ${e.message}`, 'error');
    log(`UPLOAD CHECK FAILED: ${e.message}`);
    return;
  }

  showStatus('⏳ Upload in corso...', 'info');
  log('=== UPLOAD START ===');

    try {
        let promptId;

        // 1) Prompt object
        if (mode === 'new') {
            const name = document.getElementById('promptName').value.trim();
            const desc = document.getElementById('promptDescription').value.trim();
            if (!name || !desc) {
                showStatus('❌ Nome e descrizione prompt obbligatori', 'error');
                return;
            }

            log(`Creating prompt: ${name}`);
            const res = await fetch(`https://api.${GENESYS_REGION}/api/v2/architect/prompts`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ name, description: desc })
            });
            if (!res.ok) throw new Error(`Errore creazione prompt: ${res.status}`);

            const prompt = await res.json();
            promptId = prompt.id;

            const existingPromptSel = document.getElementById('existingPrompt');
            if (existingPromptSel) {
              const opt = document.createElement('option');
              opt.value = prompt.id;
              opt.textContent = `${prompt.name} - ${prompt.description || ''}`;
              existingPromptSel.appendChild(opt);
              existingPromptSel.value = prompt.id;
            }

            const cached = JSON.parse(localStorage.getItem('genesys_prompt_search') || '[]');
            if (!cached.find(p => p.id === prompt.id)) {
              cached.unshift({
                id: prompt.id,
                name: prompt.name,
                description: prompt.description || '',
                resources: []
              });
              localStorage.setItem('genesys_prompt_search', JSON.stringify(cached));
            }


        } else {
            promptId = document.getElementById('existingPrompt').value;
            if (!promptId) {
                showStatus('❌ Seleziona un prompt esistente (dalla ricerca)', 'error');
                return;
            }
        }

        // 2) Prompt resource → ottieni uploadUri
        let uploadUri;
        if (mode === 'new') {
            // nuovo prompt
            log(`Creating resource ${lang} (POST) con ttsString`);
            const res2 = await fetch(`https://api.${GENESYS_REGION}/api/v2/architect/prompts/${promptId}/resources`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ language: lang, ttsString, text: ttsString })
            });
            if (!res2.ok) throw new Error(`Errore creazione resource: ${res2.status}`);
            const resource = await res2.json();
            uploadUri = resource.uploadUri;
        } else {
            // sovrascrittura: se la lingua esiste facciamo PUT, altrimenti POST
            const entities = JSON.parse(localStorage.getItem('genesys_prompt_search') || '[]');
            const prompt = entities.find(p => p.id === promptId);
            const existingRes = prompt && prompt.resources
                ? prompt.resources.find(r => r.language.toLowerCase() === lang.toLowerCase())
                : null;

            if (existingRes) {
                log(`Updating resource ${lang} (PUT) con ttsString`);
                const res2 = await fetch(
                    `https://api.${GENESYS_REGION}/api/v2/architect/prompts/${promptId}/resources/${lang}`,
                    {
                        method: 'PUT',
                        headers: {
                            Authorization: `Bearer ${token}`,
                            'Content-Type': 'application/json'
                        },
                        body: JSON.stringify({
                            name: existingRes.id || lang,
                            ttsString,
                            text: ttsString
                        })
                    }
                );
                if (!res2.ok) throw new Error(`Errore update resource: ${res2.status}`);
                const resource = await res2.json();
                uploadUri = resource.uploadUri;
            } else {
                log(`Resource ${lang} non presente: creo con POST`);
                const res2 = await fetch(`https://api.${GENESYS_REGION}/api/v2/architect/prompts/${promptId}/resources`, {
                    method: 'POST',
                    headers: {
                        Authorization: `Bearer ${token}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({ language: lang, ttsString, text: ttsString })
                });
                if (!res2.ok) throw new Error(`Errore creazione resource: ${res2.status}`);
                const resource = await res2.json();
                uploadUri = resource.uploadUri;
            }
        }

        if (!uploadUri) throw new Error('uploadUri non presente nella resource');


        // 3) Upload file a uploadUri
        const form = new FormData();
        form.append('file', currentAudioBlob, 'prompt.wav');

        log('Upload file su uploadUri...');
        const res3 = await fetch(uploadUri, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: form
        });
        if (!res3.ok) throw new Error(`Errore upload file: ${res3.status}`);

        log(`Upload file completato su promptId=${promptId}, lang=${lang}`);
        await refreshPromptAfterUpload(promptId, lang);

        const cachedPrompts = JSON.parse(localStorage.getItem('genesys_prompt_search') || '[]');
        const cachedPrompt = cachedPrompts.find(p => p.id === promptId);

   /*     if (cachedPrompt) {
          cachedPrompt.resources = cachedPrompt.resources || [];
          const idx = cachedPrompt.resources.findIndex(r => (r.language || '').toLowerCase() === lang.toLowerCase());

          const resourceStub = {
            id: resource.id,
            language: resource.language || lang,
            uploadUri: resource.uploadUri,
            uploadStatus: resource.uploadStatus || 'pending',
            mediaUri: resource.mediaUri || null,
            mediaUris: resource.mediaUris || []
          };

          if (idx >= 0) {
            cachedPrompt.resources[idx] = { ...cachedPrompt.resources[idx], ...resourceStub };
          } else {
            cachedPrompt.resources.push(resourceStub);
          }

          localStorage.setItem('genesys_prompt_search', JSON.stringify(cachedPrompts));
        }*/

        showStatus('✅ Upload completato, prompt aggiornato e risorse ricaricate', 'success');
        log('=== UPLOAD COMPLETE ===');
    } catch (e) {
        showStatus(`❌ Errore upload: ${e.message}`, 'error');
        log(e.message);
    }
}


function toggleHistory() {
    const body = document.getElementById('historyBody');
    const icon = document.getElementById('historyToggleIcon');
    if (!body || !icon) return;

    const isHidden = body.style.display === 'none' || body.style.display === '';
    body.style.display = isHidden ? 'block' : 'none';
    icon.textContent = isHidden ? '▲' : '▼';
}
