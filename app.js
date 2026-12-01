// ==================== STATE ====================
let currentReportData = null;   // last analysis result for active profile
let currentReportText = "";     // raw extracted text used for RAG-lite chat
let chatMemory = [];            // sliding window of {role, text}
let lastApiCallTime = 0;
let trendChartInstance = null;
let recognizedText = "";
let mediaRecognition = null;
let currentUser = null;         // logged-in user {id, name, email} from server session
let pendingStartApp = false;    // true when "Open App" was clicked before login

// ==================== INIT ====================
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initAuthUI();
  initTabs();
  initUploadZone();
  initVoiceInput();
  initChatWidget();
  initModals();
  loadApiKey();
  loadHistoryForProfile();

  document.getElementById('profileSelect').addEventListener('change', () => {
    loadHistoryForProfile();
    resetDashboard();
  });

  if (!localStorage.getItem('mediscan_consent_accepted')) {
    document.getElementById('consentModal').style.display = 'flex';
  }
});

// ==================== THEME ====================
function initTheme() {
  const saved = localStorage.getItem('mediscan_theme') || 'light';
  setTheme(saved);
  document.querySelectorAll('.theme-toggle-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const isDark = document.body.classList.contains('dark-mode');
      setTheme(isDark ? 'light' : 'dark');
    });
  });
}
function setTheme(mode) {
  document.body.classList.remove('light-mode', 'dark-mode');
  document.body.classList.add(mode + '-mode');
  localStorage.setItem('mediscan_theme', mode);
  document.querySelectorAll('.theme-toggle-btn i').forEach(icon => {
    icon.className = mode === 'dark' ? 'ph ph-sun' : 'ph ph-moon';
  });
}

// ==================== NAVIGATION ====================
function startApp() {
  // Login-gate: app can only be opened by a signed-in user.
  if (!currentUser) {
    pendingStartApp = true;
    openAuthModal('signup');
    return;
  }
  document.getElementById('landingPage').classList.remove('active-view');
  document.getElementById('landingPage').classList.add('hidden-view');
  document.getElementById('appView').classList.remove('hidden-view');
  document.getElementById('appView').classList.add('active-view');
}
function showLanding() {
  document.getElementById('appView').classList.remove('active-view');
  document.getElementById('appView').classList.add('hidden-view');
  document.getElementById('landingPage').classList.remove('hidden-view');
  document.getElementById('landingPage').classList.add('active-view');
}
function initTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
    });
  });
}

