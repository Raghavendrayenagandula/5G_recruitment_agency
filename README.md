# 5G Recruitment Agency

A **zero-dependency, full-stack** job recruitment consultancy platform built with **Node.js**, built-in **`node:sqlite`**, and vanilla **HTML / CSS / JavaScript**.

It serves **two separate portals** from the same server:
- **Public Link (`/`)** — Candidate-facing recruitment website, live job board, candidate workspace, AI Resume Builder, success stories, feedback, and contact inquiries.
- **Admin Link (`/admin`)** — Protected administrator control portal for job management (add/edit/delete), website visitor reach analytics, application pipeline management, contact lead review, and automated monthly executive reports.

---

## Live Links (Public & Admin)

Once deployed to a Node.js host (for example Render using the included [`render.yaml`](./render.yaml)), both portals are available under your deployment domain:

| Portal | Path | Example URL (Render) | Local URL |
| --- | --- | --- | --- |
| **Public Website & Candidate Portal** | `/` | `https://5g-recruitment-agency.onrender.com/` | `http://localhost:3000/` |
| **Admin Control Portal** | `/admin` | `https://5g-recruitment-agency.onrender.com/admin` | `http://localhost:3000/admin` |

> **Note:** GitHub Pages only hosts static files and cannot run `server.js` or `node:sqlite`. Use **Render**, **Railway**, or another Node.js host below to get working Public and Admin links.

---

## Key Features

### Public Website (`/`)
- **Live Job Board**: Search and filter active openings by keyword, category, and work mode (`Remote`, `Hybrid`, `On-site`).
- **Candidate Accounts & Workspace**: Register/sign in with JWT authentication (`scrypt` password hashing + HMAC-SHA256 tokens), save jobs, edit profiles, and track application status in real time.
- **Quick & Authenticated Job Applications**: Submit applications with LinkedIn profile, cover note, and resume summary.
- **AI Resume Builder**: Domain-aware keyword detection (5G/Telecom, Cloud/DevOps, AI/ML, Firmware/IoT, HR/Recruitment), ATS score calculator, missing keyword recommendations, executive summary generator, and action-verb bullet enhancement.
- **Recruitment Services, Success Stories & Reviews**: Showcases consultancy offerings, placement stories, and user-submitted ratings/feedback.
- **Contact & Employer Inquiries**: Lead capture form routed directly to the Admin Portal and monthly report summary.
- **Privacy-Friendly Visitor Reach Tracking**: Logs section views, referrers, device type, and browser to help admins understand website reach.

### Admin Portal (`/admin`)
- **Overview & Analytics**: Monthly KPIs for website visits, unique visitors, contact inquiries, job applications, registered candidates, and active listings.
- **Who Reached My Website**: Recent visitor logs, breakdown by section and device type, registered candidates list, and contact leads management.
- **Add & Edit Jobs**: Full CRUD management for job listings (create, edit, pause/close, feature, delete) with applicant counts.
- **Candidate Applications Pipeline**: Move candidates through `Applied` → `Shortlisted` → `Interview` → `Hired` / `Rejected`.
- **Monthly Reports to Admin**:
  - Live HTML executive report preview & archive.
  - One-click CSV export (`/api/admin/reports/export-csv`).
  - Built-in zero-dependency SMTP sender (STARTTLS port `587` / TLS port `465`) with scheduled monthly auto-dispatch.
- **Feedback & Stories Moderation**: Approve/hide feedback reviews and publish new placement success stories.

---

## Manual Admin Account Setup

No hardcoded demo admin or candidate credentials are seeded.

### Option 1: Create Admin in the Browser (`/admin`)
1. Start the server (`npm start`) and open `/admin`.
2. When no admin account exists yet, `/admin` automatically displays **Create Administrator Account**.
3. Enter your Name, Email, and Password to create your admin account (once created, public admin setup is locked).

### Option 2: Create Admin via CLI
```bash
npm run create-admin
# or pass arguments directly:
node create-admin.js "Your Name" "you@company.com" "StrongPassword"
```

> **Security Tip:** Set a strong `AUTH_SECRET` environment variable in production.

---

## Project Structure

```text
5G_recruitment_agency/
├── server.js            # HTTP server, static file routing (/ and /admin), REST API
├── db.js                # SQLite schema initialization (node:sqlite) & seed data
├── auth.js              # scrypt password hashing & HMAC-SHA256 JWT token utilities
├── ai-resume.js         # Domain keyword matching, ATS scoring & resume enhancement
├── report-service.js    # Monthly report builder, HTML/CSV export, scheduler & SMTP client
├── package.json         # Scripts and Node.js engine requirement (>=22.13.0)
├── render.yaml          # One-click Render Blueprint deployment config
├── .env.example         # Environment variable template
├── .gitignore           # Excludes runtime SQLite DBs, generated reports & secrets
└── public/
    ├── index.html       # Public website & Candidate Portal
    ├── styles.css       # Public portal styles
    ├── app.js           # Public portal interactivity, AI Resume Builder & tracking
    ├── admin.html       # Separate Admin Control Portal
    ├── admin.css        # Admin portal styles
    └── admin.js         # Admin dashboard CRUD, analytics & report controls
```

