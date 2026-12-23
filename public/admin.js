const adminState = {
  token: localStorage.getItem('admin_token') || '',
  user: null,
  jobs: [],
  feedback: [],
  stories: [],
  admins: [],
  activeTab: 'overview'
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(window.__admToast);
  window.__admToast = setTimeout(() => el.classList.remove('show'), 3600);
}

async function adminApi(url, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (adminState.token) {
    headers.Authorization = `Bearer ${adminState.token}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Admin request failed');
  }
  return data;
}

async function checkAdminSetupStatus() {
  try {
    const status = await adminApi('/api/admin/setup-status');
    const loginForm = document.getElementById('adminLoginForm');
    const setupForm = document.getElementById('adminSetupForm');
    const heading = document.getElementById('adminGateHeading');
    const sub = document.getElementById('adminGateSub');
    if (!status.hasAdmin) {
      heading.textContent = 'Create Administrator Account';
      sub.textContent = 'No admin account exists yet. Create your manual administrator credentials to unlock the Admin Portal.';
      loginForm.classList.add('hidden');
      setupForm.classList.remove('hidden');
    } else {
      heading.textContent = 'Admin Sign In';
      sub.textContent = 'Manage job listings (add/edit), inspect who reached your website, track candidate pipelines, and dispatch monthly reports.';
      loginForm.classList.remove('hidden');
      setupForm.classList.add('hidden');
    }
  } catch {}
}

async function handleAdminSetup(e) {
  e.preventDefault();
  const pass = document.getElementById('setupAdminPass').value;
  const confirm = document.getElementById('setupAdminPassConfirm').value;
  if (pass !== confirm) {
    showToast('Passwords do not match.');
    return;
  }
  try {
    const data = await adminApi('/api/admin/setup', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('setupAdminName').value,
        email: document.getElementById('setupAdminEmail').value,
        password: pass
      })
    });
    adminState.token = data.token;
    localStorage.setItem('admin_token', data.token);
    await verifyAndBootAdmin();
    showToast('Administrator account created!');
  } catch (err) {
    showToast(err.message);
  }
}

function openAdminEditorModal(adminId = null) {
  const modal = document.getElementById('adminEditorModal');
  const passInput = document.getElementById('newAdminPass');
  const passLabel = document.getElementById('newAdminPassLabel');
  if (!adminId) {
    document.getElementById('adminEditorTitle').textContent = 'Create Admin Credentials';
    document.getElementById('editAdminId').value = '';
    document.getElementById('newAdminName').value = '';
    document.getElementById('newAdminEmail').value = '';
    passInput.value = '';
    passInput.required = true;
    passLabel.textContent = 'Password (min 6 chars) *';
  } else {
    const item = adminState.admins.find(a => a.id === adminId);
    if (!item) return;
    document.getElementById('adminEditorTitle').textContent = `Edit Admin #${item.id}`;
    document.getElementById('editAdminId').value = item.id;
    document.getElementById('newAdminName').value = item.name || '';
    document.getElementById('newAdminEmail').value = item.email || '';
    passInput.value = '';
    passInput.required = false;
    passLabel.textContent = 'New Password (leave blank to keep current)';
  }
  modal.classList.add('open');
}

function closeAdminEditorModal() {
  document.getElementById('adminEditorModal').classList.remove('open');
}