// ==================== AUTH (real backend, SQLite database) ====================
// User accounts are stored server-side in mediscan.db (SQLite) via server.js.
// Passwords are hashed with bcrypt on the server — never stored in plain text
// and never kept in the browser's localStorage.
async function initAuthUI() {
  try {
    const res = await fetch('/api/me');
    if (res.ok) {
      const user = await res.json();
      currentUser = user;
      applyLoggedInUI(user.name);
    }
  } catch (e) {
    // Server not reachable (e.g. opened index.html directly instead of
    // running `npm start`). Auth simply won't work until the server runs.
    console.warn('Could not reach MediScan-AI server for session check:', e.message);
  }
}
function applyLoggedInUI(name) {
  document.getElementById('navUserPill').classList.remove('hidden');
  document.getElementById('navUserName').textContent = name;
  document.getElementById('btnNavLogin').classList.add('hidden');
  document.getElementById('btnNavSignup').classList.add('hidden');
  document.getElementById('appUserPill').classList.remove('hidden');
  document.getElementById('appUserName').textContent = name;
  document.getElementById('btnAppLogin').classList.add('hidden');
  loadHistoryForProfile();
}
function openAuthModal(tab) {
  document.getElementById('authModal').classList.add('active');
  switchAuthTab(tab);
}
function closeAuthModal() {
  document.getElementById('authModal').classList.remove('active');
}
function switchAuthTab(tab) {
  document.getElementById('authTabLogin').classList.toggle('active', tab === 'login');
  document.getElementById('authTabSignup').classList.toggle('active', tab === 'signup');
  document.getElementById('authFormLogin').classList.toggle('hidden', tab !== 'login');
  document.getElementById('authFormSignup').classList.toggle('hidden', tab !== 'signup');
}
function togglePwd(id, btn) {
  const input = document.getElementById(id);
  input.type = input.type === 'password' ? 'text' : 'password';
  btn.querySelector('i').className = input.type === 'password' ? 'ph ph-eye' : 'ph ph-eye-closed';
}
async function authSignup() {
  const name = document.getElementById('signupName').value.trim();
  const email = document.getElementById('signupEmail').value.trim().toLowerCase();
  const pwd = document.getElementById('signupPassword').value;
  const confirm = document.getElementById('signupConfirm').value;
  const errEl = document.getElementById('signupError');
  errEl.classList.add('hidden');
  if (!name || !email || !pwd) { showAuthError(errEl, 'Please fill in all fields.'); return; }
  if (pwd.length < 8) { showAuthError(errEl, 'Password must be at least 8 characters.'); return; }
  if (pwd !== confirm) { showAuthError(errEl, 'Passwords do not match.'); return; }

  try {
    const res = await fetch('/api/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password: pwd })
    });
    const result = await res.json();
    if (!res.ok) { showAuthError(errEl, result.error || 'Signup failed.'); return; }

    currentUser = result;
    applyLoggedInUI(result.name);
    closeAuthModal();
    if (pendingStartApp) { pendingStartApp = false; startApp(); }
  } catch (e) {
    showAuthError(errEl, 'Could not reach the server. Run "npm start" first.');
  }
}
async function authLogin() {
  const email = document.getElementById('loginEmail').value.trim().toLowerCase();
  const pwd = document.getElementById('loginPassword').value;
  const errEl = document.getElementById('loginError');
  errEl.classList.add('hidden');

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: pwd })
    });
    const result = await res.json();
    if (!res.ok) { showAuthError(errEl, result.error || 'Invalid email or password.'); return; }

    currentUser = result;
    applyLoggedInUI(result.name);
    closeAuthModal();
    if (pendingStartApp) { pendingStartApp = false; startApp(); }
  } catch (e) {
    showAuthError(errEl, 'Could not reach the server. Run "npm start" first.');
  }
}
// ---- Login / Signup with Google (Google Identity Services) ----
async function initGoogleAuth() {
  try {
    const res = await fetch('/api/google-client-id');
    const { clientId } = await res.json();
    if (!clientId || !window.google || !google.accounts) return;   // not configured -> keep buttons hidden

    google.accounts.id.initialize({
      client_id: clientId,
      callback: handleGoogleCredential
    });
    const btnWidth = Math.max(200, Math.min(340, window.innerWidth - 110));
    ['googleBtnLogin', 'googleBtnSignup'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      google.accounts.id.renderButton(el, {
        theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: btnWidth
      });
      el.classList.remove('hidden');
      if (el.nextElementSibling) el.nextElementSibling.classList.remove('hidden'); // the "or use email" divider
    });
  } catch (e) {
    console.warn('Google login unavailable:', e.message);
  }
}
async function handleGoogleCredential(response) {
  const errEl = document.getElementById(
    document.getElementById('authFormLogin').classList.contains('hidden') ? 'signupError' : 'loginError'
  );
  errEl.classList.add('hidden');
  try {
    const res = await fetch('/api/google-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential: response.credential })
    });
    const result = await res.json();
    if (!res.ok) { showAuthError(errEl, result.error || 'Google sign-in failed.'); return; }

    currentUser = result;
    applyLoggedInUI(result.name);
    closeAuthModal();
    if (pendingStartApp) { pendingStartApp = false; startApp(); }
  } catch (e) {
    showAuthError(errEl, 'Could not reach the server. Run "npm start" first.');
  }
}
async function authLogout() {
  try { await fetch('/api/logout', { method: 'POST' }); } catch (e) {}
  currentUser = null;
  location.reload();
}
function showAuthError(el, msg) {
  el.textContent = msg;
  el.classList.remove('hidden');
}

