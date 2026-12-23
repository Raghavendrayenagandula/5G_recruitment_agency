const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const db = require('./db');
const { hashPassword, verifyPassword, createToken, verifyToken } = require('./auth');
const { analyzeAndEnhanceResume } = require('./ai-resume');
const {
  getCurrentMonthKey,
  buildMonthlySummary,
  renderReportHtml,
  generateAndDispatchMonthlyReport,
  startMonthlyReportScheduler,
  reportsDir
} = require('./report-service');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.csv': 'text/csv; charset=utf-8'
};

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload)
  });
  res.end(payload);
}

function sendHtml(res, status, html) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html)
  });
  res.end(html);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Request payload too large'));
      }
    });
    req.on('end', () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function getAuthUser(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const decoded = verifyToken(token);
  if (!decoded || !decoded.id) return null;
  return db.prepare(`
    SELECT id, name, email, role, phone, headline, location, skills, experience_years, resume_json, created_at
    FROM users WHERE id = ?
  `).get(decoded.id) || null;
}

function detectDeviceAndBrowser(ua = '') {
  const lower = ua.toLowerCase();
  const deviceType = /mobile|android|iphone|ipad/.test(lower) ? 'Mobile' : 'Desktop';
  let browser = 'Other';
  if (lower.includes('edg/')) browser = 'Edge';
  else if (lower.includes('chrome/')) browser = 'Chrome';
  else if (lower.includes('firefox/')) browser = 'Firefox';
  else if (lower.includes('safari/') && !lower.includes('chrome/')) browser = 'Safari';
  return { deviceType, browser };
}

function serveStaticFile(res, filePath) {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(PUBLIC_DIR) && !resolved.startsWith(reportsDir)) {
    return sendJson(res, 403, { error: 'Forbidden' });
  }
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    return sendJson(res, 404, { error: 'File not found' });
  }
  const ext = path.extname(resolved).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const content = fs.readFileSync(resolved);
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': content.length
  });
  res.end(content);
}

