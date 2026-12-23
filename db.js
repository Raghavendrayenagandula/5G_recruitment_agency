const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { hashPassword } = require('./auth');

const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'recruitment.db');
const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'candidate', -- 'candidate' or 'admin'
    phone TEXT DEFAULT '',
    headline TEXT DEFAULT '',
    location TEXT DEFAULT '',
    skills TEXT DEFAULT '',
    experience_years INTEGER DEFAULT 0,
    resume_json TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    company TEXT NOT NULL,
    category TEXT NOT NULL,
    location TEXT NOT NULL,
    work_mode TEXT NOT NULL DEFAULT 'Hybrid',
    employment_type TEXT NOT NULL DEFAULT 'Full-time',
    salary_range TEXT NOT NULL,
    experience_level TEXT NOT NULL,
    skills TEXT NOT NULL,
    description TEXT NOT NULL,
    responsibilities TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Active', -- 'Active', 'Paused', 'Closed'
    featured INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id INTEGER NOT NULL,
    user_id INTEGER,
    candidate_name TEXT NOT NULL,
    candidate_email TEXT NOT NULL,
    phone TEXT DEFAULT '',
    linkedin_url TEXT DEFAULT '',
    cover_note TEXT DEFAULT '',
    resume_summary TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Applied', -- 'Applied', 'Shortlisted', 'Interview', 'Hired', 'Rejected'
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS saved_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    job_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, job_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT DEFAULT '',
    company TEXT DEFAULT '',
    inquiry_type TEXT NOT NULL DEFAULT 'General',
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'New', -- 'New', 'Reviewed', 'Replied'
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT DEFAULT '',
    role_type TEXT NOT NULL DEFAULT 'Candidate', -- 'Candidate' or 'Employer'
    rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
    service_used TEXT NOT NULL DEFAULT 'Recruitment Consultancy',
    comment TEXT NOT NULL,
    approved INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS success_stories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    candidate_name TEXT NOT NULL,
    role_placed TEXT NOT NULL,
    company_placed TEXT NOT NULL,
    package_hike TEXT DEFAULT '',
    time_to_hire TEXT DEFAULT '',
    quote TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT '5G & Telecom',
    featured INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS visitor_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id TEXT NOT NULL,
    ip_address TEXT DEFAULT '',
    page_path TEXT NOT NULL,
    section TEXT DEFAULT 'home',
    referrer TEXT DEFAULT 'Direct',
    user_agent TEXT DEFAULT '',
    device_type TEXT DEFAULT 'Desktop',
    browser TEXT DEFAULT 'Unknown',
    user_email TEXT DEFAULT '',
    user_name TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS report_settings (
    id INTEGER PRIMARY KEY CHECK(id = 1),
    admin_email TEXT NOT NULL DEFAULT 'admin@5grecruitment.com',
    auto_send_enabled INTEGER NOT NULL DEFAULT 1,
    send_day_of_month INTEGER NOT NULL DEFAULT 1,
    smtp_host TEXT DEFAULT '',
    smtp_port INTEGER DEFAULT 587,
    smtp_user TEXT DEFAULT '',
    smtp_pass TEXT DEFAULT '',
    last_sent_month TEXT DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS monthly_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_month TEXT NOT NULL,
    recipient_email TEXT NOT NULL,
    delivery_status TEXT NOT NULL, -- 'Sent (SMTP)', 'Generated & Archived (Local)', 'Failed'
    delivery_note TEXT DEFAULT '',
    summary_json TEXT NOT NULL,
    file_path TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

function seedIfEmpty() {
  const adminExists = db.prepare('SELECT id FROM users WHERE role = ? LIMIT 1').get('admin');
  if (!adminExists) {
    const insertUser = db.prepare(`
      INSERT INTO users (name, email, password_hash, role, phone, headline, location, skills, experience_years)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertUser.run(
      'Raghav Sharma (Admin)',
      'admin@5grecruitment.com',
      hashPassword('Admin@5G2026'),
      'admin',
      '+91 98765 43210',
      'Managing Director - 5G Recruitment Agency',
      'Bengaluru, India',
      'Executive Search, 5G Talent Strategy, RPO',
      12
    );

    insertUser.run(
      'Ananya Verma',
      'candidate@5grecruitment.com',
      hashPassword('Candidate@123'),
      'candidate',
      '+91 98201 11223',
      'Senior 5G RAN & Core Network Engineer',
      'Hyderabad, India',
      '5G NR, OpenRAN, Kubernetes, Python, RF Optimization, Cloud Core',
      6
    );
  }

  const jobCount = db.prepare('SELECT COUNT(*) as cnt FROM jobs').get().cnt;
  if (jobCount === 0) {
    const insertJob = db.prepare(`
      INSERT INTO jobs (title, company, category, location, work_mode, employment_type, salary_range, experience_level, skills, description, responsibilities, status, featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedJobs = [
      [
        'Lead 5G Core Network Architect',
        'AetherNet Telecom',
        '5G & Telecom',
        'Bengaluru, India',
        'Hybrid',
        'Full-time',
        '₹28L - ₹42L / yr',
        '7-12 Years',
        '5G SA Core, AMF, SMF, UPF, Kubernetes, Cloud-Native, Helm',
        'Lead end-to-end architecture and deployment of Standalone (SA) 5G Core networks across tier-1 metro clusters with ultra-low latency slicing.',
        'Architect 5G SA microservices (AMF/SMF/UPF); Mentor a 12-engineer cloud-native core team; Drive carrier-grade SLA and failover testing.',
        'Active',
        1
      ],
      [
        'Senior OpenRAN & RF Optimization Engineer',
        'VeloWave Systems',
        '5G & Telecom',
        'Hyderabad, India',
        'On-site',
        'Full-time',
        '₹18L - ₹26L / yr',
        '4-8 Years',
        '5G NR, O-RAN, Massive MIMO, RF Planning, Python, Atoll',
        'Optimize high-density 5G NR urban sites, beamforming parameters, and O-RAN CU/DU split performance for next-gen telecom rollouts.',
        'Analyze drive-test KPIs (RSRP, SINR, throughput); Tune Massive MIMO & handover thresholds; Collaborate with RAN OEM integration teams.',
        'Active',
        1
      ],
      [
        'AI/ML Platform Engineer (Telecom Automation)',
        'NexaGrid AI',
        'AI & Data',
        'Pune / Remote',
        'Remote',
        'Full-time',
        '₹24L - ₹36L / yr',
        '3-7 Years',
        'Python, PyTorch, MLOps, Kubeflow, Kafka, FastAPI',
        'Build predictive self-healing network anomaly models and intelligent traffic forecasting pipelines for multi-cloud telecom operators.',
        'Deploy real-time ML inference pipelines; Reduce network congestion incidents via predictive scaling; Build model monitoring dashboards.',
        'Active',
        1
      ],
      [
        'Cloud DevSecOps & Edge Computing Lead',
        'StratosEdge Corp',
        'Cloud & DevOps',
        'Gurugram, India',
        'Hybrid',
        'Full-time',
        '₹22L - ₹34L / yr',
        '5-9 Years',
        'AWS, Terraform, Kubernetes, MEC, Istio, Zero Trust',
        'Scale Multi-Access Edge Computing (MEC) clusters and automate CI/CD security guardrails for enterprise 5G private networks.',
        'Manage multi-region Kubernetes edge workloads; Implement GitOps & Zero Trust RBAC; Automate disaster recovery drills.',
        'Active',
        0
      ],
      [
        'Senior Embedded Firmware Engineer (5G IoT)',
        'PulseSilicon Labs',
        'Hardware & IoT',
        'Chennai, India',
        'On-site',
        'Full-time',
        '₹16L - ₹24L / yr',
        '3-6 Years',
        'Embedded C, RTOS, 5G RedCap, NB-IoT, ARM Cortex, UART/SPI',
        'Develop low-power firmware stacks for industrial 5G RedCap and smart-factory IoT gateway modules.',
        'Write bare-metal and FreeRTOS drivers; Optimize power consumption profiles; Validate modem AT/QMI protocol compliance.',
        'Active',
        0
      ],
      [
        'Technical Recruitment Partner (RPO)',
        '5G Recruitment Agency (Internal)',
        'HR & Talent',
        'Mumbai / Hybrid',
        'Hybrid',
        'Full-time',
        '₹10L - ₹16L / yr',
        '2-5 Years',
        'Technical Sourcing, Stakeholder Management, ATS, Boolean Search, Salary Negotiation',
        'Partner with high-growth telecom, semiconductor, and SaaS clients to deliver rapid, high-precision technical placements.',
        'Manage full-lifecycle hiring pipelines; Build passive talent pools for niche 5G/AI roles; Maintain >90% offer-to-join ratio.',
        'Active',
        0
      ]
    ];

    for (const j of seedJobs) {
      insertJob.run(...j);
    }
  }

  const storyCount = db.prepare('SELECT COUNT(*) as cnt FROM success_stories').get().cnt;
  if (storyCount === 0) {
    const insertStory = db.prepare(`
      INSERT INTO success_stories (candidate_name, role_placed, company_placed, package_hike, time_to_hire, quote, category, featured)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertStory.run(
      'Vikramaditya Rao',
      'Principal 5G Core Architect',
      'AetherNet Telecom',
      '+48% Compensation',
      '14 Days',
      '5G Recruitment Agency redesigned my technical resume with their AI Builder and coached me through three architecture rounds. I received two competing offers in two weeks.',
      '5G & Telecom',
      1
    );
    insertStory.run(
      'Meera Krishnan',
      'Staff Cloud-Native Engineer',
      'StratosEdge Corp',
      '+42% Compensation',
      '18 Days',
      'Unlike generic job boards, the consultants understood Kubernetes MEC and telecom SLAs deeply. Every interview matched my exact career goals.',
      'Cloud & DevOps',
      1
    );
    insertStory.run(
      'Arjun Malhotra',
      'VP Engineering (Hiring Partner)',
      'VeloWave Systems',
      '12 Engineers Hired',
      '21 Days Avg',
      'We needed 12 OpenRAN and RF specialists on a tight rollout deadline. 5G Recruitment Agency delivered pre-vetted talent with an 88% interview-to-offer conversion.',
      'Enterprise RPO',
      1
    );
  }

  const feedbackCount = db.prepare('SELECT COUNT(*) as cnt FROM feedback').get().cnt;
  if (feedbackCount === 0) {
    const insertFb = db.prepare(`
      INSERT INTO feedback (name, email, role_type, rating, service_used, comment, approved)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertFb.run(
      'Sneha Iyer',
      'sneha.iyer@example.com',
      'Candidate',
      5,
      'AI Resume Builder',
      'The AI Resume Builder boosted my ATS score from 58% to 92% and helped me highlight quantifiable 5G KPIs. Landed 4 interviews in 10 days!',
      1
    );
    insertFb.run(
      'Karthik Subramanian',
      'karthik.s@example.com',
      'Employer',
      5,
      'Executive Search',
      'Outstanding shortlist quality for niche telecom cloud roles. Their monthly hiring pipeline transparency makes partnering effortless.',
      1
    );
    insertFb.run(
      'Priya Nair',
      'priya.nair@example.com',
      'Candidate',
      4,
      'Career Coaching & Placement',
      'Very responsive consultancy team. They kept me updated at every stage from technical screening to final offer negotiation.',
      1
    );
  }

  const settingsExists = db.prepare('SELECT id FROM report_settings WHERE id = 1').get();
  if (!settingsExists) {
    db.prepare(`
      INSERT INTO report_settings (id, admin_email, auto_send_enabled, send_day_of_month)
      VALUES (1, 'admin@5grecruitment.com', 1, 1)
    `).run();
  }

  // Seed realistic initial visitor logs, contacts, and applications so Admin Dashboard is immediately rich & insightful
  const visitorCount = db.prepare('SELECT COUNT(*) as cnt FROM visitor_logs').get().cnt;
  if (visitorCount === 0) {
    const insertVisitor = db.prepare(`
      INSERT INTO visitor_logs (visitor_id, ip_address, page_path, section, referrer, user_agent, device_type, browser, user_email, user_name, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const sampleVisits = [
      ['vis-101', '103.21.58.14', '/', 'jobs', 'linkedin.com', 'Mozilla/5.0 Chrome/126', 'Desktop', 'Chrome', 'candidate@5grecruitment.com', 'Ananya Verma', "datetime('now', '-2 days')"],
      ['vis-102', '49.36.112.88', '/', 'ai-resume', 'google.com', 'Mozilla/5.0 Safari/17', 'Mobile', 'Safari', '', 'Guest Visitor', "datetime('now', '-1 days')"],
      ['vis-103', '122.176.44.19', '/', 'services', 'Direct', 'Mozilla/5.0 Edge/126', 'Desktop', 'Edge', '', 'Enterprise Lead', "datetime('now', '-18 hours')"],
      ['vis-104', '157.48.90.201', '/', 'contact', 'linkedin.com', 'Mozilla/5.0 Chrome/126', 'Desktop', 'Chrome', 'hr@velowave.io', 'Rohit Deshmukh', "datetime('now', '-6 hours')"],
      ['vis-105', '106.51.77.33', '/', 'success-stories', 'x.com', 'Mozilla/5.0 Firefox/128', 'Mobile', 'Firefox', '', 'Guest Visitor', "datetime('now', '-2 hours')"]
    ];
    for (const v of sampleVisits) {
      db.prepare(`
        INSERT INTO visitor_logs (visitor_id, ip_address, page_path, section, referrer, user_agent, device_type, browser, user_email, user_name, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${v[10]})
      `).run(v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8], v[9]);
    }
  }

  const contactCount = db.prepare('SELECT COUNT(*) as cnt FROM contacts').get().cnt;
  if (contactCount === 0) {
    db.prepare(`
      INSERT INTO contacts (name, email, phone, company, inquiry_type, subject, message, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'Rohit Deshmukh',
      'hr@velowave.io',
      '+91 99001 44556',
      'VeloWave Systems',
      'Hire Talent (RPO)',
      'Need 5 Senior 5G RAN Engineers for Q1 Rollout',
      'We are expanding our Hyderabad O-RAN engineering center and would like to engage 5G Recruitment Agency for a dedicated hiring sprint.',
      'New'
    );
  }

  const appCount = db.prepare('SELECT COUNT(*) as cnt FROM applications').get().cnt;
  if (appCount === 0) {
    const candidate = db.prepare('SELECT id, name, email, phone FROM users WHERE email = ?').get('candidate@5grecruitment.com');
    const firstJob = db.prepare('SELECT id FROM jobs ORDER BY id ASC LIMIT 1').get();
    if (candidate && firstJob) {
      db.prepare(`
        INSERT INTO applications (job_id, user_id, candidate_name, candidate_email, phone, linkedin_url, cover_note, resume_summary, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        firstJob.id,
        candidate.id,
        candidate.name,
        candidate.email,
        candidate.phone,
        'https://linkedin.com/in/ananya-verma-5g',
        '6 years leading cloud-native 5G NR & Core deployments with Kubernetes and OpenRAN.',
        'Senior 5G RAN & Core Network Engineer | 5G NR, OpenRAN, Kubernetes, Python',
        'Shortlisted'
      );
    }
  }
}

seedIfEmpty();

module.exports = db;