// ==================== MODALS ====================
function initModals() {
  document.getElementById('closeChartModal').addEventListener('click', () => {
    document.getElementById('chartModal').classList.remove('active');
  });
  document.getElementById('btnToggleChart').addEventListener('click', () => {
    document.getElementById('chartModal').classList.add('active');
    renderChart();
  });
  document.getElementById('btnExportPdf').addEventListener('click', exportPdf);
  document.getElementById('btnSpeakSummary').addEventListener('click', speakSummary);
  document.getElementById('btnFeedbackUp').addEventListener('click', () => submitFeedback('up'));
  document.getElementById('btnFeedbackDown').addEventListener('click', () => submitFeedback('down'));
}
function submitFeedback(type) {
  document.getElementById('feedbackThanks').classList.remove('hidden');
}

// ==================== API KEY ====================
function loadApiKey() {
  const key = localStorage.getItem('mediscan_gemini_key');
  if (key) document.getElementById('apiKeyInput').value = key;
  document.getElementById('apiKeyInput').addEventListener('input', updateAnalyzeState);
  document.getElementById('symptomsInput').addEventListener('input', updateAnalyzeState);
  document.getElementById('analyzeBtn').addEventListener('click', runAnalysis);
}
function updateAnalyzeState() {
  const key = document.getElementById('apiKeyInput').value.trim();
  const hasFile = !!window.__selectedFile;
  const hasSymptoms = document.getElementById('symptomsInput').value.trim().length > 0;
  document.getElementById('analyzeBtn').disabled = !(key && (hasFile || hasSymptoms));
  if (key) localStorage.setItem('mediscan_gemini_key', key);
}

// ==================== FILE UPLOAD ====================
function initUploadZone() {
  const dropZone = document.getElementById('dropZone');
  const fileInput = document.getElementById('reportFile');
  dropZone.addEventListener('click', () => fileInput.click());
  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
  });
  fileInput.addEventListener('change', () => {
    if (fileInput.files.length) handleFile(fileInput.files[0]);
  });
}
function handleFile(file) {
  window.__selectedFile = file;
  document.getElementById('fileNameDisplay').textContent = file.name;
  updateAnalyzeState();
}
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ==================== GEMINI ANALYSIS ====================
async function callGemini(apiKey, parts, jsonMode = true) {
  const now = Date.now();
  if (now - lastApiCallTime < APP_CONFIG.rateLimitMs) {
    await new Promise(r => setTimeout(r, APP_CONFIG.rateLimitMs - (now - lastApiCallTime)));
  }
  lastApiCallTime = Date.now();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${APP_CONFIG.geminiModel}:generateContent?key=${apiKey}`;
  const body = {
    contents: [{ parts }],
    generationConfig: jsonMode ? { responseMimeType: "application/json" } : {}
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 200)}`);
  }
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  return text;
}

async function runAnalysis() {
  const apiKey = document.getElementById('apiKeyInput').value.trim();
  const symptoms = document.getElementById('symptomsInput').value.trim();
  const file = window.__selectedFile;
  if (!apiKey) return;

  showLoader('Analyzing your health data...');
  try {
    const parts = [];
    let ocrNote = "";
    if (file) {
      const base64 = await fileToBase64(file);
      parts.push({ inline_data: { mime_type: file.type || 'application/pdf', data: base64 } });
      ocrNote = "A medical report file is attached — extract every biomarker/value you can read from it.";
    }
    const prompt = buildAnalysisPrompt(symptoms, ocrNote);
    parts.push({ text: prompt });

    const rawText = await callGemini(apiKey, parts, true);
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (e) {
      throw new Error("The AI response could not be parsed. Please try again.");
    }

    parsed = validateAIOutput(parsed);
    currentReportData = parsed;
    currentReportText = JSON.stringify(parsed.biomarkers || []) + "\n" + (parsed.raw_summary || '');
    renderDashboard(parsed);
    saveToHistory(parsed);
    document.querySelector('[data-tab="dashboard"]').click();
  } catch (err) {
    alert(err.message || 'Analysis failed. Please check your API key and try again.');
  } finally {
    hideLoader();
  }
}

