// ==================== MediScan-AI Backend ====================
// Real SQLite database (mediscan.db) — open this file in "DB Browser
// for SQLite" to show your sir the actual stored data.
//
// Uses Node.js's BUILT-IN node:sqlite module (Node 22.5+ / your Node 24)
// so there's no native compilation step (no Visual Studio needed on Windows).

const express = require('express');
const session = require('express-session');
const path = require('path');
const bcrypt = require('bcryptjs');
const { DatabaseSync } = require('node:sqlite');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');

const app = express();
const PORT = 3000;

// ---- Admin credentials ----
// Keep these private — do not share this file publicly with real values.
const ADMIN_USERNAME = 'AdminMedi';
const ADMIN_PASSWORD = '12345678';

// ---- Google Sign-In ----
// Client ID from Google Cloud Console (OAuth client ID > Web application).
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '168956370508-73m39f6rpmcbvrlclkh9dtmdhcpn1t9u.apps.googleusercontent.com';
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);
const googleConfigured = !GOOGLE_CLIENT_ID.startsWith('PASTE_YOUR_CLIENT_ID_HERE');
// ---- Database setup ----
const db = new DatabaseSync(path.join(__dirname, 'mediscan.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    name          TEXT NOT NULL,
    email         TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at    TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS reports (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL,
    profile    TEXT NOT NULL DEFAULT 'self',
    data       TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS visits (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER,
    user_name  TEXT,
    page       TEXT,
    visited_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS downloads (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER,
    user_name     TEXT,
    urgency       TEXT,
    risk_score    INTEGER,
    downloaded_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

// ---- Middleware ----
app.use(express.json({ limit: '15mb' }));
app.use(session({
    secret: 'mediscan-ai-dev-secret', // change this if you ever deploy publicly
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 * 7 } // 7 days
}));

// Serve static files but never let the browser cache .js/.html so updates
// always show up immediately after you replace a file and restart the server.
app.use(express.static(__dirname, {
    etag: false,
    lastModified: false,
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
}));

function requireLogin(req, res, next) {
    if (!req.session.userId) return res.status(401).json({ error: 'Not logged in' });
    next();
}

function requireAdmin(req, res, next) {
    if (!req.session.isAdmin) return res.status(401).json({ error: 'Not logged in as admin' });
    next();
}

// ==================== USER AUTH ====================
app.post('/api/signup', (req, res) => {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) {
        return res.status(400).json({ error: 'Please fill in all fields.' });
    }
    if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const cleanEmail = String(email).trim().toLowerCase();

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existing) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const hash = bcrypt.hashSync(password, 10);
    const info = db.prepare(
        'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)'
    ).run(name.trim(), cleanEmail, hash);

    req.session.userId = Number(info.lastInsertRowid);
    req.session.name = name.trim();
    res.json({ id: Number(info.lastInsertRowid), name: name.trim(), email: cleanEmail });
});

app.post('/api/login', (req, res) => {
    const { email, password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);

    if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
        return res.status(401).json({ error: 'Invalid email or password.' });
    }

    req.session.userId = Number(user.id);
    req.session.name = user.name;
    res.json({ id: Number(user.id), name: user.name, email: user.email });
});

// ---- Login / Signup with Google ----
// Frontend sends the Google ID token; we verify it with Google, then
// find-or-create the user in the same `users` table and start a normal session.
app.get('/api/google-client-id', (req, res) => {
    res.json({ clientId: googleConfigured ? GOOGLE_CLIENT_ID : '' });
});

app.post('/api/google-login', async(req, res) => {
    try {
        if (!googleConfigured) {
            return res.status(500).json({ error: 'Google login is not configured on the server.' });
        }
        const { credential } = req.body || {};
        if (!credential) return res.status(400).json({ error: 'Missing Google credential.' });

        const ticket = await googleClient.verifyIdToken({
            idToken: credential,
            audience: GOOGLE_CLIENT_ID
        });
        const payload = ticket.getPayload();
        if (!payload || !payload.email || !payload.email_verified) {
            return res.status(401).json({ error: 'Google account email is not verified.' });
        }

        const email = String(payload.email).trim().toLowerCase();
        const name = (payload.name || email.split('@')[0]).trim();

        let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
        if (!user) {
            // Google users have no password. password_hash is NOT NULL, so store
            // a hash of a random secret nobody knows (password login can't be used).
            const unusableHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);
            const info = db.prepare(
                'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)'
            ).run(name, email, unusableHash);
            user = { id: info.lastInsertRowid, name, email };
        }

        req.session.userId = Number(user.id);
        req.session.name = user.name;
        res.json({ id: Number(user.id), name: user.name, email: user.email });
    } catch (e) {
        console.error('Google login failed:', e.message);
        res.status(401).json({ error: 'Google sign-in failed. Please try again.' });
    }
});