async function handleApi(req, res, urlObj) {
  const { pathname, searchParams } = urlObj;
  const method = req.method;
  const user = getAuthUser(req);

  // --- AUTH ---
  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await parseBody(req);
    const name = (body.name || '').trim();
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    if (!name || !email || password.length < 6) {
      return sendJson(res, 400, { error: 'Name, valid email, and password (min 6 chars) are required.' });
    }
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return sendJson(res, 409, { error: 'An account with this email already exists.' });
    }
    const info = db.prepare(`
      INSERT INTO users (name, email, password_hash, role, phone, headline, location, skills, experience_years)
      VALUES (?, ?, ?, 'candidate', ?, ?, ?, ?, ?)
    `).run(
      name,
      email,
      hashPassword(password),
      body.phone || '',
      body.headline || 'Open to 5G & Tech Opportunities',
      body.location || '',
      body.skills || '',
      Number(body.experience_years) || 0
    );
    const newUser = db.prepare(`
      SELECT id, name, email, role, phone, headline, location, skills, experience_years, resume_json, created_at
      FROM users WHERE id = ?
    `).get(info.lastInsertRowid);
    const token = createToken({ id: newUser.id, email: newUser.email, role: newUser.role });
    return sendJson(res, 201, { token, user: newUser });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await parseBody(req);
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    const found = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!found || !verifyPassword(password, found.password_hash)) {
      return sendJson(res, 401, { error: 'Invalid email or password.' });
    }
    const token = createToken({ id: found.id, email: found.email, role: found.role });
    const safeUser = {
      id: found.id,
      name: found.name,
      email: found.email,
      role: found.role,
      phone: found.phone,
      headline: found.headline,
      location: found.location,
      skills: found.skills,
      experience_years: found.experience_years,
      resume_json: found.resume_json,
      created_at: found.created_at
    };
    return sendJson(res, 200, { token, user: safeUser });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    if (!user) return sendJson(res, 401, { error: 'Unauthorized' });
    const savedRows = db.prepare('SELECT job_id FROM saved_jobs WHERE user_id = ?').all(user.id);
    const applications = db.prepare(`
      SELECT a.*, j.title as job_title, j.company as job_company, j.location as job_location
      FROM applications a
      JOIN jobs j ON j.id = a.job_id
      WHERE a.user_id = ?
      ORDER BY a.id DESC
    `).all(user.id);
    return sendJson(res, 200, {
      user,
      savedJobIds: savedRows.map(r => r.job_id),
      applications
    });
  }

  if (pathname === '/api/candidate/profile' && method === 'PUT') {
    if (!user) return sendJson(res, 401, { error: 'Please log in first.' });
    const body = await parseBody(req);
    db.prepare(`
      UPDATE users
      SET name = ?, phone = ?, headline = ?, location = ?, skills = ?, experience_years = ?, resume_json = ?
      WHERE id = ?
    `).run(
      (body.name || user.name).trim(),
      body.phone ?? user.phone,
      body.headline ?? user.headline,
      body.location ?? user.location,
      body.skills ?? user.skills,
      Number(body.experience_years ?? user.experience_years) || 0,
      typeof body.resume_json === 'string' ? body.resume_json : (body.resume_json ? JSON.stringify(body.resume_json) : user.resume_json),
      user.id
    );
    const updated = db.prepare(`
      SELECT id, name, email, role, phone, headline, location, skills, experience_years, resume_json, created_at
      FROM users WHERE id = ?
    `).get(user.id);
    return sendJson(res, 200, { user: updated });
  }

  // --- PUBLIC JOBS ---
  if (pathname === '/api/jobs' && method === 'GET') {
    const q = (searchParams.get('q') || '').trim().toLowerCase();
    const category = (searchParams.get('category') || '').trim();
    const workMode = (searchParams.get('work_mode') || '').trim();

    let jobs = db.prepare("SELECT * FROM jobs WHERE status = 'Active' ORDER BY featured DESC, id DESC").all();
    if (q) {
      jobs = jobs.filter(j =>
        `${j.title} ${j.company} ${j.skills} ${j.location} ${j.category}`.toLowerCase().includes(q)
      );
    }
    if (category && category !== 'All') {
      jobs = jobs.filter(j => j.category === category);
    }
    if (workMode && workMode !== 'All') {
      jobs = jobs.filter(j => j.work_mode === workMode);
    }
    return sendJson(res, 200, { jobs });
  }

  const applyMatch = pathname.match(/^\/api\/jobs\/(\d+)\/apply$/);
  if (applyMatch && method === 'POST') {
    const jobId = Number(applyMatch[1]);
    const job = db.prepare("SELECT * FROM jobs WHERE id = ? AND status = 'Active'").get(jobId);
    if (!job) return sendJson(res, 404, { error: 'Job not found or no longer active.' });

    const body = await parseBody(req);
    const candidateName = (body.candidate_name || (user && user.name) || '').trim();
    const candidateEmail = (body.candidate_email || (user && user.email) || '').trim().toLowerCase();
    if (!candidateName || !candidateEmail) {
      return sendJson(res, 400, { error: 'Candidate name and email are required.' });
    }

    if (user) {
      const dup = db.prepare('SELECT id FROM applications WHERE job_id = ? AND user_id = ?').get(jobId, user.id);
      if (dup) return sendJson(res, 409, { error: 'You have already applied for this job.' });
    }

    const info = db.prepare(`
      INSERT INTO applications (job_id, user_id, candidate_name, candidate_email, phone, linkedin_url, cover_note, resume_summary, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Applied')
    `).run(
      jobId,
      user ? user.id : null,
      candidateName,
      candidateEmail,
      body.phone || (user && user.phone) || '',
      body.linkedin_url || '',
      body.cover_note || '',
      body.resume_summary || (user && user.headline) || ''
    );
    return sendJson(res, 201, { message: 'Application submitted successfully!', applicationId: info.lastInsertRowid });
  }

  const saveMatch = pathname.match(/^\/api\/jobs\/(\d+)\/save$/);
  if (saveMatch && method === 'POST') {
    if (!user) return sendJson(res, 401, { error: 'Please log in as a candidate to save jobs.' });
    const jobId = Number(saveMatch[1]);
    const existing = db.prepare('SELECT id FROM saved_jobs WHERE user_id = ? AND job_id = ?').get(user.id, jobId);
    if (existing) {
      db.prepare('DELETE FROM saved_jobs WHERE id = ?').run(existing.id);
      return sendJson(res, 200, { saved: false });
    }
    db.prepare('INSERT INTO saved_jobs (user_id, job_id) VALUES (?, ?)').run(user.id, jobId);
    return sendJson(res, 200, { saved: true });
  }

  // --- AI RESUME BUILDER ---
  if (pathname === '/api/ai-resume/analyze' && method === 'POST') {
    const body = await parseBody(req);
    const result = analyzeAndEnhanceResume(body);
    return sendJson(res, 200, result);
  }

  // --- SUCCESS STORIES ---
  if (pathname === '/api/success-stories' && method === 'GET') {
    const stories = db.prepare('SELECT * FROM success_stories ORDER BY featured DESC, id DESC').all();
    return sendJson(res, 200, { stories });
  }

  // --- FEEDBACK ---
  if (pathname === '/api/feedback' && method === 'GET') {
    const items = db.prepare('SELECT * FROM feedback WHERE approved = 1 ORDER BY id DESC').all();
    const stats = db.prepare('SELECT COUNT(*) as total, COALESCE(ROUND(AVG(rating), 1), 0) as avgRating FROM feedback WHERE approved = 1').get();
    return sendJson(res, 200, { feedback: items, stats });
  }

  if (pathname === '/api/feedback' && method === 'POST') {
    const body = await parseBody(req);
    const name = (body.name || '').trim();
    const comment = (body.comment || '').trim();
    const rating = Math.min(5, Math.max(1, Number(body.rating) || 5));
    if (!name || !comment) {
      return sendJson(res, 400, { error: 'Name and feedback comment are required.' });
    }
    const info = db.prepare(`
      INSERT INTO feedback (name, email, role_type, rating, service_used, comment, approved)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `).run(
      name,
      body.email || '',
      body.role_type || 'Candidate',
      rating,
      body.service_used || 'Recruitment Consultancy',
      comment
    );
    const item = db.prepare('SELECT * FROM feedback WHERE id = ?').get(info.lastInsertRowid);
    return sendJson(res, 201, { feedback: item, message: 'Thank you for your feedback!' });
  }

  // --- CONTACT ---
  if (pathname === '/api/contact' && method === 'POST') {
    const body = await parseBody(req);
    const name = (body.name || '').trim();
    const email = (body.email || '').trim();
    const subject = (body.subject || '').trim();
    const message = (body.message || '').trim();
    if (!name || !email || !subject || !message) {
      return sendJson(res, 400, { error: 'Name, email, subject, and message are required.' });
    }
    const info = db.prepare(`
      INSERT INTO contacts (name, email, phone, company, inquiry_type, subject, message, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'New')
    `).run(
      name,
      email,
      body.phone || '',
      body.company || '',
      body.inquiry_type || 'General',
      subject,
      message
    );
    return sendJson(res, 201, { id: info.lastInsertRowid, message: 'Your inquiry has been received. Our recruitment consultants will reach out shortly.' });
  }

  // --- WEBSITE REACH / VISITOR TRACKING ---
  if (pathname === '/api/track' && method === 'POST') {
    const body = await parseBody(req);
    const visitorId = (body.visitor_id || 'anon').slice(0, 80);
    const section = (body.section || 'home').slice(0, 60);
    const pagePath = (body.page_path || '/').slice(0, 120);
    const referrer = (body.referrer || 'Direct').slice(0, 120);
    const ua = req.headers['user-agent'] || '';
    const { deviceType, browser } = detectDeviceAndBrowser(ua);
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();

    db.prepare(`
      INSERT INTO visitor_logs (visitor_id, ip_address, page_path, section, referrer, user_agent, device_type, browser, user_email, user_name)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      visitorId,
      ip,
      pagePath,
      section,
      referrer,
      ua.slice(0, 200),
      deviceType,
      browser,
      user ? user.email : '',
      user ? user.name : (body.guest_name || 'Guest Visitor')
    );
    return sendJson(res, 200, { tracked: true });
  }

  // --- ADMIN FIRST-TIME MANUAL SETUP ---
  if (pathname === '/api/admin/setup-status' && method === 'GET') {
    const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
    return sendJson(res, 200, { hasAdmin: Boolean(existingAdmin) });
  }

  if (pathname === '/api/admin/setup' && method === 'POST') {
    const existingAdmin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
    if (existingAdmin) {
      return sendJson(res, 403, { error: 'An administrator account already exists. Please sign in.' });
    }
    const body = await parseBody(req);
    const name = (body.name || '').trim();
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';
    if (!name || !email || password.length < 6) {
      return sendJson(res, 400, { error: 'Name, valid email, and password (min 6 chars) are required.' });
    }
    const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existingEmail) {
      return sendJson(res, 409, { error: 'This email is already registered.' });
    }
    const info = db.prepare(`
      INSERT INTO users (name, email, password_hash, role, phone, headline, location)
      VALUES (?, ?, ?, 'admin', ?, 'Administrator - 5G Recruitment Agency', ?)
    `).run(name, email, hashPassword(password), (body.phone || '').trim(), (body.location || '').trim());

    db.prepare(`
      UPDATE report_settings SET admin_email = ?, updated_at = datetime('now')
      WHERE id = 1 AND admin_email = 'admin@5grecruitment.com'
    `).run(email);

    const adminUser = db.prepare(`
      SELECT id, name, email, role, phone, headline, location, created_at
      FROM users WHERE id = ?
    `).get(info.lastInsertRowid);
    const token = createToken({ id: adminUser.id, email: adminUser.email, role: adminUser.role });
    return sendJson(res, 201, { token, user: adminUser });
  }

  // ==========================================================
  // ADMIN-ONLY ENDPOINTS (Separate Admin Portal)
  // ==========================================================
  if (pathname.startsWith('/api/admin/')) {
    if (!user || user.role !== 'admin') {
      return sendJson(res, 403, { error: 'Admin access required. Please sign in with an administrator account.' });
    }

    if (pathname === '/api/admin/admins' && method === 'GET') {
      const admins = db.prepare(`
        SELECT id, name, email, phone, location, created_at
        FROM users WHERE role = 'admin' ORDER BY id ASC
      `).all();
      return sendJson(res, 200, { admins });
    }

    if (pathname === '/api/admin/admins' && method === 'POST') {
      const body = await parseBody(req);
      const name = (body.name || '').trim();
      const email = (body.email || '').trim().toLowerCase();
      const password = body.password || '';
      if (!name || !email || password.length < 6) {
        return sendJson(res, 400, { error: 'Name, valid email, and password (min 6 chars) are required.' });
      }
      const dup = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
      if (dup) {
        return sendJson(res, 409, { error: 'An account with this email already exists.' });
      }
      const info = db.prepare(`
        INSERT INTO users (name, email, password_hash, role, phone, headline, location)
        VALUES (?, ?, ?, 'admin', ?, 'Administrator - 5G Recruitment Agency', ?)
      `).run(name, email, hashPassword(password), (body.phone || '').trim(), (body.location || '').trim());
      const created = db.prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?').get(info.lastInsertRowid);
      return sendJson(res, 201, { admin: created });
    }

    const adminUserMatch = pathname.match(/^\/api\/admin\/admins\/(\d+)$/);
    if (adminUserMatch && method === 'PUT') {
      const targetId = Number(adminUserMatch[1]);
      const existing = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'admin'").get(targetId);
      if (!existing) return sendJson(res, 404, { error: 'Administrator account not found.' });
      const body = await parseBody(req);
      const name = (body.name ?? existing.name).trim();
      const email = (body.email ?? existing.email).trim().toLowerCase();
      if (!name || !email) {
        return sendJson(res, 400, { error: 'Name and valid email are required.' });
      }
      const emailOwner = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(email, targetId);
      if (emailOwner) {
        return sendJson(res, 409, { error: 'Another account already uses this email.' });
      }
      let nextHash = existing.password_hash;
      if (body.password && String(body.password).length > 0) {
        if (String(body.password).length < 6) {
          return sendJson(res, 400, { error: 'New password must be at least 6 characters.' });
        }
        nextHash = hashPassword(String(body.password));
      }
      db.prepare(`
        UPDATE users SET name = ?, email = ?, password_hash = ? WHERE id = ? AND role = 'admin'
      `).run(name, email, nextHash, targetId);
      const updated = db.prepare('SELECT id, name, email, role, created_at FROM users WHERE id = ?').get(targetId);
      return sendJson(res, 200, { admin: updated });
    }

    if (adminUserMatch && method === 'DELETE') {
      const targetId = Number(adminUserMatch[1]);
      if (targetId === user.id) {
        return sendJson(res, 400, { error: 'You cannot delete the currently signed-in admin account.' });
      }
      const adminCount = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'admin'").get().cnt;
      if (adminCount <= 1) {
        return sendJson(res, 400, { error: 'Cannot delete the last remaining administrator account.' });
      }
      db.prepare("DELETE FROM users WHERE id = ? AND role = 'admin'").run(targetId);
      return sendJson(res, 200, { deleted: true });
    }

    if (pathname === '/api/admin/overview' && method === 'GET') {
      const month = searchParams.get('month') || getCurrentMonthKey();
      const summary = buildMonthlySummary(month);
      const totalAllTimeVisits = db.prepare('SELECT COUNT(*) as cnt FROM visitor_logs').get().cnt;
      const totalCandidates = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'candidate'").get().cnt;
      const totalJobs = db.prepare('SELECT COUNT(*) as cnt FROM jobs').get().cnt;
      const newContactsCount = db.prepare("SELECT COUNT(*) as cnt FROM contacts WHERE status = 'New'").get().cnt;
      return sendJson(res, 200, {
        summary,
        allTime: {
          totalVisits: totalAllTimeVisits,
          totalCandidates,
          totalJobs,
          newContactsCount
        }
      });
    }

    if (pathname === '/api/admin/visitors' && method === 'GET') {
      const visitors = db.prepare('SELECT * FROM visitor_logs ORDER BY id DESC LIMIT 100').all();
      const bySection = db.prepare(`
        SELECT section, COUNT(*) as visits, COUNT(DISTINCT visitor_id) as unique_visitors
        FROM visitor_logs GROUP BY section ORDER BY visits DESC
      `).all();
      const byDevice = db.prepare(`
        SELECT device_type, COUNT(*) as count FROM visitor_logs GROUP BY device_type
      `).all();
      const registeredCandidates = db.prepare(`
        SELECT id, name, email, phone, headline, location, experience_years, created_at
        FROM users WHERE role = 'candidate' ORDER BY id DESC
      `).all();
      return sendJson(res, 200, { visitors, bySection, byDevice, registeredCandidates });
    }

    // Admin Jobs CRUD
    if (pathname === '/api/admin/jobs' && method === 'GET') {
      const jobs = db.prepare(`
        SELECT j.*, (SELECT COUNT(*) FROM applications a WHERE a.job_id = j.id) as applicant_count
        FROM jobs j
        ORDER BY j.id DESC
      `).all();
      return sendJson(res, 200, { jobs });
    }

    if (pathname === '/api/admin/jobs' && method === 'POST') {
      const body = await parseBody(req);
      const required = ['title', 'company', 'category', 'location', 'salary_range', 'experience_level', 'skills', 'description', 'responsibilities'];
      for (const field of required) {
        if (!body[field] || !String(body[field]).trim()) {
          return sendJson(res, 400, { error: `Field "${field}" is required.` });
        }
      }
      const info = db.prepare(`
        INSERT INTO jobs (title, company, category, location, work_mode, employment_type, salary_range, experience_level, skills, description, responsibilities, status, featured)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        body.title.trim(),
        body.company.trim(),
        body.category.trim(),
        body.location.trim(),
        body.work_mode || 'Hybrid',
        body.employment_type || 'Full-time',
        body.salary_range.trim(),
        body.experience_level.trim(),
        body.skills.trim(),
        body.description.trim(),
        body.responsibilities.trim(),
        body.status || 'Active',
        body.featured ? 1 : 0
      );
      const created = db.prepare('SELECT * FROM jobs WHERE id = ?').get(info.lastInsertRowid);
      return sendJson(res, 201, { job: created });
    }

    const adminJobMatch = pathname.match(/^\/api\/admin\/jobs\/(\d+)$/);
    if (adminJobMatch && method === 'PUT') {
      const jobId = Number(adminJobMatch[1]);
      const existing = db.prepare('SELECT * FROM jobs WHERE id = ?').get(jobId);
      if (!existing) return sendJson(res, 404, { error: 'Job not found' });
      const body = await parseBody(req);
      db.prepare(`
        UPDATE jobs
        SET title = ?, company = ?, category = ?, location = ?, work_mode = ?, employment_type = ?,
            salary_range = ?, experience_level = ?, skills = ?, description = ?, responsibilities = ?,
            status = ?, featured = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(
        (body.title ?? existing.title).trim(),
        (body.company ?? existing.company).trim(),
        (body.category ?? existing.category).trim(),
        (body.location ?? existing.location).trim(),
        body.work_mode ?? existing.work_mode,
        body.employment_type ?? existing.employment_type,
        (body.salary_range ?? existing.salary_range).trim(),
        (body.experience_level ?? existing.experience_level).trim(),
        (body.skills ?? existing.skills).trim(),
        (body.description ?? existing.description).trim(),
        (body.responsibilities ?? existing.responsibilities).trim(),
        body.status ?? existing.status,
        body.featured !== undefined ? (body.featured ? 1 : 0) : existing.featured,
        jobId
      );
      const updated = db.prepare('SELECT * FROM jobs WHERE id = ?').get(jobId);
      return sendJson(res, 200, { job: updated });
    }

    if (adminJobMatch && method === 'DELETE') {
      const jobId = Number(adminJobMatch[1]);
      db.prepare('DELETE FROM jobs WHERE id = ?').run(jobId);
      return sendJson(res, 200, { deleted: true });
    }

    // Admin Applications
    if (pathname === '/api/admin/applications' && method === 'GET') {
      const applications = db.prepare(`
        SELECT a.*, j.title as job_title, j.company as job_company
        FROM applications a
        JOIN jobs j ON j.id = a.job_id
        ORDER BY a.id DESC
      `).all();
      return sendJson(res, 200, { applications });
    }

    const adminAppMatch = pathname.match(/^\/api\/admin\/applications\/(\d+)$/);
    if (adminAppMatch && method === 'PATCH') {
      const appId = Number(adminAppMatch[1]);
      const body = await parseBody(req);
      const allowed = ['Applied', 'Shortlisted', 'Interview', 'Hired', 'Rejected'];
      if (!allowed.includes(body.status)) {
        return sendJson(res, 400, { error: 'Invalid application status' });
      }
      db.prepare('UPDATE applications SET status = ? WHERE id = ?').run(body.status, appId);
      return sendJson(res, 200, { updated: true });
    }

    // Admin Contacts
    if (pathname === '/api/admin/contacts' && method === 'GET') {
      const contacts = db.prepare('SELECT * FROM contacts ORDER BY id DESC').all();
      return sendJson(res, 200, { contacts });
    }

    const adminContactMatch = pathname.match(/^\/api\/admin\/contacts\/(\d+)$/);
    if (adminContactMatch && method === 'PATCH') {
      const id = Number(adminContactMatch[1]);
      const body = await parseBody(req);
      db.prepare('UPDATE contacts SET status = ? WHERE id = ?').run(body.status || 'Reviewed', id);
      return sendJson(res, 200, { updated: true });
    }

    // Admin Feedback & Success Stories
    if (pathname === '/api/admin/feedback' && method === 'GET') {
      const feedback = db.prepare('SELECT * FROM feedback ORDER BY id DESC').all();
      return sendJson(res, 200, { feedback });
    }

    if (pathname === '/api/admin/feedback' && method === 'POST') {
      const body = await parseBody(req);
      const name = (body.name || '').trim();
      const comment = (body.comment || '').trim();
      const rating = Math.min(5, Math.max(1, Number(body.rating) || 5));
      if (!name || !comment) {
        return sendJson(res, 400, { error: 'Author name and feedback comment are required.' });
      }
      const info = db.prepare(`
        INSERT INTO feedback (name, email, role_type, rating, service_used, comment, approved)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        name,
        (body.email || '').trim(),
        body.role_type || 'Candidate',
        rating,
        body.service_used || 'Recruitment Consultancy',
        comment,
        body.approved !== undefined ? (body.approved ? 1 : 0) : 1
      );
      const created = db.prepare('SELECT * FROM feedback WHERE id = ?').get(info.lastInsertRowid);
      return sendJson(res, 201, { feedback: created });
    }

    const adminFbMatch = pathname.match(/^\/api\/admin\/feedback\/(\d+)$/);
    if (adminFbMatch && method === 'PUT') {
      const id = Number(adminFbMatch[1]);
      const existing = db.prepare('SELECT * FROM feedback WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: 'Feedback not found' });
      const body = await parseBody(req);
      const name = (body.name ?? existing.name).trim();
      const comment = (body.comment ?? existing.comment).trim();
      if (!name || !comment) {
        return sendJson(res, 400, { error: 'Author name and feedback comment are required.' });
      }
      const rating = Math.min(5, Math.max(1, Number(body.rating ?? existing.rating) || 5));
      db.prepare(`
        UPDATE feedback
        SET name = ?, email = ?, role_type = ?, rating = ?, service_used = ?, comment = ?, approved = ?
        WHERE id = ?
      `).run(
        name,
        (body.email ?? existing.email).trim(),
        body.role_type ?? existing.role_type,
        rating,
        body.service_used ?? existing.service_used,
        comment,
        body.approved !== undefined ? (body.approved ? 1 : 0) : existing.approved,
        id
      );
      const updated = db.prepare('SELECT * FROM feedback WHERE id = ?').get(id);
      return sendJson(res, 200, { feedback: updated });
    }

    if (adminFbMatch && method === 'PATCH') {
      const id = Number(adminFbMatch[1]);
      const body = await parseBody(req);
      db.prepare('UPDATE feedback SET approved = ? WHERE id = ?').run(body.approved ? 1 : 0, id);
      return sendJson(res, 200, { updated: true });
    }

    if (adminFbMatch && method === 'DELETE') {
      const id = Number(adminFbMatch[1]);
      db.prepare('DELETE FROM feedback WHERE id = ?').run(id);
      return sendJson(res, 200, { deleted: true });
    }

    if (pathname === '/api/admin/success-stories' && method === 'GET') {
      const stories = db.prepare('SELECT * FROM success_stories ORDER BY featured DESC, id DESC').all();
      return sendJson(res, 200, { stories });
    }

    if (pathname === '/api/admin/success-stories' && method === 'POST') {
      const body = await parseBody(req);
      if (!body.candidate_name || !body.role_placed || !body.company_placed || !body.quote) {
        return sendJson(res, 400, { error: 'Candidate name, role, company, and quote are required.' });
      }
      const info = db.prepare(`
        INSERT INTO success_stories (candidate_name, role_placed, company_placed, package_hike, time_to_hire, quote, category, featured)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        body.candidate_name.trim(),
        body.role_placed.trim(),
        body.company_placed.trim(),
        (body.package_hike || '').trim(),
        (body.time_to_hire || '').trim(),
        body.quote.trim(),
        (body.category || '5G & Telecom').trim(),
        body.featured !== undefined ? (body.featured ? 1 : 0) : 1
      );
      const story = db.prepare('SELECT * FROM success_stories WHERE id = ?').get(info.lastInsertRowid);
      return sendJson(res, 201, { story });
    }

    const adminStoryMatch = pathname.match(/^\/api\/admin\/success-stories\/(\d+)$/);
    if (adminStoryMatch && method === 'PUT') {
      const id = Number(adminStoryMatch[1]);
      const existing = db.prepare('SELECT * FROM success_stories WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: 'Success story not found' });
      const body = await parseBody(req);
      const candidateName = (body.candidate_name ?? existing.candidate_name).trim();
      const rolePlaced = (body.role_placed ?? existing.role_placed).trim();
      const companyPlaced = (body.company_placed ?? existing.company_placed).trim();
      const quote = (body.quote ?? existing.quote).trim();
      if (!candidateName || !rolePlaced || !companyPlaced || !quote) {
        return sendJson(res, 400, { error: 'Candidate name, role, company, and quote are required.' });
      }
      db.prepare(`
        UPDATE success_stories
        SET candidate_name = ?, role_placed = ?, company_placed = ?, package_hike = ?, time_to_hire = ?, quote = ?, category = ?, featured = ?
        WHERE id = ?
      `).run(
        candidateName,
        rolePlaced,
        companyPlaced,
        (body.package_hike ?? existing.package_hike).trim(),
        (body.time_to_hire ?? existing.time_to_hire).trim(),
        quote,
        (body.category ?? existing.category).trim(),
        body.featured !== undefined ? (body.featured ? 1 : 0) : existing.featured,
        id
      );
      const updated = db.prepare('SELECT * FROM success_stories WHERE id = ?').get(id);
      return sendJson(res, 200, { story: updated });
    }

    if (adminStoryMatch && method === 'DELETE') {
      const id = Number(adminStoryMatch[1]);
      db.prepare('DELETE FROM success_stories WHERE id = ?').run(id);
      return sendJson(res, 200, { deleted: true });
    }

    // Monthly Reports
    if (pathname === '/api/admin/reports' && method === 'GET') {
      const month = searchParams.get('month') || getCurrentMonthKey();
      const preview = buildMonthlySummary(month);
      const settings = db.prepare('SELECT id, admin_email, auto_send_enabled, send_day_of_month, smtp_host, smtp_port, smtp_user, last_sent_month FROM report_settings WHERE id = 1').get();
      const history = db.prepare('SELECT id, report_month, recipient_email, delivery_status, delivery_note, file_path, created_at FROM monthly_reports ORDER BY id DESC LIMIT 24').all();
      return sendJson(res, 200, { preview, settings, history });
    }

    if (pathname === '/api/admin/reports/settings' && method === 'PUT') {
      const body = await parseBody(req);
      const current = db.prepare('SELECT * FROM report_settings WHERE id = 1').get();
      db.prepare(`
        UPDATE report_settings
        SET admin_email = ?, auto_send_enabled = ?, send_day_of_month = ?, smtp_host = ?, smtp_port = ?, smtp_user = ?, smtp_pass = ?, updated_at = datetime('now')
        WHERE id = 1
      `).run(
        (body.admin_email || current.admin_email).trim(),
        body.auto_send_enabled ? 1 : 0,
        Math.min(28, Math.max(1, Number(body.send_day_of_month) || 1)),
        (body.smtp_host ?? current.smtp_host).trim(),
        Number(body.smtp_port ?? current.smtp_port) || 587,
        (body.smtp_user ?? current.smtp_user).trim(),
        body.smtp_pass ? body.smtp_pass : current.smtp_pass
      );
      const updated = db.prepare('SELECT id, admin_email, auto_send_enabled, send_day_of_month, smtp_host, smtp_port, smtp_user, last_sent_month FROM report_settings WHERE id = 1').get();
      return sendJson(res, 200, { settings: updated });
    }

    if (pathname === '/api/admin/reports/send' && method === 'POST') {
      const body = await parseBody(req);
      const month = body.month || getCurrentMonthKey();
      const recipient = (body.recipient_email || '').trim();
      const report = await generateAndDispatchMonthlyReport(month, recipient);
      return sendJson(res, 201, { report });
    }

    if (pathname === '/api/admin/reports/preview' && method === 'GET') {
      const month = searchParams.get('month') || getCurrentMonthKey();
      const html = renderReportHtml(buildMonthlySummary(month));
      return sendHtml(res, 200, html);
    }

    if (pathname === '/api/admin/reports/export-csv' && method === 'GET') {
      const month = searchParams.get('month') || getCurrentMonthKey();
      const summary = buildMonthlySummary(month);
      const m = summary.metrics;
      const lines = [
        'Section,Metric,Value',
        `Overview,Reporting Month,${summary.month}`,
        `Overview,Total Visits,${m.totalVisits}`,
        `Overview,Unique Visitors,${m.uniqueVisitors}`,
        `Overview,New Candidates,${m.newCandidates}`,
        `Overview,Job Applications,${m.totalApplications}`,
        `Overview,Placements (Hired),${m.hiredCount}`,
        `Overview,Contact Leads,${m.totalContacts}`,
        `Overview,Active Jobs,${m.activeJobs}`,
        `Overview,Average Feedback Rating,${m.averageRating}`,
        '',
        'Contact Leads,Name,Email,Company,Type,Subject',
        ...summary.recentLeads.map(l =>
          `Lead,"${(l.name || '').replace(/"/g, '""')}","${(l.email || '').replace(/"/g, '""')}","${(l.company || '').replace(/"/g, '""')}","${(l.inquiry_type || '').replace(/"/g, '""')}","${(l.subject || '').replace(/"/g, '""')}"`
        )
      ];
      const csv = lines.join('\r\n');
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="5g-recruitment-report-${month}.csv"`,
        'Content-Length': Buffer.byteLength(csv)
      });
      return res.end(csv);
    }
  }

  return sendJson(res, 404, { error: `Route ${method} ${pathname} not found` });
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const { pathname } = urlObj;

    if (pathname.startsWith('/api/')) {
      return await handleApi(req, res, urlObj);
    }

    if (pathname === '/admin' || pathname === '/admin/') {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'admin.html'));
    }

    if (pathname.startsWith('/reports/')) {
      const safeName = path.basename(pathname);
      return serveStaticFile(res, path.join(reportsDir, safeName));
    }

    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const target = path.join(PUBLIC_DIR, relPath);
    if (fs.existsSync(target) && !fs.statSync(target).isDirectory()) {
      return serveStaticFile(res, target);
    }

    // Fallback to index.html for clean SPA routes
    return serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
  } catch (err) {
    console.error('Server error:', err);
    return sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
});

server.listen(PORT, () => {
  console.log(`5G Recruitment Agency server running at http://localhost:${PORT}`);
  console.log(`Admin Portal available separately at http://localhost:${PORT}/admin`);
  startMonthlyReportScheduler();
});
