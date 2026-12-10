// ver 1.10

// ========================= CONFIG =========================

const GENESYS_CLIENT_ID = '3f58b8d4-f9e5-4107-a51b-84f8cc913af3';
const GENESYS_REGION = 'mypurecloud.ie';
const GENESYS_REDIRECT_URI = window.location.origin + window.location.pathname;

let currentAudioBlob = null;        // WAV generato o caricato
let lastPlainText = '';             // testo pulito usato per TTS → default ttsString
let currentGenesysAudioBlob = null; // audio scaricato per preview

// fallback statico (puoi espandere con altre lingue)
const VOICE_MAP = {
    'it-IT': [
        { value: 'it-IT-Neural2-A', label: 'Neural2 A (Femminile)' },
        { value: 'it-IT-Neural2-C', label: 'Neural2 C (Maschile)' },
        { value: 'it-IT-Standard-A', label: 'Standard A (Femminile)' },
        { value: 'it-IT-Standard-B', label: 'Standard B (Femminile)' },
        { value: 'it-IT-Wavenet-A', label: 'Wavenet A (Femminile)' },
        { value: 'it-IT-Wavenet-B', label: 'Wavenet B (Femminile)' }
    ]
};

// ========================= INIT =========================

window.onload = () => {
    const key = localStorage.getItem('google_tts_key');
    if (key) document.getElementById('apiKey').value = key;

    loadCachedVoices();
    loadHistory();

    // default: non autenticato finché non arriva il token
    updateGenesysStatus(false);

    checkGenesysAuth();
    log('App inizializzata');

};


// ========================= GOOGLE TTS =========================

