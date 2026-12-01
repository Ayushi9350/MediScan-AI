# 🩺 MediScan-AI

> Understand your health, instantly.

MediScan-AI analyzes medical lab reports using Google Gemini AI — extracting biomarkers, validating them against **30+ clinical reference ranges**, and explaining results in plain, jargon-free language. Includes an AI chat assistant that answers questions grounded in your uploaded report.

## ✨ Features
- 🔬 AI report analysis — upload PDF/image, get structured biomarker extraction (Gemini)
- 🚨 Smart triage — Critical / Attention / Monitor / Normal, color coded
- ✅ Client-side validation against 30+ clinical reference ranges (AI cannot override medical facts)
- 📊 Interactive dashboard — risk score ring, triage alerts, health coach
- 🤖 In-browser chat assistant, grounded only in your report data
- 🌍 Multi-language output (13+ languages incl. Hindi, Gujarati, Bengali, Tamil...)
- 🔒 Privacy-first — your API key and data never leave your browser except direct calls to Google's API
- 👨‍👩‍👧 Family profiles — Self / Mother / Father / Child, tracked separately
- 📄 One-click PDF export
- 🔊 Voice input for symptoms + voice summary playback

## 🛠️ Tech Stack
| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, Vanilla JavaScript |
| AI | Google Gemini 2.5 Flash |
| Charts | Chart.js |
| PDF Export | html2pdf.js |
| Backend | Node.js + Express |
| Database | **SQLite** (`mediscan.db`, via `better-sqlite3`) |
| Auth | Server-side signup/login, bcrypt-hashed passwords, session cookies |

User accounts are stored in a real SQLite database file (`mediscan.db`) — open it with **DB Browser for SQLite** to inspect the `users` and `reports` tables directly. Passwords are never stored in plain text (bcrypt hash only). The app is **login-gated**: clicking "Open App" prompts sign up / log in first, and only a logged-in session can enter the dashboard.

## 🚀 Run Locally

You'll need:
- [Node.js](https://nodejs.org) installed
- A free [Gemini API key](https://aistudio.google.com/apikey) (takes 2 minutes, entered inside the app for report analysis — not used for login)

```bash
npm install
npm start
```

Open `http://localhost:3000` → click **Open App** → it will ask you to **Sign Up** (first time) or **Log In** → then the dashboard opens. Enter your Gemini API key in the "New Scan" tab → Upload a report.

**To show sir the database:** stop the server, open `mediscan.db` (created automatically next to `server.js` after the first signup) in DB Browser for SQLite, and browse the `users` table — you'll see each signed-up user's `id`, `name`, `email`, hashed `password_hash`, and `created_at` timestamp.

## ⚠️ Disclaimer
MediScan-AI is an **educational project**. It is not a licensed medical device and does not provide medical advice. Always consult a qualified physician. See [TERMS.md](./TERMS.md).

## Note on architecture
This build keeps the AI chat assistant fully client-side (grounded directly in the analyzed report's extracted data) instead of a separate Pinecone + FastAPI RAG backend, so the whole project can be deployed as a single static site with zero server costs. If you later want a full vector-search RAG backend (Pinecone + Groq + FastAPI) for larger multi-document knowledge bases, that can be added as a separate service.