app.post('/api/logout', (req, res) => {
    req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/me', (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: 'Not logged in' });
    res.json({ id: req.session.userId, name: req.session.name });
});

// ==================== REPORT HISTORY ====================
app.get('/api/reports', requireLogin, (req, res) => {
    const profile = req.query.profile || 'self';
    const rows = db.prepare(
        'SELECT data, created_at FROM reports WHERE user_id = ? AND profile = ? ORDER BY created_at DESC LIMIT 20'
    ).all(req.session.userId, profile);
    res.json(rows.map(r => ({ date: r.created_at, data: JSON.parse(r.data) })));
});

app.post('/api/reports', requireLogin, (req, res) => {
    const { profile, data } = req.body || {};
    db.prepare('INSERT INTO reports (user_id, profile, data) VALUES (?, ?, ?)')
        .run(req.session.userId, profile || 'self', JSON.stringify(data || {}));
    res.json({ ok: true });
});

// ==================== VISIT + DOWNLOAD TRACKING ====================
// Called once per app load from the frontend, logged/anonymous both allowed.
app.post('/api/visit', (req, res) => {
    const { page } = req.body || {};
    db.prepare('INSERT INTO visits (user_id, user_name, page) VALUES (?, ?, ?)')
        .run(req.session.userId || null, req.session.name || null, page || 'unknown');
    res.json({ ok: true });
});

// Called whenever a user exports/downloads a PDF report.
app.post('/api/log-download', (req, res) => {
    const { urgency, risk_score } = req.body || {};
    db.prepare('INSERT INTO downloads (user_id, user_name, urgency, risk_score) VALUES (?, ?, ?, ?)')
        .run(req.session.userId || null, req.session.name || null, urgency || null, risk_score || null);
    res.json({ ok: true });
});

// ==================== ADMIN PANEL ====================
app.post('/api/admin/login', (req, res) => {
    const { email, password } = req.body || {};
    if (email === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
        req.session.isAdmin = true;
        return res.json({ ok: true });
    }
    res.status(401).json({ error: 'Invalid admin credentials.' });
});

app.post('/api/admin/logout', (req, res) => {
    req.session.isAdmin = false;
    res.json({ ok: true });
});

app.get('/api/admin/me', (req, res) => {
    if (!req.session.isAdmin) return res.status(401).json({ error: 'Not logged in as admin' });
    res.json({ isAdmin: true });
});

// All signed-up users, with how many reports each one has.
app.get('/api/admin/users', requireAdmin, (req, res) => {
    const rows = db.prepare(`
    SELECT u.id, u.name, u.email, u.created_at,
           (SELECT COUNT(*) FROM reports r WHERE r.user_id = u.id) AS report_count
    FROM users u
    ORDER BY u.created_at DESC
  `).all();
    res.json(rows);
});

// All saved reports, joined with the user who made them.
app.get('/api/admin/reports', requireAdmin, (req, res) => {
    const rows = db.prepare(`
    SELECT r.id, r.profile, r.data, r.created_at, u.name AS user_name, u.email AS user_email
    FROM reports r
    JOIN users u ON u.id = r.user_id
    ORDER BY r.created_at DESC
    LIMIT 100
  `).all();
    res.json(rows.map(r => ({...r, data: JSON.parse(r.data) })));
});

// Recent app visits (who opened the app and when).
app.get('/api/admin/visits', requireAdmin, (req, res) => {
    const rows = db.prepare(
        'SELECT id, user_id, user_name, page, visited_at FROM visits ORDER BY visited_at DESC LIMIT 200'
    ).all();
    res.json(rows);
});

// Recent PDF downloads.
app.get('/api/admin/downloads', requireAdmin, (req, res) => {
    const rows = db.prepare(
        'SELECT id, user_id, user_name, urgency, risk_score, downloaded_at FROM downloads ORDER BY downloaded_at DESC LIMIT 200'
    ).all();
    res.json(rows);
});

app.listen(PORT, () => {
    console.log(`MediScan-AI running at http://localhost:${PORT}`);
    console.log(`Admin panel at http://localhost:${PORT}/admin.html`);
    console.log(`SQLite database file: ${path.join(__dirname, 'mediscan.db')}`);
});