const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const tls = require('node:tls');
const db = require('./db');

const reportsDir = path.join(__dirname, 'reports');
if (!fs.existsSync(reportsDir)) {
  fs.mkdirSync(reportsDir, { recursive: true });
}

function getCurrentMonthKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function buildMonthlySummary(monthKey = getCurrentMonthKey()) {
  const likePattern = `${monthKey}%`;

  const totalVisits = db.prepare(
    "SELECT COUNT(*) as cnt FROM visitor_logs WHERE created_at LIKE ?"
  ).get(likePattern).cnt;

  const uniqueVisitors = db.prepare(
    "SELECT COUNT(DISTINCT visitor_id) as cnt FROM visitor_logs WHERE created_at LIKE ?"
  ).get(likePattern).cnt;

  const newCandidates = db.prepare(
    "SELECT COUNT(*) as cnt FROM users WHERE role = 'candidate' AND created_at LIKE ?"
  ).get(likePattern).cnt;

  const totalApplications = db.prepare(
    "SELECT COUNT(*) as cnt FROM applications WHERE created_at LIKE ?"
  ).get(likePattern).cnt;

  const hiredCount = db.prepare(
    "SELECT COUNT(*) as cnt FROM applications WHERE status = 'Hired' AND created_at LIKE ?"
  ).get(likePattern).cnt;

  const totalContacts = db.prepare(
    "SELECT COUNT(*) as cnt FROM contacts WHERE created_at LIKE ?"
  ).get(likePattern).cnt;

  const activeJobs = db.prepare(
    "SELECT COUNT(*) as cnt FROM jobs WHERE status = 'Active'"
  ).get().cnt;

  const feedbackAgg = db.prepare(
    "SELECT COUNT(*) as cnt, COALESCE(ROUND(AVG(rating), 2), 0) as avgRating FROM feedback WHERE created_at LIKE ?"
  ).get(likePattern);

  const topSections = db.prepare(`
    SELECT section, COUNT(*) as hits
    FROM visitor_logs
    WHERE created_at LIKE ?
    GROUP BY section
    ORDER BY hits DESC
    LIMIT 6
  `).all(likePattern);

  const topReferrers = db.prepare(`
    SELECT referrer, COUNT(*) as hits
    FROM visitor_logs
    WHERE created_at LIKE ?
    GROUP BY referrer
    ORDER BY hits DESC
    LIMIT 5
  `).all(likePattern);

  const topJobs = db.prepare(`
    SELECT j.title, j.company, COUNT(a.id) as applicants
    FROM jobs j
    LEFT JOIN applications a ON a.job_id = j.id AND a.created_at LIKE ?
    GROUP BY j.id
    ORDER BY applicants DESC, j.id ASC
    LIMIT 5
  `).all(likePattern);

  const recentLeads = db.prepare(`
    SELECT name, email, company, inquiry_type, subject, created_at
    FROM contacts
    WHERE created_at LIKE ?
    ORDER BY id DESC
    LIMIT 10
  `).all(likePattern);

  const recentVisitors = db.prepare(`
    SELECT visitor_id, user_name, user_email, section, referrer, device_type, ip_address, created_at
    FROM visitor_logs
    WHERE created_at LIKE ?
    ORDER BY id DESC
    LIMIT 15
  `).all(likePattern);

  const applicationBreakdown = db.prepare(`
    SELECT status, COUNT(*) as cnt
    FROM applications
    WHERE created_at LIKE ?
    GROUP BY status
  `).all(likePattern);

  return {
    month: monthKey,
    generatedAt: new Date().toISOString(),
    metrics: {
      totalVisits,
      uniqueVisitors,
      newCandidates,
      totalApplications,
      hiredCount,
      totalContacts,
      activeJobs,
      feedbackCount: feedbackAgg.cnt,
      averageRating: feedbackAgg.avgRating
    },
    topSections,
    topReferrers,
    topJobs,
    applicationBreakdown,
    recentLeads,
    recentVisitors
  };
}