function buildAnalysisPrompt(symptoms, ocrNote) {
  const lang = document.getElementById('languageSelect').value;
  return `You are a medical report analysis assistant. ${ocrNote}
Patient-reported symptoms: "${symptoms || 'none provided'}"

Return ONLY valid JSON (no markdown fences) matching this exact schema:
{
  "biomarkers": [ { "name": string, "value": number, "unit": string, "key": string } ],
  "risk_score": number (0-100),
  "urgency": "Normal" | "Monitor" | "Attention" | "Critical",
  "triage_alerts": [ { "level": "critical"|"attention"|"monitor"|"normal", "message": string } ],
  "health_coach": string (plain-language explanation, 2-4 sentences),
  "follow_up": string (one concrete next step),
  "symptom_correlation": string (how symptoms relate to biomarkers, or note if none provided),
  "confidence": string (brief note on confidence/limitations of this analysis)
}
Respond in language code: ${lang}.
For "key" in each biomarker, use snake_case identifiers like hemoglobin, glucose_fasting, ldl, tsh, etc. when the marker matches a common lab test, so it can be matched to reference ranges.
Do not invent values that are not present in the report or reasonably inferable from the symptoms — if no report was uploaded, base risk_score and urgency on symptoms alone and leave biomarkers as an empty array.`;
}

// Cross-check AI output against REFERENCE_RANGES so the AI can't override medical facts
function validateAIOutput(parsed) {
  if (!parsed.biomarkers) parsed.biomarkers = [];
  parsed.biomarkers = parsed.biomarkers.map(b => {
    const ref = REFERENCE_RANGES[b.key];
    if (ref) {
      const inRange = b.value >= ref.low && b.value <= ref.high;
      b.reference_low = ref.low;
      b.reference_high = ref.high;
      b.in_range = inRange;
      if (!b.unit) b.unit = ref.unit;
    } else {
      b.in_range = null;
    }
    return b;
  });
  if (!['Normal', 'Monitor', 'Attention', 'Critical'].includes(parsed.urgency)) {
    parsed.urgency = 'Monitor';
  }
  if (typeof parsed.risk_score !== 'number' || isNaN(parsed.risk_score)) parsed.risk_score = 30;
  parsed.risk_score = Math.max(0, Math.min(100, Math.round(parsed.risk_score)));
  if (!Array.isArray(parsed.triage_alerts)) parsed.triage_alerts = [];
  return parsed;
}

// ==================== DASHBOARD RENDER ====================
function resetDashboard() {
  currentReportData = null;
  document.getElementById('dashboardEmpty').style.display = 'flex';
  document.getElementById('dashboardActions').style.display = 'none';
  document.getElementById('dashboardContent').style.display = 'none';
}
function renderDashboard(data) {
  document.getElementById('dashboardEmpty').style.display = 'none';
  document.getElementById('dashboardActions').style.display = 'flex';
  document.getElementById('dashboardContent').style.display = 'block';

  document.getElementById('dashRiskScore').textContent = data.risk_score;
  document.getElementById('dashUrgency').textContent = data.urgency;
  document.getElementById('dashUrgency').className = 'risk-status urgency-' + data.urgency.toLowerCase();

  const circumference = 2 * Math.PI * 40;
  const ring = document.getElementById('riskRingProgress');
  ring.style.strokeDasharray = circumference;
  ring.style.strokeDashoffset = circumference - (data.risk_score / 100) * circumference;
  ring.setAttribute('stroke', riskColor(data.risk_score));

  const triageEl = document.getElementById('dashTriageAlerts');
  triageEl.innerHTML = '';
  if (!data.triage_alerts.length) {
    triageEl.innerHTML = '<p class="empty-text">No specific alerts flagged.</p>';
  } else {
    data.triage_alerts.forEach(alert => {
      const div = document.createElement('div');
      div.className = 'triage-item triage-' + alert.level;
      div.innerHTML = `<i class="ph-fill ph-circle"></i><span>${escapeHTML(alert.message)}</span>`;
      triageEl.appendChild(div);
    });
  }

  document.getElementById('dashHealthCoach').textContent = data.health_coach || '';
  document.getElementById('dashFollowUp').textContent = data.follow_up || '';
  document.getElementById('dashSymptomCorrelation').textContent = data.symptom_correlation || '';
  document.getElementById('feedbackThanks').classList.add('hidden');
}
function riskColor(score) {
  if (score < 30) return '#22c55e';
  if (score < 60) return '#f59e0b';
  if (score < 80) return '#f97316';
  return '#ef4444';
}
function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ==================== CHART ====================
function renderChart() {
  if (!currentReportData || !currentReportData.biomarkers.length) return;
  const ctx = document.getElementById('trendChart').getContext('2d');
  if (trendChartInstance) trendChartInstance.destroy();
  const labels = currentReportData.biomarkers.map(b => b.name);
  const values = currentReportData.biomarkers.map(b => b.value);
  const colors = currentReportData.biomarkers.map(b => b.in_range === false ? '#ef4444' : '#22c55e');
  trendChartInstance = new Chart(ctx, {
    type: 'bar',
    data: { labels, datasets: [{ label: 'Value', data: values, backgroundColor: colors, borderRadius: 6 }] },
    options: { responsive: true, plugins: { legend: { display: false } } }
  });
}