function saveKey() {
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

function loadCachedVoices() {
    const lang = document.getElementById('language').value;
    const cached = localStorage.getItem(`voices_${lang}`);
    if (cached) {
        updateVoiceSelect(JSON.parse(cached));
    } else {
        updateVoices();
    }
}

function updateVoices() {
    const lang = document.getElementById('language').value;
    const cached = localStorage.getItem(`voices_${lang}`);
    if (cached) {
        updateVoiceSelect(JSON.parse(cached));
        return;
    }
    const voices = VOICE_MAP[lang] || [];
    updateVoiceSelect(voices);
}

function updateVoiceSelect(voices) {
    const sel = document.getElementById('voice');
    sel.innerHTML = voices.map(v =>
        `<option value="${v.value}">${v.label}</option>`
    ).join('');
}


async function refreshVoices() {
    const key = localStorage.getItem('google_tts_key');
    if (!key) {
        showStatus('❌ Salva prima la API key per refreshare le voci', 'error');
        return;
    }

    const lang = document.getElementById('language').value;
    showStatus('⏳ Caricamento voci da Google TTS...', 'info');
    log(`Refresh voci per ${lang}...`);

    try {
        const res = await fetch(`https://texttospeech.googleapis.com/v1/voices?key=${key}&languageCode=${lang}`);
        if (!res.ok) throw new Error(`Errore ${res.status}`);
        const data = await res.json();

        let voices = data.voices.map(v => {
            const name = v.name;              // es. it-IT-Chirp-HD-D, it-IT-Chirp3-HD-Sa, it-IT-Standard-F, it-IT-Wavenet-A
            const parts = name.split('-');    // ["it","IT","Chirp","HD","D"] oppure ["it","IT","Standard","F"]

            // tipo dinamico
            let type = 'Standard';
            if (name.toLowerCase().includes('chirp3')) {
                type = 'Chirp3 HD';
            } else if (name.toLowerCase().includes('chirp')) {
                type = 'Chirp HD';
            } else if (name.toLowerCase().includes('neural2')) {
                type = 'Neural2';
            } else if (name.toLowerCase().includes('wavenet')) {
                type = 'WaveNet';
            } else if (name.toLowerCase().includes('standard')) {
                type = 'Standard';
            } else {
                type = 'Altro';
            }

            // ultimo segmento come “variante” (A, B, D, Sa, etc.)
            const variant = parts[parts.length - 1];

            const gender = v.ssmlGender || 'UNKNOWN';

            return {
                value: name,
                // es: "D – Chirp HD (FEMALE)" oppure "Sa – Chirp3 HD (FEMALE)"
                label: `${type} ${variant} (${gender})`
            };
        });

        // Se vuoi evitare Chirp / Chirp3 per non avere errori, abilita uno dei filtri:
        // voices = voices.filter(v => !v.value.toLowerCase().includes('chirp'));

        localStorage.setItem(`voices_${lang}`, JSON.stringify(voices));
        updateVoiceSelect(voices);
        showStatus(`✅ ${voices.length} voci caricate`, 'success');
    } catch (e) {
        showStatus(`❌ Errore refresh voci: ${e.message}`, 'error');
        log(e.message);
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

// concatena WAV LINEAR16 8kHz
async function concatWavBlobs(blob1, blob2) {
    const buf1 = await blob1.arrayBuffer();
    const buf2 = await blob2.arrayBuffer();

    const header = new Uint8Array(buf1.slice(0, 44));
    const body1 = new Uint8Array(buf1.slice(44));
    const body2 = new Uint8Array(buf2.slice(44));

    const joinedBody = new Uint8Array(body1.length + body2.length);
    joinedBody.set(body1, 0);
    joinedBody.set(body2, body1.length);

    const totalDataLen = joinedBody.length;
    const totalSize = totalDataLen + 36;

    const headerView = new DataView(header.buffer);
    headerView.setUint32(4, totalSize, true);      // ChunkSize
    headerView.setUint32(40, totalDataLen, true);  // Subchunk2Size

    const result = new Uint8Array(44 + joinedBody.length);
    result.set(header, 0);
    result.set(joinedBody, 44);

    return new Blob([result], { type: 'audio/wav' });
}

async function generateTTS(preview = false) {
    const text = document.getElementById('ssmlText').value.trim();
    const lang = document.getElementById('language').value;
    const voice = document.getElementById('voice').value;
    const speed = parseFloat(document.getElementById('speed').value);
    const pitch = parseFloat(document.getElementById('pitch').value);
    const key = localStorage.getItem('google_tts_key');

    if (!key) {
        showStatus('❌ Inserisci e salva la API key', 'error');
        log('API key non presente');
        return;
    }
    if (!text) {
        showStatus('❌ Inserisci del testo / SSML', 'error');
        log('Nessun testo da riprodurre');
        return;
    }

    const isSSML = text.includes('<speak>');

    // calcolo testo “pulito” per ttsString (ma lo facciamo una volta sola)
    lastPlainText = stripSSML(text);
    const ttsField = document.getElementById('ttsString');
    if (ttsField && !ttsField.value) ttsField.value = lastPlainText;

    // prepara i chunk
    const chunks = isSSML ? chunkSSML(text) : chunkPlainText(text);
    log(`=== GENERAZIONE START ===`);
    log(`Tipo input: ${isSSML ? 'SSML' : 'Testo'} – chunk: ${chunks.length}`);

    showStatus('⏳ Generazione audio...', 'info');

    try {
        let fullBlob = null;
        const url = `https://texttospeech.googleapis.com/v1/text:synthesize?key=${key}`;

        for (let i = 0; i < chunks.length; i++) {
            const chunk = chunks[i];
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

            log(`Chiamata TTS chunk ${i + 1}/${chunks.length}, len=${chunk.length}`);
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
                showStatus(`❌ ${msg}`, 'error');
                log(`Errore ${res.status} sul chunk ${i + 1}: ${msg}`);
                return;
            }

            const data = JSON.parse(txt);
            const blob = base64ToBlob(data.audioContent, 'audio/wav');
            fullBlob = fullBlob ? await concatWavBlobs(fullBlob, blob) : blob;

            showStatus(`⏳ Generazione audio... chunk ${i + 1}/${chunks.length}`, 'info');
        }

        log('=== GENERAZIONE END ===');
        currentAudioBlob = fullBlob;

        // indicator UI
        const flag = document.getElementById('ttsGeneratedFlag');
        if (flag) flag.textContent = '✅ File TTS Google pronto per upload';

        const o = URL.createObjectURL(fullBlob);

        if (preview) {
            stopCurrentAudio();
            currentAudio = new Audio(o);
            currentAudio.play();
            showStatus('▶️ Preview in riproduzione - ✅ File TTS Google pronto per upload', 'success');
            log(`File TTS Google in memoria (chunked): ${lastPlainText.substring(0, 100)}...`);
            addToHistory(text, lang, voice, speed, pitch);
        } else {
            const a = document.createElement('a');
            const fn = `genesys_${lang}_${Date.now()}.wav`;
            a.href = o;
            a.download = fn;
            a.click();
            URL.revokeObjectURL(o);
            showStatus('✅ WAV scaricato', 'success');
            log(`File WAV scaricato (chunked): ${fn}`);
            addToHistory(text, lang, voice, speed, pitch);
        }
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

function loadHistory() {
    const h = JSON.parse(localStorage.getItem('tts_history') || '[]');
    const div = document.getElementById('history');
    if (!h.length) { div.innerHTML = ''; return; }
    div.innerHTML = '<h3 style="margin-bottom:12px;">📜 History</h3>' +
        h.map((x, i) => `
            <div class="history-item">
                <small>${new Date(x.timestamp).toLocaleString()}</small><br>
                <strong>${x.lang}</strong> | ${x.voice} | ${x.speed}x | Pitch: ${x.pitch}<br>
                <em>"${x.text}..."</em><br>
                <button class="btn-secondary btn-small" onclick="loadFromHistory(${i})">Ricarica</button>
            </div>
        `).join('');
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
                <strong>${x.lang}</strong> | ${x.voice} | ${x.speed}x | Pitch: ${x.pitch}<br>
                <em>"${x.text}..."</em><br>
                <button class="btn-secondary btn-small" onclick="loadFromHistory(${i})">Ricarica</button>
            </div>
        `).join('');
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

async function loginGenesys() {
    const verifier = generateCodeVerifier();
    const challenge = await generateCodeChallenge(verifier);
    localStorage.setItem('pkce_verifier', verifier);

    const url = `https://login.${GENESYS_REGION}/oauth/authorize` +
        `?response_type=code&client_id=${GENESYS_CLIENT_ID}` +
        `&redirect_uri=${encodeURIComponent(GENESYS_REDIRECT_URI)}` +
        `&code_challenge=${challenge}&code_challenge_method=S256&scope=architect`;
    window.location.href = url;
}

async function checkGenesysAuth() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');

  if (code) {
    await exchangeCodeForToken(code);
    window.history.replaceState({}, document.title, window.location.pathname);
    return; // abbiamo appena fatto login, niente altro
  }

    const token = localStorage.getItem('genesys_token');
    const expiry = localStorage.getItem('genesys_token_expiry');
    if (token && expiry && Date.now() < parseInt(expiry)) {
      updateGenesysStatus(true);
    } else {
      localStorage.removeItem('genesys_token');
      loginGenesys(); // ← re-login automatico se scaduto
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
    } catch (e) {
        showStatus(`❌ Errore autenticazione: ${e.message}`, 'error');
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

        // card con data-lang
        return `
          <div class="resource-card ${lang === langSel ? 'selected' : ''}" 
               data-lang="${lang}"
               onclick="selectLanguageResource('${promptId}','${lang}')">
            ...
          </div>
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

    return `
      <div class="resource-card" onclick="selectLanguageResource('${promptId}','${lang}')">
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
    const arrayBuffer = await file.arrayBuffer();
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 8000 });
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);

    // Downsample a 8kHz mono
    const offlineCtx = new OfflineAudioContext(1, decoded.duration * 8000, 8000);
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);
    const rendered = await offlineCtx.startRendering();

    currentAudioBlob = audioBufferToWavBlob(rendered); // ← usa helper WAV esistente
    const flag = document.getElementById('ttsGeneratedFlag');
    if (flag) flag.textContent = `📂 File convertito: ${file.name} → WAV 8kHz`;
    showStatus(`✅ File convertito: ${file.name}`, 'success');
  } catch (err) {
    showStatus(`❌ Errore conversione: ${err.message}`, 'error');
  }
}