Runtime directories created automatically on startup (excluded from Git):
- `data/` — SQLite database (`recruitment.db`, `-shm`, `-wal`).
- `reports/` — Archived HTML monthly executive reports.

---

## Run Locally

### Prerequisites
- **Node.js `>= 22.13.0`** (uses built-in `node:sqlite` — no `npm install` needed!)

### Steps
```bash
git clone https://github.com/Raghavendrayenagandula/5G_recruitment_agency.git
cd 5G_recruitment_agency
npm start
```

Open in your browser:
- **Public Link:** `http://localhost:3000/`
- **Admin Link:** `http://localhost:3000/admin`

---

## Deploy Online (Public Link + Admin Link)

### Option 1: Deploy to Render (Recommended — Uses `render.yaml`)
1. Push this repository to GitHub (already linked to `https://github.com/Raghavendrayenagandula/5G_recruitment_agency`).
2. Log in to [Render](https://render.com/) and click **New → Blueprint**.
3. Connect the `Raghavendrayenagandula/5G_recruitment_agency` repository.
4. Render automatically detects [`render.yaml`](./render.yaml), configures **Node 22**, generates a secure `AUTH_SECRET`, and runs `node server.js`.
5. Once deployed, Render gives you a live HTTPS base URL (e.g. `https://5g-recruitment-agency.onrender.com`):
   - Share **Public Link:** `https://<your-service>.onrender.com/`
   - Keep **Admin Link:** `https://<your-service>.onrender.com/admin`

*(Optional)* Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS` in Render's **Environment** tab to enable automated monthly email reports.

### Option 2: Deploy to Railway
1. Log in to [Railway](https://railway.app/) and create a **New Project → Deploy from GitHub Repo**.
2. Select `5G_recruitment_agency`.
3. Set environment variables:
   - `AUTH_SECRET` = a long random secret string
   - `NIXPACKS_NODE_VERSION` = `22` (or ensure Node `>= 22.13.0`)
4. Start command: `node server.js`.
5. Generate a public domain in Railway networking settings to get:
   - **Public Link:** `https://<your-domain>/`
   - **Admin Link:** `https://<your-domain>/admin`

> **Persistence Note for SQLite:** Free ephemeral containers reset local disk on redeploy/restart (which re-seeds sample data automatically). For persistent production data, attach a persistent disk/volume mounted to `/opt/render/project/src/data` (Render paid plan) or `/app/data` (Railway Volume), and similarly for `reports/`.

---

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | Port the HTTP server listens on |
| `AUTH_SECRET` | Recommended | Built-in fallback | Secret key used to sign JWT auth tokens |
| `SMTP_HOST` | No | `""` | SMTP server host for sending monthly email reports |
| `SMTP_PORT` | No | `587` | SMTP port (`587` for STARTTLS, `465` for direct TLS) |
| `SMTP_USER` | No | `""` | SMTP username / sender email address |
| `SMTP_PASS` | No | `""` | SMTP password or app-specific password |

---

## API Overview

### Public Endpoints
- `GET /api/jobs` — List/filter active jobs (`?q=`, `?category=`, `?work_mode=`)
- `POST /api/jobs/:id/apply` — Submit a job application
- `POST /api/jobs/:id/save` — Toggle saved job (authenticated candidate)
- `POST /api/auth/register` / `POST /api/auth/login` / `GET /api/auth/me`
- `PUT /api/candidate/profile` — Update candidate profile & saved resume JSON
- `POST /api/ai-resume/analyze` — Compute ATS score & generate enhanced resume content
- `GET /api/success-stories` — List featured placement success stories
- `GET /api/feedback` / `POST /api/feedback` — Fetch and submit reviews
- `POST /api/contact` — Submit employer or candidate inquiry
- `POST /api/track` — Record website section visit

### Admin Endpoints (Requires `role: "admin"` Bearer JWT)
- `GET /api/admin/overview` — Monthly KPIs and all-time totals
- `GET /api/admin/visitors` — Visitor logs, section/device breakdown, registered candidates
- `GET / POST /api/admin/jobs` & `PUT / DELETE /api/admin/jobs/:id` — Manage job postings
- `GET /api/admin/applications` & `PATCH /api/admin/applications/:id` — Update hiring status
- `GET /api/admin/contacts` & `PATCH /api/admin/contacts/:id` — Manage contact leads
- `GET /api/admin/feedback` & `PATCH /api/admin/feedback/:id` — Moderate feedback
- `POST /api/admin/success-stories` — Publish new success story
- `GET /api/admin/reports`, `PUT /api/admin/reports/settings`, `POST /api/admin/reports/send`
- `GET /api/admin/reports/preview` — Render monthly HTML report
- `GET /api/admin/reports/export-csv` — Download monthly CSV report

---

## License

This project is maintained by **Raghavendra Yenagandula**.