function renderReportHtml(summary) {
  const m = summary.metrics;
  const leadRows = summary.recentLeads.length
    ? summary.recentLeads.map(l => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(l.name)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(l.email)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(l.company || '-')}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(l.inquiry_type)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(l.subject)}</td>
      </tr>`).join('')
    : `<tr><td colspan="5" style="padding:12px;color:#64748b;">No contact inquiries recorded for this month.</td></tr>`;

  const jobRows = summary.topJobs.map(j => `
    <tr>
      <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(j.title)}</td>
      <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(j.company)}</td>
      <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-weight:600;">${j.applicants}</td>
    </tr>`).join('');

  const sectionRows = summary.topSections.map(s => `
    <li><strong>${escapeHtml(s.section)}</strong>: ${s.hits} views</li>
  `).join('') || '<li>No traffic data yet</li>';

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>5G Recruitment Agency - Monthly Executive Report (${escapeHtml(summary.month)})</title>
</head>
<body style="font-family:Segoe UI,Arial,sans-serif;background:#f1f5f9;margin:0;padding:24px;color:#0f172a;">
  <div style="max-width:780px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 20px rgba(15,23,42,0.08);">
    <div style="background:linear-gradient(135deg,#0f172a,#0e7490);color:#ffffff;padding:28px 32px;">
      <div style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:#67e8f9;font-weight:700;">5G Recruitment Agency</div>
      <h1 style="margin:6px 0 4px;font-size:24px;">Monthly Recruitment & Website Reach Report</h1>
      <p style="margin:0;color:#cbd5e1;font-size:14px;">Reporting Period: <strong>${escapeHtml(summary.month)}</strong> • Generated ${escapeHtml(summary.generatedAt)}</p>
    </div>
    <div style="padding:28px 32px;">
      <h2 style="font-size:16px;margin:0 0 14px;color:#0f172a;">Key Performance Snapshot</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
        <tr>
          <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;width:25%;"><div style="font-size:12px;color:#64748b;">Website Visits</div><div style="font-size:22px;font-weight:700;color:#0284c7;">${m.totalVisits}</div></td>
          <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;width:25%;"><div style="font-size:12px;color:#64748b;">Unique Visitors</div><div style="font-size:22px;font-weight:700;color:#0f172a;">${m.uniqueVisitors}</div></td>
          <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;width:25%;"><div style="font-size:12px;color:#64748b;">Job Applications</div><div style="font-size:22px;font-weight:700;color:#059669;">${m.totalApplications}</div></td>
          <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;width:25%;"><div style="font-size:12px;color:#64748b;">Contact Leads</div><div style="font-size:22px;font-weight:700;color:#7c3aed;">${m.totalContacts}</div></td>
        </tr>
        <tr>
          <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;"><div style="font-size:12px;color:#64748b;">New Candidates</div><div style="font-size:20px;font-weight:700;">${m.newCandidates}</div></td>
          <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;"><div style="font-size:12px;color:#64748b;">Placements (Hired)</div><div style="font-size:20px;font-weight:700;color:#059669;">${m.hiredCount}</div></td>
          <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;"><div style="font-size:12px;color:#64748b;">Active Job Openings</div><div style="font-size:20px;font-weight:700;">${m.activeJobs}</div></td>
          <td style="padding:12px;background:#f8fafc;border:1px solid #e2e8f0;"><div style="font-size:12px;color:#64748b;">Feedback Rating</div><div style="font-size:20px;font-weight:700;">${m.averageRating} / 5 (${m.feedbackCount})</div></td>
        </tr>
      </table>

      <h2 style="font-size:16px;margin:0 0 10px;">Top Reached Website Sections</h2>
      <ul style="margin:0 0 24px;padding-left:20px;color:#334155;">${sectionRows}</ul>

      <h2 style="font-size:16px;margin:0 0 10px;">Top Jobs by Candidate Interest</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;font-size:14px;">
        <thead>
          <tr style="background:#f8fafc;text-align:left;">
            <th style="padding:8px;border-bottom:2px solid #cbd5e1;">Role</th>
            <th style="padding:8px;border-bottom:2px solid #cbd5e1;">Company</th>
            <th style="padding:8px;border-bottom:2px solid #cbd5e1;">Applicants</th>
          </tr>
        </thead>
        <tbody>${jobRows}</tbody>
      </table>

      <h2 style="font-size:16px;margin:0 0 10px;">Who Reached Out (Contact Inquiries)</h2>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f8fafc;text-align:left;">
            <th style="padding:8px;border-bottom:2px solid #cbd5e1;">Name</th>
            <th style="padding:8px;border-bottom:2px solid #cbd5e1;">Email</th>
            <th style="padding:8px;border-bottom:2px solid #cbd5e1;">Company</th>
            <th style="padding:8px;border-bottom:2px solid #cbd5e1;">Type</th>
            <th style="padding:8px;border-bottom:2px solid #cbd5e1;">Subject</th>
          </tr>
        </thead>
        <tbody>${leadRows}</tbody>
      </table>
    </div>
  </div>
</body>
</html>`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Lightweight zero-dependency SMTP sender supporting STARTTLS (587) or TLS (465)
function sendSmtpEmail({ host, port, user, pass, to, subject, html }) {
  return new Promise((resolve, reject) => {
    const portNum = Number(port) || 587;
    const useDirectTls = portNum === 465;

    let socket = useDirectTls
      ? tls.connect({ host, port: portNum, servername: host })
      : net.createConnection({ host, port: portNum });

    socket.setTimeout(12000);
    let buffer = '';
    let step = 0;

    const sendLine = (line) => {
      socket.write(`${line}\r\n`);
    };

    const handleLine = (code) => {
      if (step === 0 && code === '220') {
        step = 1;
        sendLine(`EHLO 5grecruitment.local`);
      } else if (step === 1 && code === '250') {
        if (!useDirectTls && portNum === 587) {
          step = 2;
          sendLine('STARTTLS');
        } else {
          step = 3;
          sendLine('AUTH LOGIN');
        }
      } else if (step === 2 && code === '220') {
        const tlsSocket = tls.connect({ socket, servername: host });
        socket = tlsSocket;
        attachListeners(socket);
        step = 2.5;
        sendLine(`EHLO 5grecruitment.local`);
      } else if (step === 2.5 && code === '250') {
        step = 3;
        sendLine('AUTH LOGIN');
      } else if (step === 3 && code === '334') {
        step = 4;
        sendLine(Buffer.from(user).toString('base64'));
      } else if (step === 4 && code === '334') {
        step = 5;
        sendLine(Buffer.from(pass).toString('base64'));
      } else if (step === 5 && code === '235') {
        step = 6;
        sendLine(`MAIL FROM:<${user}>`);
      } else if (step === 6 && code === '250') {
        step = 7;
        sendLine(`RCPT TO:<${to}>`);
      } else if (step === 7 && (code === '250' || code === '251')) {
        step = 8;
        sendLine('DATA');
      } else if (step === 8 && code === '354') {
        step = 9;
        const rawEmail = [
          `From: "5G Recruitment Agency" <${user}>`,
          `To: <${to}>`,
          `Subject: ${subject}`,
          `MIME-Version: 1.0`,
          `Content-Type: text/html; charset=UTF-8`,
          ``,
          html,
          `.`
        ].join('\r\n');
        socket.write(`${rawEmail}\r\n`);
      } else if (step === 9 && code === '250') {
        step = 10;
        sendLine('QUIT');
        socket.end();
        resolve({ sent: true });
      } else if (Number(code) >= 400) {
        socket.destroy();
        reject(new Error(`SMTP error ${code} at step ${step}`));
      }
    };

    const attachListeners = (sock) => {
      sock.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (/^\d{3}\s/.test(line)) {
            handleLine(line.slice(0, 3));
          }
        }
      });
      sock.on('error', (err) => reject(err));
      sock.on('timeout', () => {
        sock.destroy();
        reject(new Error('SMTP connection timed out'));
      });
    };

    attachListeners(socket);
  });
}