async function convertAndSetBlob(inputBlob, label) {
  const arrayBuffer = await inputBlob.arrayBuffer();
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 8000 });
  const decoded = await audioCtx.decodeAudioData(arrayBuffer);

  const offlineCtx = new OfflineAudioContext(1, decoded.duration * 8000, 8000);
  const source = offlineCtx.createBufferSource();
  source.buffer = decoded;
  source.connect(offlineCtx.destination);
  source.start(0);
  const rendered = await offlineCtx.startRendering();

  currentAudioBlob = audioBufferToWavBlob(rendered); // riusa helper esistente [file:211]
  const flag = document.getElementById('ttsGeneratedFlag');
  if (flag) flag.textContent = `🎤 ${label} → WAV 8kHz pronta per upload`;
  showStatus(`✅ ${label} convertita in WAV`, 'success');
}


//recording
let mediaRecorder, recordedChunks = [];

async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  mediaRecorder = new MediaRecorder(stream);
  recordedChunks = [];
  mediaRecorder.ondataavailable = e => recordedChunks.push(e.data);
  mediaRecorder.onstop = async () => {
    const blob = new Blob(recordedChunks, { type: 'audio/webm' });
    await convertAndSetBlob(blob, 'Registrazione microfono');
    setRecordUI(false);
  };
  mediaRecorder.start();
  setRecordUI(true);
  showStatus('🔴 Registrazione in corso... premi Stop per terminare', 'info');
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
        //return;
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

        showStatus('✅ Upload completato, prompt aggiornato!', 'success');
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