// ==================== PDF EXPORT ====================
// Builds a clean, white-background, print-friendly report instead of screenshotting
// the (dark, multi-column) live dashboard — so the exported PDF is properly laid out
// and easy to read top-to-bottom, rather than a squeezed/blank-looking capture.
function buildReportHTML(data) {
  const profile = document.getElementById('profileSelect').value;
  const dateStr = new Date().toLocaleString();
  const urgencyColors = { Normal: '#22c55e', Monitor: '#f59e0b', Attention: '#f97316', Critical: '#ef4444' };
  const urgencyColor = urgencyColors[data.urgency] || '#f59e0b';

  const biomarkerRows = (data.biomarkers || []).map(b => {
    const status = b.in_range === true ? 'In range' : b.in_range === false ? 'Out of range' : '—';
    const statusColor = b.in_range === true ? '#22c55e' : b.in_range === false ? '#ef4444' : '#94a3b8';
    const range = (b.reference_low !== undefined && b.reference_high !== undefined)
      ? `${b.reference_low} – ${b.reference_high} ${b.unit || ''}`
      : '—';
    return `<tr>
      <td>${escapeHTML(b.name || '')}</td>
      <td>${escapeHTML(String(b.value ?? ''))} ${escapeHTML(b.unit || '')}</td>
      <td>${escapeHTML(range)}</td>
      <td style="color:${statusColor}; font-weight:600;">${status}</td>
    </tr>`;
  }).join('');

  const alertsHTML = (data.triage_alerts || []).length
    ? data.triage_alerts.map(a => `<li><strong style="text-transform:capitalize;">${escapeHTML(a.level)}:</strong> ${escapeHTML(a.message)}</li>`).join('')
    : '<li>No specific alerts flagged.</li>';

  return `
  <div class="pdf-report">
    <div class="pdf-header">
      <div class="pdf-brand">🩺 MediScan-AI</div>
      <div class="pdf-meta">Profile: <strong>${escapeHTML(profile)}</strong> &nbsp;·&nbsp; Generated: ${escapeHTML(dateStr)}</div>
    </div>
    <h1 class="pdf-title">Health Report Summary</h1>

    <div class="pdf-risk-block">
      <div class="pdf-risk-score" style="border-color:${urgencyColor}; color:${urgencyColor};">${data.risk_score}</div>
      <div>
        <div class="pdf-risk-label">Overall Risk Score</div>
        <div class="pdf-risk-status" style="color:${urgencyColor};">${escapeHTML(data.urgency || '')}</div>
      </div>
    </div>

    <h2 class="pdf-section-title">Triage Alerts</h2>
    <ul class="pdf-list">${alertsHTML}</ul>

    ${biomarkerRows ? `
    <h2 class="pdf-section-title">Biomarkers</h2>
    <table class="pdf-table">
      <thead><tr><th>Biomarker</th><th>Value</th><th>Reference Range</th><th>Status</th></tr></thead>
      <tbody>${biomarkerRows}</tbody>
    </table>` : ''}

    <h2 class="pdf-section-title">AI Health Coach</h2>
    <p class="pdf-text">${escapeHTML(data.health_coach || '—')}</p>

    <div class="pdf-next-step"><strong>Next Step:</strong> ${escapeHTML(data.follow_up || '—')}</div>

    <h2 class="pdf-section-title">Symptom Correlation</h2>
    <p class="pdf-text">${escapeHTML(data.symptom_correlation || '—')}</p>

    <div class="pdf-disclaimer">
      <strong>Medical Disclaimer:</strong> This AI-generated analysis is for informational purposes only.
      It is not a diagnosis or a substitute for professional medical advice. Always consult a doctor
      before making health decisions.
    </div>
  </div>`;
}