async function generateAndDispatchMonthlyReport(monthKey = getCurrentMonthKey(), overrideRecipient = '') {
  const settings = db.prepare('SELECT * FROM report_settings WHERE id = 1').get();
  const recipient = overrideRecipient || settings.admin_email || 'admin@5grecruitment.com';
  const summary = buildMonthlySummary(monthKey);
  const html = renderReportHtml(summary);

  const fileName = `monthly-report-${monthKey}-${Date.now()}.html`;
  const filePath = path.join(reportsDir, fileName);
  fs.writeFileSync(filePath, html, 'utf8');

  let deliveryStatus = 'Generated & Archived (Ready for SMTP)';
  let deliveryNote = 'HTML executive report archived locally. Add SMTP credentials in Monthly Report Settings to dispatch live emails.';

  const smtpHost = settings.smtp_host || process.env.SMTP_HOST || '';
  const smtpPort = settings.smtp_port || process.env.SMTP_PORT || 587;
  const smtpUser = settings.smtp_user || process.env.SMTP_USER || '';
  const smtpPass = settings.smtp_pass || process.env.SMTP_PASS || '';

  if (smtpHost && smtpUser && smtpPass) {
    try {
      await sendSmtpEmail({
        host: smtpHost,
        port: smtpPort,
        user: smtpUser,
        pass: smtpPass,
        to: recipient,
        subject: `5G Recruitment Agency — Monthly Report (${monthKey})`,
        html
      });
      deliveryStatus = 'Sent via SMTP';
      deliveryNote = `Email successfully dispatched to ${recipient} via ${smtpHost}.`;
    } catch (err) {
      deliveryStatus = 'Archived (SMTP Dispatch Failed)';
      deliveryNote = `Archived locally, but SMTP send failed: ${err.message}`;
    }
  }

  const info = db.prepare(`
    INSERT INTO monthly_reports (report_month, recipient_email, delivery_status, delivery_note, summary_json, file_path)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    monthKey,
    recipient,
    deliveryStatus,
    deliveryNote,
    JSON.stringify(summary),
    fileName
  );

  db.prepare(`
    UPDATE report_settings SET last_sent_month = ?, updated_at = datetime('now') WHERE id = 1
  `).run(monthKey);

  return {
    id: info.lastInsertRowid,
    report_month: monthKey,
    recipient_email: recipient,
    delivery_status: deliveryStatus,
    delivery_note: deliveryNote,
    file_path: fileName,
    summary
  };
}

function startMonthlyReportScheduler() {
  const checkAndRun = async () => {
    try {
      const settings = db.prepare('SELECT * FROM report_settings WHERE id = 1').get();
      if (!settings || !settings.auto_send_enabled) return;
      const now = new Date();
      const currentMonth = getCurrentMonthKey();
      if (now.getDate() >= (settings.send_day_of_month || 1) && settings.last_sent_month !== currentMonth) {
        await generateAndDispatchMonthlyReport(currentMonth);
      }
    } catch (err) {
      console.error('Monthly scheduler error:', err.message);
    }
  };

  // Run a check 5s after startup and then every 6 hours
  setTimeout(checkAndRun, 5000);
  setInterval(checkAndRun, 6 * 60 * 60 * 1000);
}

module.exports = {
  getCurrentMonthKey,
  buildMonthlySummary,
  renderReportHtml,
  generateAndDispatchMonthlyReport,
  startMonthlyReportScheduler,
  reportsDir
};