async function saveAdminCredentialsForm(e) {
  e.preventDefault();
  const id = document.getElementById('editAdminId').value;
  const password = document.getElementById('newAdminPass').value;
  const payload = {
    name: document.getElementById('newAdminName').value,
    email: document.getElementById('newAdminEmail').value,
    ...(password ? { password } : {})
  };
  try {
    if (id) {
      await adminApi(`/api/admin/admins/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      showToast('Admin credentials updated!');
    } else {
      await adminApi('/api/admin/admins', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      showToast('Admin credentials created!');
    }
    closeAdminEditorModal();
    await loadAdmins();
  } catch (err) {
    showToast(err.message);
  }
}

async function createAdminFromTab(e) {
  e.preventDefault();
  const pass = document.getElementById('tabAdminPass').value;
  const confirm = document.getElementById('tabAdminPassConfirm').value;
  if (pass !== confirm) {
    showToast('Passwords do not match.');
    return;
  }
  try {
    await adminApi('/api/admin/admins', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('tabAdminName').value,
        email: document.getElementById('tabAdminEmail').value,
        password: pass
      })
    });
    e.target.reset();
    await loadAdmins();
    showToast('New admin credentials created!');
  } catch (err) {
    showToast(err.message);
  }
}

async function loadAdmins() {
  const data = await adminApi('/api/admin/admins');
  adminState.admins = data.admins || [];
  document.getElementById('adminsTableBody').innerHTML = adminState.admins.map(a => `
    <tr>
      <td>
        <strong>${esc(a.name)}</strong> ${adminState.user && adminState.user.id === a.id ? '<span class="badge badge-emerald">You</span>' : ''}
        <div style="font-size:0.78rem;color:#64748b;">${esc(a.email)}</div>
      </td>
      <td style="font-size:0.78rem;color:#64748b;">${esc(a.created_at)}</td>
      <td>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" onclick="openAdminEditorModal(${a.id})">Edit / Password</button>
          ${adminState.user && adminState.user.id !== a.id
            ? `<button class="btn btn-danger btn-sm" onclick="deleteAdminAccount(${a.id})">Delete</button>`
            : ''}
        </div>
      </td>
    </tr>
  `).join('');
}

async function deleteAdminAccount(id) {
  if (!confirm('Remove this administrator account?')) return;
  try {
    await adminApi(`/api/admin/admins/${id}`, { method: 'DELETE' });
    await loadAdmins();
    showToast('Administrator account removed.');
  } catch (err) {
    showToast(err.message);
  }
}

async function handleAdminLogin(e) {
  e.preventDefault();
  try {
    const data = await adminApi('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('adminEmailInput').value,
        password: document.getElementById('adminPassInput').value
      })
    });
    if (data.user.role !== 'admin') {
      showToast('Access denied: administrator account required.');
      return;
    }
    adminState.token = data.token;
    localStorage.setItem('admin_token', data.token);
    await verifyAndBootAdmin();
    showToast('Welcome to the Admin Portal!');
  } catch (err) {
    showToast(err.message);
  }
}

async function verifyAndBootAdmin() {
  if (!adminState.token) {
    document.getElementById('adminLoginScreen').classList.remove('hidden');
    document.getElementById('adminApp').classList.add('hidden');
    await checkAdminSetupStatus();
    return;
  }
  try {
    const me = await adminApi('/api/auth/me');
    if (me.user.role !== 'admin') throw new Error('Not admin');
    adminState.user = me.user;
    document.getElementById('adminLoginScreen').classList.add('hidden');
    document.getElementById('adminApp').classList.remove('hidden');
    document.getElementById('adminIdentity').textContent = `Signed in as ${me.user.name} (${me.user.email})`;

    const now = new Date();
    const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    document.getElementById('reportMonthInput').value = monthStr;

    await refreshAllAdminData();
  } catch {
    adminState.token = '';
    localStorage.removeItem('admin_token');
    document.getElementById('adminLoginScreen').classList.remove('hidden');
    document.getElementById('adminApp').classList.add('hidden');
    await checkAdminSetupStatus();
  }
}

function logoutAdmin() {
  adminState.token = '';
  adminState.user = null;
  localStorage.removeItem('admin_token');
  verifyAndBootAdmin();
}

const TAB_TITLES = {
  overview: 'Overview & Analytics',
  reach: 'Who Reached My Website',
  jobs: 'Add & Edit Jobs',
  applications: 'Candidate Applications Pipeline',
  reports: 'Monthly Reports to Admin',
  community: 'Feedback & Success Stories',
  admins: 'Admin Credentials'
};

function switchTab(tab) {
  adminState.activeTab = tab;
  document.getElementById('pageTitle').textContent = TAB_TITLES[tab] || 'Admin Portal';
  document.querySelectorAll('.side-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  document.querySelectorAll('.tab-view').forEach(v => v.classList.toggle('hidden', v.id !== `tab-${tab}`));
}

async function refreshAllAdminData() {
  await Promise.all([
    loadOverview(),
    loadReachData(),
    loadAdminJobs(),
    loadAdminApplications(),
    loadMonthlyReports(),
    loadAdminFeedback(),
    loadAdminStories(),
    loadAdmins()
  ]);
}

async function loadOverview() {
  const data = await adminApi('/api/admin/overview');
  const m = data.summary.metrics;
  document.getElementById('kpiVisits').textContent = m.totalVisits;
  document.getElementById('kpiUnique').textContent = m.uniqueVisitors;
  document.getElementById('kpiContacts').textContent = `${m.totalContacts} (${data.allTime.newContactsCount} new)`;
  document.getElementById('kpiApps').textContent = m.totalApplications;
  document.getElementById('kpiCandidates').textContent = data.allTime.totalCandidates;
  document.getElementById('kpiActiveJobs').textContent = m.activeJobs;

  const sections = data.summary.topSections || [];
  const maxHits = Math.max(1, ...sections.map(s => s.hits));
  document.getElementById('overviewSectionBars').innerHTML = sections.length
    ? sections.map(s => `
      <div class="bar-row">
        <span><strong>${esc(s.section)}</strong></span>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.round((s.hits / maxHits) * 100)}%"></div></div>
        <span>${s.hits}</span>
      </div>
    `).join('')
    : '<p style="color:#64748b;">No traffic recorded yet.</p>';

  const topJobs = data.summary.topJobs || [];
  document.getElementById('overviewTopJobs').innerHTML = topJobs.length
    ? topJobs.map(j => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #e2e8f0;">
        <div>
          <strong>${esc(j.title)}</strong>
          <div style="font-size:0.78rem;color:#64748b;">${esc(j.company)}</div>
        </div>
        <span class="badge">${j.applicants} applicants</span>
      </div>
    `).join('')
    : '<p style="color:#64748b;">No job data yet.</p>';
}

async function loadReachData() {
  const [reach, contactsData] = await Promise.all([
    adminApi('/api/admin/visitors'),
    adminApi('/api/admin/contacts')
  ]);

  document.getElementById('visitorTotalBadge').textContent = `${reach.visitors.length} recent logs`;
  document.getElementById('visitorsTableBody').innerHTML = reach.visitors.map(v => `
    <tr>
      <td>
        <strong>${esc(v.user_name || 'Guest Visitor')}</strong>
        <div style="font-size:0.76rem;color:#64748b;">${esc(v.user_email || v.visitor_id)}</div>
      </td>
      <td><span class="badge">${esc(v.section)}</span></td>
      <td>${esc(v.referrer || 'Direct')}</td>
      <td>${esc(v.device_type)} • ${esc(v.browser)}</td>
      <td><code>${esc(v.ip_address || '-')}</code></td>
      <td style="font-size:0.78rem;color:#64748b;">${esc(v.created_at)}</td>
    </tr>
  `).join('');

  document.getElementById('contactsTableBody').innerHTML = contactsData.contacts.map(c => `
    <tr>
      <td>
        <strong>${esc(c.name)}</strong>
        <div style="font-size:0.78rem;color:#64748b;">${esc(c.email)} ${c.phone ? '• ' + esc(c.phone) : ''}</div>
      </td>
      <td>
        <div>${esc(c.company || '-')}</div>
        <span class="badge badge-slate">${esc(c.inquiry_type)}</span>
      </td>
      <td>
        <strong>${esc(c.subject)}</strong>
        <div style="font-size:0.82rem;color:#475569;margin-top:2px;">${esc(c.message)}</div>
      </td>
      <td>
        <select class="form-control" style="padding:5px 8px;font-size:0.8rem;" onchange="updateContactStatus(${c.id}, this.value)">
          <option value="New" ${c.status === 'New' ? 'selected' : ''}>New</option>
          <option value="Reviewed" ${c.status === 'Reviewed' ? 'selected' : ''}>Reviewed</option>
          <option value="Replied" ${c.status === 'Replied' ? 'selected' : ''}>Replied</option>
        </select>
      </td>
    </tr>
  `).join('');

  document.getElementById('candidatesTableBody').innerHTML = reach.registeredCandidates.map(u => `
    <tr>
      <td>
        <strong>${esc(u.name)}</strong>
        <div style="font-size:0.78rem;color:#64748b;">${esc(u.email)}</div>
      </td>
      <td>${esc(u.headline || '-')}</td>
      <td>${esc(u.location || '-')}</td>
      <td>${u.experience_years} yrs</td>
      <td style="font-size:0.78rem;color:#64748b;">${esc(u.created_at)}</td>
    </tr>
  `).join('');
}

async function updateContactStatus(id, status) {
  try {
    await adminApi(`/api/admin/contacts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    showToast('Inquiry status updated.');
  } catch (err) {
    showToast(err.message);
  }
}

// --- JOBS CRUD ---
async function loadAdminJobs() {
  const data = await adminApi('/api/admin/jobs');
  adminState.jobs = data.jobs || [];
  document.getElementById('adminJobsTableBody').innerHTML = adminState.jobs.map(j => `
    <tr>
      <td>
        <strong>${esc(j.title)}</strong>
        <div style="font-size:0.78rem;color:#64748b;">${esc(j.company)} • ${esc(j.location)}</div>
      </td>
      <td>
        <div>${esc(j.category)}</div>
        <span class="badge badge-slate">${esc(j.work_mode)}</span>
      </td>
      <td>${esc(j.salary_range)}</td>
      <td><strong>${j.applicant_count}</strong></td>
      <td>
        <span class="badge ${j.status === 'Active' ? 'badge-emerald' : j.status === 'Paused' ? 'badge-amber' : 'badge-rose'}">
          ${esc(j.status)}
        </span>
      </td>
      <td>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" onclick="openJobEditorModal(${j.id})">Edit</button>
          <button class="btn btn-danger btn-sm" onclick="deleteJob(${j.id})">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function openJobEditorModal(jobId = null) {
  const modal = document.getElementById('jobEditorModal');
  if (!jobId) {
    document.getElementById('jobModalTitle').textContent = 'Add New Job';
    document.getElementById('editJobId').value = '';
    document.getElementById('jTitle').value = '';
    document.getElementById('jCompany').value = '';
    document.getElementById('jCategory').value = '5G & Telecom';
    document.getElementById('jLocation').value = '';
    document.getElementById('jWorkMode').value = 'Hybrid';
    document.getElementById('jEmpType').value = 'Full-time';
    document.getElementById('jSalary').value = '';
    document.getElementById('jExp').value = '';
    document.getElementById('jStatus').value = 'Active';
    document.getElementById('jFeatured').value = '1';
    document.getElementById('jSkills').value = '';
    document.getElementById('jDesc').value = '';
    document.getElementById('jResp').value = '';
  } else {
    const job = adminState.jobs.find(j => j.id === jobId);
    if (!job) return;
    document.getElementById('jobModalTitle').textContent = `Edit Job #${job.id}`;
    document.getElementById('editJobId').value = job.id;
    document.getElementById('jTitle').value = job.title;
    document.getElementById('jCompany').value = job.company;
    document.getElementById('jCategory').value = job.category;
    document.getElementById('jLocation').value = job.location;
    document.getElementById('jWorkMode').value = job.work_mode;
    document.getElementById('jEmpType').value = job.employment_type;
    document.getElementById('jSalary').value = job.salary_range;
    document.getElementById('jExp').value = job.experience_level;
    document.getElementById('jStatus').value = job.status;
    document.getElementById('jFeatured').value = String(job.featured ? 1 : 0);
    document.getElementById('jSkills').value = job.skills;
    document.getElementById('jDesc').value = job.description;
    document.getElementById('jResp').value = job.responsibilities;
  }
  modal.classList.add('open');
}

function closeJobEditorModal() {
  document.getElementById('jobEditorModal').classList.remove('open');
}

async function saveJobForm(e) {
  e.preventDefault();
  const id = document.getElementById('editJobId').value;
  const payload = {
    title: document.getElementById('jTitle').value,
    company: document.getElementById('jCompany').value,
    category: document.getElementById('jCategory').value,
    location: document.getElementById('jLocation').value,
    work_mode: document.getElementById('jWorkMode').value,
    employment_type: document.getElementById('jEmpType').value,
    salary_range: document.getElementById('jSalary').value,
    experience_level: document.getElementById('jExp').value,
    status: document.getElementById('jStatus').value,
    featured: document.getElementById('jFeatured').value === '1',
    skills: document.getElementById('jSkills').value,
    description: document.getElementById('jDesc').value,
    responsibilities: document.getElementById('jResp').value
  };
  try {
    if (id) {
      await adminApi(`/api/admin/jobs/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
      showToast('Job updated successfully!');
    } else {
      await adminApi('/api/admin/jobs', { method: 'POST', body: JSON.stringify(payload) });
      showToast('New job published!');
    }
    closeJobEditorModal();
    await loadAdminJobs();
    await loadOverview();
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteJob(id) {
  if (!confirm('Delete this job posting?')) return;
  try {
    await adminApi(`/api/admin/jobs/${id}`, { method: 'DELETE' });
    showToast('Job deleted.');
    await loadAdminJobs();
    await loadOverview();
  } catch (err) {
    showToast(err.message);
  }
}

// --- APPLICATIONS ---
async function loadAdminApplications() {
  const data = await adminApi('/api/admin/applications');
  document.getElementById('adminAppsTableBody').innerHTML = data.applications.map(a => `
    <tr>
      <td>
        <strong>${esc(a.candidate_name)}</strong>
        <div style="font-size:0.78rem;color:#64748b;">${esc(a.candidate_email)} ${a.phone ? '• ' + esc(a.phone) : ''}</div>
      </td>
      <td>
        <strong>${esc(a.job_title)}</strong>
        <div style="font-size:0.78rem;color:#64748b;">${esc(a.job_company)}</div>
      </td>
      <td>
        <div style="font-size:0.83rem;">${esc(a.cover_note || a.resume_summary || '-')}</div>
        ${a.linkedin_url ? `<a href="${esc(a.linkedin_url)}" target="_blank" style="font-size:0.78rem;color:#0891b2;">LinkedIn ↗</a>` : ''}
      </td>
      <td>
        <select class="form-control" style="padding:5px 8px;font-size:0.82rem;" onchange="updateApplicationStatus(${a.id}, this.value)">
          ${['Applied', 'Shortlisted', 'Interview', 'Hired', 'Rejected'].map(st =>
            `<option value="${st}" ${a.status === st ? 'selected' : ''}>${st}</option>`
          ).join('')}
        </select>
      </td>
    </tr>
  `).join('');
}

async function updateApplicationStatus(id, status) {
  try {
    await adminApi(`/api/admin/applications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    showToast(`Application moved to ${status}`);
  } catch (err) {
    showToast(err.message);
  }
}

// --- MONTHLY REPORTS ---
async function loadMonthlyReports() {
  const month = document.getElementById('reportMonthInput').value || '';
  const data = await adminApi(`/api/admin/reports?month=${encodeURIComponent(month)}`);
  const m = data.preview.metrics;

  document.getElementById('liveReportPreviewStats').innerHTML = `
    <strong>Live Snapshot for ${esc(data.preview.month)}:</strong>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">
      <div>Website Visits: <strong>${m.totalVisits}</strong></div>
      <div>Unique Visitors: <strong>${m.uniqueVisitors}</strong></div>
      <div>Job Applications: <strong>${m.totalApplications}</strong></div>
      <div>Contact Leads: <strong>${m.totalContacts}</strong></div>
      <div>New Candidates: <strong>${m.newCandidates}</strong></div>
      <div>Placements (Hired): <strong>${m.hiredCount}</strong></div>
    </div>
  `;

  if (data.settings) {
    document.getElementById('setAdminEmail').value = data.settings.admin_email || '';
    document.getElementById('setAutoEnabled').value = String(data.settings.auto_send_enabled ? 1 : 0);
    document.getElementById('setSendDay').value = data.settings.send_day_of_month || 1;
    document.getElementById('setSmtpHost').value = data.settings.smtp_host || '';
    document.getElementById('setSmtpPort').value = data.settings.smtp_port || 587;
    document.getElementById('setSmtpUser').value = data.settings.smtp_user || '';
    if (!document.getElementById('reportRecipientOverride').value) {
      document.getElementById('reportRecipientOverride').value = data.settings.admin_email || '';
    }
  }

  document.getElementById('reportsHistoryBody').innerHTML = (data.history || []).length
    ? data.history.map(r => `
      <tr>
        <td><strong>${esc(r.report_month)}</strong></td>
        <td>${esc(r.recipient_email)}</td>
        <td><span class="badge ${r.delivery_status.includes('Sent') ? 'badge-emerald' : 'badge-amber'}">${esc(r.delivery_status)}</span></td>
        <td style="font-size:0.8rem;color:#475569;">${esc(r.delivery_note)}</td>
        <td style="font-size:0.78rem;color:#64748b;">${esc(r.created_at)}</td>
        <td><a class="btn btn-secondary btn-sm" href="/reports/${esc(r.file_path)}" target="_blank">Open HTML</a></td>
      </tr>
    `).join('')
    : '<tr><td colspan="6" style="color:#64748b;">No monthly reports dispatched yet. Click "Send Monthly Report Now" above.</td></tr>';
}

async function sendMonthlyReportNow() {
  try {
    const month = document.getElementById('reportMonthInput').value;
    const recipient = document.getElementById('reportRecipientOverride').value;
    const res = await adminApi('/api/admin/reports/send', {
      method: 'POST',
      body: JSON.stringify({ month, recipient_email: recipient })
    });
    await loadMonthlyReports();
    showToast(`Monthly report (${res.report.report_month}): ${res.report.delivery_status}`);
  } catch (err) {
    showToast(err.message);
  }
}

async function saveReportSettings(e) {
  e.preventDefault();
  try {
    await adminApi('/api/admin/reports/settings', {
      method: 'PUT',
      body: JSON.stringify({
        admin_email: document.getElementById('setAdminEmail').value,
        auto_send_enabled: document.getElementById('setAutoEnabled').value === '1',
        send_day_of_month: document.getElementById('setSendDay').value,
        smtp_host: document.getElementById('setSmtpHost').value,
        smtp_port: document.getElementById('setSmtpPort').value,
        smtp_user: document.getElementById('setSmtpUser').value,
        smtp_pass: document.getElementById('setSmtpPass').value
      })
    });
    document.getElementById('setSmtpPass').value = '';
    await loadMonthlyReports();
    showToast('Monthly report settings saved!');
  } catch (err) {
    showToast(err.message);
  }
}

async function previewMonthlyReportHtml() {
  try {
    const month = document.getElementById('reportMonthInput').value || '';
    const res = await fetch(`/api/admin/reports/preview?month=${encodeURIComponent(month)}`, {
      headers: { Authorization: `Bearer ${adminState.token}` }
    });
    const html = await res.text();
    const win = window.open('', '_blank');
    win.document.write(html);
    win.document.close();
  } catch (err) {
    showToast(err.message);
  }
}

async function downloadMonthlyCsv() {
  try {
    const month = document.getElementById('reportMonthInput').value || '';
    const res = await fetch(`/api/admin/reports/export-csv?month=${encodeURIComponent(month)}`, {
      headers: { Authorization: `Bearer ${adminState.token}` }
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `5g-recruitment-report-${month || 'current'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    showToast(err.message);
  }
}

// --- FEEDBACK & STORIES ---
async function loadAdminFeedback() {
  const data = await adminApi('/api/admin/feedback');
  adminState.feedback = data.feedback || [];
  document.getElementById('adminFeedbackBody').innerHTML = adminState.feedback.map(f => `
    <tr>
      <td>
        <strong>${esc(f.name)}</strong>
        <div style="font-size:0.78rem;color:#64748b;">${esc(f.role_type)} • ${esc(f.service_used)}</div>
        ${f.email ? `<div style="font-size:0.75rem;color:#64748b;">${esc(f.email)}</div>` : ''}
      </td>
      <td>
        <div style="color:#f59e0b;">${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}</div>
        <div style="font-size:0.84rem;">${esc(f.comment)}</div>
      </td>
      <td>
        <button class="btn btn-sm ${f.approved ? 'btn-emerald' : 'btn-secondary'}" onclick="toggleFeedbackApproval(${f.id}, ${f.approved ? 0 : 1})">
          ${f.approved ? 'Published' : 'Hidden'}
        </button>
      </td>
      <td>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" onclick="openFeedbackEditorModal(${f.id})">Edit</button>
          <button class="btn btn-danger btn-sm" onclick="deleteFeedback(${f.id})">Delete</button>
        </div>
      </td>
    </tr>
  `).join('');
}

function openFeedbackEditorModal(feedbackId = null) {
  const modal = document.getElementById('feedbackEditorModal');
  if (!feedbackId) {
    document.getElementById('feedbackModalTitle').textContent = 'Add Feedback';
    document.getElementById('editFeedbackId').value = '';
    document.getElementById('fbEditName').value = '';
    document.getElementById('fbEditEmail').value = '';
    document.getElementById('fbEditRoleType').value = 'Candidate';
    document.getElementById('fbEditService').value = 'Recruitment Consultancy';
    document.getElementById('fbEditRating').value = '5';
    document.getElementById('fbEditApproved').value = '1';
    document.getElementById('fbEditComment').value = '';
  } else {
    const item = adminState.feedback.find(f => f.id === feedbackId);
    if (!item) return;
    document.getElementById('feedbackModalTitle').textContent = `Edit Feedback #${item.id}`;
    document.getElementById('editFeedbackId').value = item.id;
    document.getElementById('fbEditName').value = item.name || '';
    document.getElementById('fbEditEmail').value = item.email || '';
    document.getElementById('fbEditRoleType').value = item.role_type || 'Candidate';
    const serviceSel = document.getElementById('fbEditService');
    if ([...serviceSel.options].some(o => o.value === item.service_used)) {
      serviceSel.value = item.service_used;
    } else {
      const opt = document.createElement('option');
      opt.value = item.service_used;
      opt.textContent = item.service_used;
      serviceSel.appendChild(opt);
      serviceSel.value = item.service_used;
    }
    document.getElementById('fbEditRating').value = String(item.rating || 5);
    document.getElementById('fbEditApproved').value = String(item.approved ? 1 : 0);
    document.getElementById('fbEditComment').value = item.comment || '';
  }
  modal.classList.add('open');
}

function closeFeedbackEditorModal() {
  document.getElementById('feedbackEditorModal').classList.remove('open');
}

async function saveFeedbackForm(e) {
  e.preventDefault();
  const id = document.getElementById('editFeedbackId').value;
  const payload = {
    name: document.getElementById('fbEditName').value,
    email: document.getElementById('fbEditEmail').value,
    role_type: document.getElementById('fbEditRoleType').value,
    service_used: document.getElementById('fbEditService').value,
    rating: Number(document.getElementById('fbEditRating').value),
    approved: document.getElementById('fbEditApproved').value === '1',
    comment: document.getElementById('fbEditComment').value
  };
  try {
    if (id) {
      await adminApi(`/api/admin/feedback/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      showToast('Feedback updated!');
    } else {
      await adminApi('/api/admin/feedback', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      showToast('New feedback added!');
    }
    closeFeedbackEditorModal();
    await loadAdminFeedback();
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteFeedback(id) {
  if (!confirm('Delete this feedback entry?')) return;
  try {
    await adminApi(`/api/admin/feedback/${id}`, { method: 'DELETE' });
    await loadAdminFeedback();
    showToast('Feedback deleted.');
  } catch (err) {
    showToast(err.message);
  }
}

async function toggleFeedbackApproval(id, approved) {
  await adminApi(`/api/admin/feedback/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ approved: Boolean(approved) })
  });
  await loadAdminFeedback();
  showToast('Feedback visibility updated.');
}

async function loadAdminStories() {
  const data = await adminApi('/api/admin/success-stories');
  adminState.stories = data.stories || [];
  document.getElementById('adminStoriesBody').innerHTML = adminState.stories.length
    ? adminState.stories.map(s => `
      <tr>
        <td>
          <strong>${esc(s.candidate_name)}</strong>
          <div><span class="badge">${esc(s.category)}</span></div>
        </td>
        <td>
          <div><strong>${esc(s.role_placed)}</strong> @ ${esc(s.company_placed)}</div>
          <div style="font-size:0.78rem;color:#059669;">
            ${[s.package_hike, s.time_to_hire].filter(Boolean).map(esc).join(' • ')}
          </div>
        </td>
        <td style="font-size:0.83rem;color:#475569;">"${esc(s.quote)}"</td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" onclick="openStoryEditorModal(${s.id})">Edit</button>
            <button class="btn btn-danger btn-sm" onclick="deleteStory(${s.id})">Delete</button>
          </div>
        </td>
      </tr>
    `).join('')
    : '<tr><td colspan="4" style="color:#64748b;">No success stories yet. Click "+ Add Success Story" above.</td></tr>';
}

function openStoryEditorModal(storyId = null) {
  const modal = document.getElementById('storyEditorModal');
  if (!storyId) {
    document.getElementById('storyModalTitle').textContent = 'Add Success Story';
    document.getElementById('editStoryId').value = '';
    document.getElementById('stName').value = '';
    document.getElementById('stCategory').value = '5G & Telecom';
    document.getElementById('stRole').value = '';
    document.getElementById('stCompany').value = '';
    document.getElementById('stHike').value = '';
    document.getElementById('stTime').value = '';
    document.getElementById('stFeatured').value = '1';
    document.getElementById('stQuote').value = '';
  } else {
    const story = adminState.stories.find(s => s.id === storyId);
    if (!story) return;
    document.getElementById('storyModalTitle').textContent = `Edit Success Story #${story.id}`;
    document.getElementById('editStoryId').value = story.id;
    document.getElementById('stName').value = story.candidate_name || '';
    const catSel = document.getElementById('stCategory');
    if ([...catSel.options].some(o => o.value === story.category)) {
      catSel.value = story.category;
    } else {
      const opt = document.createElement('option');
      opt.value = story.category;
      opt.textContent = story.category;
      catSel.appendChild(opt);
      catSel.value = story.category;
    }
    document.getElementById('stRole').value = story.role_placed || '';
    document.getElementById('stCompany').value = story.company_placed || '';
    document.getElementById('stHike').value = story.package_hike || '';
    document.getElementById('stTime').value = story.time_to_hire || '';
    document.getElementById('stFeatured').value = String(story.featured ? 1 : 0);
    document.getElementById('stQuote').value = story.quote || '';
  }
  modal.classList.add('open');
}

function closeStoryEditorModal() {
  document.getElementById('storyEditorModal').classList.remove('open');
}

async function saveStoryForm(e) {
  e.preventDefault();
  const id = document.getElementById('editStoryId').value;
  const payload = {
    candidate_name: document.getElementById('stName').value,
    category: document.getElementById('stCategory').value,
    role_placed: document.getElementById('stRole').value,
    company_placed: document.getElementById('stCompany').value,
    package_hike: document.getElementById('stHike').value,
    time_to_hire: document.getElementById('stTime').value,
    featured: document.getElementById('stFeatured').value === '1',
    quote: document.getElementById('stQuote').value
  };
  try {
    if (id) {
      await adminApi(`/api/admin/success-stories/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      showToast('Success story updated!');
    } else {
      await adminApi('/api/admin/success-stories', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      showToast('Success story published!');
    }
    closeStoryEditorModal();
    await loadAdminStories();
  } catch (err) {
    showToast(err.message);
  }
}

async function deleteStory(id) {
  if (!confirm('Delete this success story?')) return;
  try {
    await adminApi(`/api/admin/success-stories/${id}`, { method: 'DELETE' });
    await loadAdminStories();
    showToast('Success story deleted.');
  } catch (err) {
    showToast(err.message);
  }
}

window.addEventListener('DOMContentLoaded', verifyAndBootAdmin);