function exportPdf() {
  if (!currentReportData) return;

  const element = document.createElement("div");
  element.innerHTML = buildReportHTML(currentReportData);

  element.style.background = "#ffffff";
  element.style.color = "#000000";
  element.style.padding = "20px";
  element.style.width = "800px";

  document.body.appendChild(element);

  const opt = {
    margin: 10,
    filename: "MediScan-AI-Report.pdf",
    image: {
      type: "jpeg",
      quality: 1
    },
    html2canvas: {
      scale: 3,
      useCORS: true,
      backgroundColor: "#ffffff"
    },
    jsPDF: {
      unit: "mm",
      format: "a4",
      orientation: "portrait"
    }
  };

  html2pdf()
    .set(opt)
    .from(element)
    .save()
    .then(() => {
      document.body.removeChild(element);
    });
}

// ==================== VOICE ====================
function initVoiceInput() {
  const btn = document.getElementById('btnVoiceInput');
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) { btn.style.display = 'none'; return; }
  if (location.protocol !== 'https:' && location.hostname !== 'localhost') {
    document.getElementById('httpsWarning').style.display = 'block';
  }
  mediaRecognition = new SpeechRecognition();
  mediaRecognition.continuous = false;
  mediaRecognition.interimResults = false;
  let isListening = false;
  btn.addEventListener('click', () => {
    if (isListening) {
      mediaRecognition.stop();
      return;
    }
    try {
      document.getElementById('voiceStatus').classList.add('active');
      mediaRecognition.start();
      isListening = true;
    } catch (e) {
      document.getElementById('voiceStatus').classList.remove('active');
    }
  });
  mediaRecognition.onresult = e => {
    const text = e.results[0][0].transcript;
    const box = document.getElementById('symptomsInput');
    box.value = (box.value ? box.value + ' ' : '') + text;
    updateAnalyzeState();
  };
  mediaRecognition.onend = () => { isListening = false; document.getElementById('voiceStatus').classList.remove('active'); };
  mediaRecognition.onerror = () => { isListening = false; document.getElementById('voiceStatus').classList.remove('active'); };
}
function speakSummary() {
  const btn = document.getElementById('btnSpeakSummary');

  // If it's already speaking, this click should just stop it (toggle behavior).
  if (speechSynthesis.speaking || speechSynthesis.pending) {
    speechSynthesis.cancel();
    return; // utterance.onend below resets the button label
  }

  if (!currentReportData) return;
  const utterance = new SpeechSynthesisUtterance(
    `Health risk score ${currentReportData.risk_score} out of 100. Status: ${currentReportData.urgency}. ${currentReportData.health_coach}`
  );
  utterance.onstart = () => {
    if (btn) btn.innerHTML = '<i class="ph-fill ph-stop-circle"></i> Stop Summary';
  };
  utterance.onend = utterance.onerror = () => {
    if (btn) btn.innerHTML = '<i class="ph ph-speaker-high"></i> Listen to Summary';
  };
  speechSynthesis.cancel(); // clear any stale queue before starting fresh
  speechSynthesis.speak(utterance);
}

// ==================== CHAT (client-side RAG-lite) ====================
function initChatWidget() {
  const toggle = document.getElementById('chatToggleBtn');
  const widget = document.getElementById('chatWidget');
  toggle.addEventListener('click', () => widget.classList.toggle('active'));
  document.getElementById('chatCloseBtn').addEventListener('click', () => widget.classList.remove('active'));
  document.getElementById('chatSendBtn').addEventListener('click', sendChatMessage);
  document.getElementById('chatInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') sendChatMessage();
  });
}
let chatSending = false;
async function sendChatMessage() {
  if (chatSending) return;
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text) return;
  chatSending = true;
  input.value = '';
  appendChatMessage('user', text);

  const apiKey = localStorage.getItem('mediscan_gemini_key');
  if (!apiKey) {
    appendChatMessage('ai', 'Please add your Gemini API key in the New Scan tab first.');
    chatSending = false;
    return;
  }
  chatMemory.push({ role: 'user', text });
  chatMemory = chatMemory.slice(-APP_CONFIG.chatMemoryWindow);

  appendChatMessage('ai', '...', true);
  try {
    const contextPrompt = currentReportText
      ? `You are a health report Q&A assistant. Answer ONLY using the report data below. If the answer is not in the data, say "That's not covered in your report data — please ask your doctor." Do not diagnose.
Report data:
${currentReportText}

Recent conversation:
${chatMemory.map(m => `${m.role}: ${m.text}`).join('\n')}

Answer the user's last question concisely in plain language.`
      : `You are the in-app assistant for MediScan-AI, a medical report analyzer website. No report has been analyzed yet in this session, so you have no report data to reference.
Answer general questions about how to use the app (e.g. how to upload/analyze a report, export a PDF, use the voice assistant, switch family profiles) helpfully and concisely.
If the user asks something that genuinely requires their personal report data (e.g. "what is my glucose level"), tell them to analyze a report first in the "New Scan" tab.
Respond naturally to greetings/thanks too — don't repeat a canned refusal for every message.

Recent conversation:
${chatMemory.map(m => `${m.role}: ${m.text}`).join('\n')}

Answer the user's last message concisely in plain language.`;
    const reply = await callGemini(apiKey, [{ text: contextPrompt }], false);
    removeTypingIndicator();
    appendChatMessage('ai', reply || "Sorry, I couldn't generate a response.");
    chatMemory.push({ role: 'assistant', text: reply });
  } catch (err) {
    removeTypingIndicator();
    appendChatMessage('ai', 'Something went wrong reaching the AI: ' + err.message);
  } finally {
    chatSending = false;
  }
}
function appendChatMessage(who, text, typing = false) {
  const body = document.getElementById('chatBody');
  const div = document.createElement('div');
  div.className = 'chat-msg ' + (who === 'user' ? 'user' : 'ai');
  if (typing) div.id = 'typingIndicator';
  div.innerHTML = `<div class="msg-bubble">${escapeHTML(text)}</div>`;
  body.appendChild(div);
  body.scrollTop = body.scrollHeight;
}
function removeTypingIndicator() {
  const el = document.getElementById('typingIndicator');
  if (el) el.remove();
}

// ==================== HISTORY (stored in SQLite via server) ====================
function historyKey() {
  return document.getElementById('profileSelect').value;
}
async function saveToHistory(data) {
  const profile = historyKey();
  try {
    await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile, data })
    });
  } catch (e) {
    console.warn('Could not save report to database:', e.message);
  }
  loadHistoryForProfile();
}
async function loadHistoryForProfile() {
  const el = document.getElementById('historyList');
  if (!currentUser) {
    el.innerHTML = '<p class="empty-text">Log in to see your saved report history.</p>';
    return;
  }
  const profile = historyKey();
  let list = [];
  try {
    const res = await fetch('/api/reports?profile=' + encodeURIComponent(profile));
    if (res.ok) list = await res.json();
  } catch (e) {
    console.warn('Could not load report history:', e.message);
  }
  if (!list.length) {
    el.innerHTML = '<p class="empty-text">No history available for this profile.</p>';
    return;
  }
  el.innerHTML = '';
  list.forEach((entry) => {
    const div = document.createElement('div');
    div.className = 'history-item';
    const date = new Date(entry.date).toLocaleString();
    div.innerHTML = `
      <div class="history-item-left">
        <div class="history-badge urgency-${entry.data.urgency.toLowerCase()}">${entry.data.risk_score}</div>
        <div><strong>${entry.data.urgency}</strong><br><small>${date}</small></div>
      </div>
      <button class="btn btn-secondary btn-sm">View</button>`;
    div.querySelector('button').addEventListener('click', () => {
      currentReportData = entry.data;
      currentReportText = JSON.stringify(entry.data.biomarkers || []) + "\n" + (entry.data.raw_summary || '');
      renderDashboard(entry.data);
      document.querySelector('[data-tab="dashboard"]').click();
    });
    el.appendChild(div);
  });
}

// ==================== LOADER ====================
function showLoader(text) {
  document.getElementById('loaderText').textContent = text;
  document.getElementById('loader').classList.add('active');
}
function hideLoader() {
  document.getElementById('loader').classList.remove('active');
}
