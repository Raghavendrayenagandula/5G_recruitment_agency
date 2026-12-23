const state = {
  token: localStorage.getItem('cand_token') || '',
  user: null,
  savedJobIds: [],
  applications: [],
  jobs: [],
  feedbackRating: 5,
  aiAnalysis: null,
  visitorId: localStorage.getItem('5g_visitor_id') || (() => {
    const id = 'vis-' + Math.random().toString(36).slice(2, 10);
    localStorage.setItem('5g_visitor_id', id);
    return id;
  })()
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
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.remove('show'), 3600);
}

async function api(url, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

function trackVisit(section) {
  const ref = document.referrer ? new URL(document.referrer).hostname : 'Direct';
  fetch('/api/track', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {})
    },
    body: JSON.stringify({
      visitor_id: state.visitorId,
      section,
      page_path: window.location.pathname,
      referrer: ref
    })
  }).catch(() => {});
}

function navigateTo(sectionId) {
  document.querySelectorAll('.nav-link').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.section === sectionId);
  });
  document.getElementById('navLinks').classList.remove('open');
  const el = document.getElementById(sectionId);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth' });
  }
  trackVisit(sectionId);
}

function toggleMobileNav() {
  document.getElementById('navLinks').classList.toggle('open');
}

function openModal(id) {
  document.getElementById(id).classList.add('open');
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

// --- CANDIDATE AUTH & DASHBOARD ---
function openCandidateModal() {
  if (state.user && state.user.role === 'candidate') {
    document.getElementById('candidateDashboardSection').scrollIntoView({ behavior: 'smooth' });
    return;
  }
  openModal('candidateAuthModal');
}

function switchAuthTab(tab) {
  const isLogin = tab === 'login';
  document.getElementById('tabLoginBtn').classList.toggle('active', isLogin);
  document.getElementById('tabRegBtn').classList.toggle('active', !isLogin);
  document.getElementById('candLoginForm').classList.toggle('hidden', !isLogin);
  document.getElementById('candRegisterForm').classList.toggle('hidden', isLogin);
}

function fillDemoCandidate() {
  document.getElementById('loginEmail').value = 'candidate@5grecruitment.com';
  document.getElementById('loginPassword').value = 'Candidate@123';
}

async function handleCandidateLogin(e) {
  e.preventDefault();
  try {
    const data = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: document.getElementById('loginEmail').value,
        password: document.getElementById('loginPassword').value
      })
    });
    if (data.user.role === 'admin') {
      showToast('Admin account detected — redirecting to Admin Portal...');
      localStorage.setItem('admin_token', data.token);
      setTimeout(() => { window.location.href = '/admin'; }, 800);
      return;
    }
    state.token = data.token;
    localStorage.setItem('cand_token', data.token);
    closeModal('candidateAuthModal');
    await loadCandidateSession();
    showToast(`Welcome back, ${data.user.name}!`);
  } catch (err) {
    showToast(err.message);
  }
}

async function handleCandidateRegister(e) {
  e.preventDefault();
  try {
    const data = await api('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('regName').value,
        email: document.getElementById('regEmail').value,
        password: document.getElementById('regPassword').value,
        phone: document.getElementById('regPhone').value,
        headline: document.getElementById('regHeadline').value,
        experience_years: document.getElementById('regExp').value,
        skills: document.getElementById('regSkills').value
      })
    });
    state.token = data.token;
    localStorage.setItem('cand_token', data.token);
    closeModal('candidateAuthModal');
    await loadCandidateSession();
    showToast('Candidate account created and signed in!');
  } catch (err) {
    showToast(err.message);
  }
}

async function loadCandidateSession() {
  if (!state.token) {
    updateCandidateUI();
    return;
  }
  try {
    const data = await api('/api/auth/me');
    if (data.user.role !== 'candidate') {
      state.token = '';
      localStorage.removeItem('cand_token');
      state.user = null;
    } else {
      state.user = data.user;
      state.savedJobIds = data.savedJobIds || [];
      state.applications = data.applications || [];
      hydrateResumeFromCandidate();
    }
  } catch {
    state.token = '';
    localStorage.removeItem('cand_token');
    state.user = null;
  }
  updateCandidateUI();
  renderJobs();
}

function hydrateResumeFromCandidate() {
  if (!state.user) return;
  if (state.user.resume_json) {
    try {
      const r = JSON.parse(state.user.resume_json);
      if (r.fullName) document.getElementById('rsName').value = r.fullName;
      if (r.targetRole) document.getElementById('rsRole').value = r.targetRole;
      if (r.email) document.getElementById('rsEmail').value = r.email;
      if (r.location) document.getElementById('rsLocation').value = r.location;
      if (r.yearsExperience) document.getElementById('rsYears').value = r.yearsExperience;
      if (r.education) document.getElementById('rsEducation').value = r.education;
      if (r.skills) document.getElementById('rsSkills').value = r.skills;
      if (r.summary) document.getElementById('rsSummary').value = r.summary;
      if (r.expHeader) document.getElementById('rsExpHeader').value = r.expHeader;
      if (r.expBullets) document.getElementById('rsExpBullets').value = r.expBullets;
      renderResumePreview();
      return;
    } catch {}
  }
  document.getElementById('rsName').value = state.user.name || '';
  document.getElementById('rsRole').value = state.user.headline || '';
  document.getElementById('rsEmail').value = state.user.email || '';
  document.getElementById('rsLocation').value = `${state.user.phone || ''} • ${state.user.location || ''}`.replace(/^ • | • $/g, '');
  if (state.user.skills) document.getElementById('rsSkills').value = state.user.skills;
  if (state.user.experience_years) document.getElementById('rsYears').value = state.user.experience_years;
  renderResumePreview();
}

function updateCandidateUI() {
  const btn = document.getElementById('candidateAuthBtn');
  const dash = document.getElementById('candidateDashboardSection');
  if (!state.user) {
    btn.textContent = 'Candidate Login';
    dash.classList.add('hidden');
    return;
  }
  btn.textContent = `Hi, ${state.user.name.split(' ')[0]}`;
  dash.classList.remove('hidden');
  document.getElementById('candDashName').textContent = `Welcome, ${state.user.name}`;
  document.getElementById('candDashHeadline').textContent = `${state.user.headline || 'Candidate'} • ${state.user.location || 'India'}`;

  document.getElementById('candAppCount').textContent = state.applications.length;
  const appEl = document.getElementById('candApplicationsList');
  if (state.applications.length === 0) {
    appEl.innerHTML = '<div style="color:#94a3b8;">No applications yet. Browse jobs below to apply.</div>';
  } else {
    appEl.innerHTML = state.applications.map(a => `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 10px;background:rgba(15,23,42,0.55);border-radius:8px;">
        <div>
          <strong>${esc(a.job_title)}</strong>
          <div style="font-size:0.78rem;color:#94a3b8;">${esc(a.job_company)} • ${esc(a.job_location)}</div>
        </div>
        <span class="badge ${a.status === 'Hired' ? 'badge-emerald' : a.status === 'Shortlisted' || a.status === 'Interview' ? 'badge-indigo' : ''}">${esc(a.status)}</span>
      </div>
    `).join('');
  }

  const savedJobs = state.jobs.filter(j => state.savedJobIds.includes(j.id));
  document.getElementById('candSavedCount').textContent = savedJobs.length;
  const savedEl = document.getElementById('candSavedList');
  if (savedJobs.length === 0) {
    savedEl.innerHTML = '<div style="color:#94a3b8;">No saved jobs yet. Click Save on any job card.</div>';
  } else {
    savedEl.innerHTML = savedJobs.map(j => `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 10px;background:rgba(15,23,42,0.55);border-radius:8px;">
        <div>
          <strong>${esc(j.title)}</strong>
          <div style="font-size:0.78rem;color:#94a3b8;">${esc(j.company)} • ${esc(j.salary_range)}</div>
        </div>
        <button class="btn btn-primary btn-sm" onclick="openJobModal(${j.id})">View</button>
      </div>
    `).join('');
  }
}

function openCandidateProfileModal() {
  if (!state.user) return;
  document.getElementById('profName').value = state.user.name || '';
  document.getElementById('profPhone').value = state.user.phone || '';
  document.getElementById('profLocation').value = state.user.location || '';
  document.getElementById('profHeadline').value = state.user.headline || '';
  document.getElementById('profSkills').value = state.user.skills || '';
  openModal('profileModal');
}

async function saveCandidateProfile(e) {
  e.preventDefault();
  try {
    await api('/api/candidate/profile', {
      method: 'PUT',
      body: JSON.stringify({
        name: document.getElementById('profName').value,
        phone: document.getElementById('profPhone').value,
        location: document.getElementById('profLocation').value,
        headline: document.getElementById('profHeadline').value,
        skills: document.getElementById('profSkills').value
      })
    });
    closeModal('profileModal');
    await loadCandidateSession();
    showToast('Profile updated!');
  } catch (err) {
    showToast(err.message);
  }
}

function logoutCandidate() {
  state.token = '';
  state.user = null;
  state.savedJobIds = [];
  state.applications = [];
  localStorage.removeItem('cand_token');
  updateCandidateUI();
  renderJobs();
  showToast('Signed out.');
}

// --- JOBS ---
function handleHeroSearch(e) {
  e.preventDefault();
  document.getElementById('jobSearchInput').value = document.getElementById('heroSearchQuery').value;
  loadJobs();
  navigateTo('jobs');
}

function resetJobFilters() {
  document.getElementById('jobSearchInput').value = '';
  const heroCat = document.getElementById('heroSearchCategory');
  if (heroCat) heroCat.value = 'All';
  document.getElementById('jobModeFilter').value = 'All';
  loadJobs();
}

async function loadJobs() {
  try {
    const q = encodeURIComponent(document.getElementById('jobSearchInput').value || '');
    const cat = encodeURIComponent(document.getElementById('heroSearchCategory')?.value || 'All');
    const mode = encodeURIComponent(document.getElementById('jobModeFilter').value || 'All');
    const data = await api(`/api/jobs?q=${q}&category=${cat}&work_mode=${mode}`);
    state.jobs = data.jobs || [];
    renderJobs();
    updateCandidateUI();
  } catch (err) {
    showToast(err.message);
  }
}

function renderJobs() {
  const grid = document.getElementById('jobsGrid');
  if (!state.jobs.length) {
    grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;padding:36px;">
      <h3>No matching roles found</h3>
      <p style="color:var(--text-secondary);margin-top:6px;">Try clearing your search filters or contact our consultants for unlisted executive mandates.</p>
    </div>`;
    return;
  }

  grid.innerHTML = state.jobs.map(job => {
    const skills = job.skills.split(',').map(s => s.trim()).filter(Boolean).slice(0, 4);
    const isSaved = state.savedJobIds.includes(job.id);
    const applied = state.applications.some(a => a.job_id === job.id);
    return `
      <div class="card">
        <div class="job-card-top">
          <div>
            <div class="job-title">${esc(job.title)}</div>
            <div class="job-company">${esc(job.company)}</div>
          </div>
          <span class="badge ${job.featured ? 'badge-emerald' : ''}">${esc(job.work_mode)}</span>
        </div>
        <div class="job-meta">
          <span>📍 ${esc(job.location)}</span>
          <span>• ${esc(job.experience_level)}</span>
          <span>• <strong>${esc(job.salary_range)}</strong></span>
        </div>
        <p style="font-size:0.88rem;color:var(--text-secondary);">${esc(job.description.slice(0, 125))}${job.description.length > 125 ? '...' : ''}</p>
        <div class="skill-tags">
          ${skills.map(s => `<span class="skill-tag">${esc(s)}</span>`).join('')}
        </div>
        <div class="job-card-footer">
          <button class="btn btn-secondary btn-sm" onclick="toggleSaveJob(${job.id})">${isSaved ? '★ Saved' : '☆ Save'}</button>
          <button class="btn btn-primary btn-sm" onclick="openJobModal(${job.id})">${applied ? 'Applied ✓' : 'View & Apply'}</button>
        </div>
      </div>
    `;
  }).join('');
}

async function toggleSaveJob(jobId) {
  if (!state.user) {
    openCandidateModal();
    showToast('Please sign in as a candidate to save jobs.');
    return;
  }
  try {
    const data = await api(`/api/jobs/${jobId}/save`, { method: 'POST' });
    if (data.saved) {
      if (!state.savedJobIds.includes(jobId)) state.savedJobIds.push(jobId);
      showToast('Job saved to your Candidate Dashboard.');
    } else {
      state.savedJobIds = state.savedJobIds.filter(id => id !== jobId);
      showToast('Job removed from saved list.');
    }
    renderJobs();
    updateCandidateUI();
  } catch (err) {
    showToast(err.message);
  }
}

function openJobModal(jobId) {
  const job = state.jobs.find(j => j.id === jobId);
  if (!job) return;
  const responsibilities = job.responsibilities.split(';').map(r => r.trim()).filter(Boolean);
  const alreadyApplied = state.applications.some(a => a.job_id === job.id);

  document.getElementById('jobModalContent').innerHTML = `
    <span class="badge" style="margin-bottom:8px;">${esc(job.category)} • ${esc(job.work_mode)}</span>
    <h2 style="margin-bottom:4px;">${esc(job.title)}</h2>
    <p style="color:var(--text-secondary);font-weight:600;margin-bottom:14px;">${esc(job.company)} — ${esc(job.location)} • ${esc(job.salary_range)}</p>
    <p style="font-size:0.93rem;color:#334155;margin-bottom:14px;">${esc(job.description)}</p>
    <h4 style="margin-bottom:6px;">Key Responsibilities</h4>
    <ul style="padding-left:18px;font-size:0.9rem;color:#334155;margin-bottom:16px;">
      ${responsibilities.map(r => `<li>${esc(r)}</li>`).join('')}
    </ul>
    <div style="border-top:1px solid var(--border);padding-top:16px;">
      <h4 style="margin-bottom:10px;">${alreadyApplied ? 'You already applied for this role' : 'Apply for this Position'}</h4>
      ${alreadyApplied ? '<div class="badge badge-emerald">Application Submitted ✓</div>' : `
        <form onsubmit="submitJobApplication(event, ${job.id})">
          <div class="form-grid-2">
            <div class="form-group">
              <label>Full Name *</label>
              <input id="appName" class="form-control" required value="${esc(state.user ? state.user.name : '')}" />
            </div>
            <div class="form-group">
              <label>Email *</label>
              <input id="appEmail" type="email" class="form-control" required value="${esc(state.user ? state.user.email : '')}" />
            </div>
          </div>
          <div class="form-grid-2">
            <div class="form-group">
              <label>Phone</label>
              <input id="appPhone" class="form-control" value="${esc(state.user ? state.user.phone : '')}" />
            </div>
            <div class="form-group">
              <label>LinkedIn / Portfolio URL</label>
              <input id="appLinkedin" class="form-control" placeholder="https://linkedin.com/in/..." />
            </div>
          </div>
          <div class="form-group">
            <label>Pitch / Cover Note</label>
            <textarea id="appCover" rows="3" class="form-control" placeholder="Briefly highlight your relevant experience..."></textarea>
          </div>
          <button type="submit" class="btn btn-primary" style="width:100%;">Submit Application</button>
        </form>
      `}
    </div>
  `;
  openModal('jobModal');
}

async function submitJobApplication(e, jobId) {
  e.preventDefault();
  try {
    await api(`/api/jobs/${jobId}/apply`, {
      method: 'POST',
      body: JSON.stringify({
        candidate_name: document.getElementById('appName').value,
        candidate_email: document.getElementById('appEmail').value,
        phone: document.getElementById('appPhone').value,
        linkedin_url: document.getElementById('appLinkedin').value,
        cover_note: document.getElementById('appCover').value,
        resume_summary: document.getElementById('rsSummary').value
      })
    });
    closeModal('jobModal');
    if (state.user) await loadCandidateSession();
    showToast('Application submitted! Our consultancy team will review shortly.');
  } catch (err) {
    showToast(err.message);
  }
}

// --- AI RESUME BUILDER ---
function renderResumePreview() {
  const tpl = document.getElementById('resumeTemplateSelect').value;
  const sheet = document.getElementById('resumePreviewSheet');
  sheet.className = `resume-sheet template-${tpl}`;

  document.getElementById('prevName').textContent = document.getElementById('rsName').value || 'Your Name';
  document.getElementById('prevRole').textContent = document.getElementById('rsRole').value || 'Target Role';
  const email = document.getElementById('rsEmail').value;
  const loc = document.getElementById('rsLocation').value;
  document.getElementById('prevContact').textContent = [email, loc].filter(Boolean).join(' • ');
  document.getElementById('prevSummary').textContent = document.getElementById('rsSummary').value || '';

  const skills = (document.getElementById('rsSkills').value || '').split(',').map(s => s.trim()).filter(Boolean);
  document.getElementById('prevSkills').innerHTML = skills.map(s => `<span class="skill-tag">${esc(s)}</span>`).join('');

  document.getElementById('prevExpHeader').textContent = document.getElementById('rsExpHeader').value || '';
  const bullets = (document.getElementById('rsExpBullets').value || '').split('\n').map(b => b.trim()).filter(Boolean);
  document.getElementById('prevExpBullets').innerHTML = bullets.map(b => `<li>${esc(b)}</li>`).join('');
  document.getElementById('prevEducation').textContent = document.getElementById('rsEducation').value || '';
}

async function runAiResumeAnalysis() {
  try {
    const payload = {
      fullName: document.getElementById('rsName').value,
      targetRole: document.getElementById('rsRole').value,
      yearsExperience: document.getElementById('rsYears').value,
      skills: document.getElementById('rsSkills').value,
      summary: document.getElementById('rsSummary').value,
      experiences: [{
        header: document.getElementById('rsExpHeader').value,
        bullets: document.getElementById('rsExpBullets').value
      }],
      education: [{ degree: document.getElementById('rsEducation').value }],
      jobDescription: document.getElementById('rsJobDesc').value
    };
    const result = await api('/api/ai-resume/analyze', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    state.aiAnalysis = result;
    document.getElementById('aiInsightsBox').classList.remove('hidden');
    document.getElementById('aiScoreVal').textContent = `${result.atsScore}%`;
    document.getElementById('aiMatchRate').textContent = `${result.keywordMatchRate}%`;

    const kwEl = document.getElementById('aiMissingKeywords');
    kwEl.innerHTML = result.missingKeywords.length
      ? result.missingKeywords.map(k => `<span class="keyword-chip" onclick="addSkillFromAi('${esc(k)}')">+ ${esc(k)}</span>`).join('')
      : '<span style="color:#34d399;font-size:0.84rem;">All key domain terms present!</span>';

    document.getElementById('aiSuggestionsList').innerHTML = result.suggestions
      .map(s => `<li>${esc(s)}</li>`).join('');

    showToast(`AI ATS Analysis complete: Score ${result.atsScore}%`);
  } catch (err) {
    showToast(err.message);
  }
}

function addSkillFromAi(keyword) {
  const input = document.getElementById('rsSkills');
  const existing = input.value.split(',').map(s => s.trim()).filter(Boolean);
  if (!existing.some(s => s.toLowerCase() === keyword.toLowerCase())) {
    existing.push(keyword);
    input.value = existing.join(', ');
    renderResumePreview();
    runAiResumeAnalysis();
  }
}

function applyAiEnhancements() {
  if (!state.aiAnalysis) return;
  document.getElementById('rsSummary').value = state.aiAnalysis.enhancedSummary;
  if (state.aiAnalysis.enhancedExperiences[0]) {
    document.getElementById('rsExpBullets').value = state.aiAnalysis.enhancedExperiences[0].bullets.join('\n');
  }
  renderResumePreview();
  showToast('Applied AI summary and enhanced experience bullets!');
}

async function saveResumeToProfile() {
  if (!state.user) {
    openCandidateModal();
    showToast('Sign in as a candidate to save your AI resume to your profile.');
    return;
  }
  const resumeObj = {
    fullName: document.getElementById('rsName').value,
    targetRole: document.getElementById('rsRole').value,
    email: document.getElementById('rsEmail').value,
    location: document.getElementById('rsLocation').value,
    yearsExperience: document.getElementById('rsYears').value,
    education: document.getElementById('rsEducation').value,
    skills: document.getElementById('rsSkills').value,
    summary: document.getElementById('rsSummary').value,
    expHeader: document.getElementById('rsExpHeader').value,
    expBullets: document.getElementById('rsExpBullets').value
  };
  try {
    await api('/api/candidate/profile', {
      method: 'PUT',
      body: JSON.stringify({
        headline: resumeObj.targetRole,
        skills: resumeObj.skills,
        experience_years: resumeObj.yearsExperience,
        resume_json: JSON.stringify(resumeObj)
      })
    });
    showToast('AI Resume saved to your Candidate Profile!');
  } catch (err) {
    showToast(err.message);
  }
}

// --- SUCCESS STORIES ---
async function loadSuccessStories() {
  try {
    const data = await api('/api/success-stories');
    const grid = document.getElementById('storiesGrid');
    grid.innerHTML = (data.stories || []).map(s => `
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <span class="badge badge-indigo">${esc(s.category)}</span>
          ${s.time_to_hire ? `<span class="badge badge-emerald">${esc(s.time_to_hire)}</span>` : ''}
        </div>
        <p class="quote-text">"${esc(s.quote)}"</p>
        <div style="border-top:1px solid var(--border);padding-top:12px;">
          <strong>${esc(s.candidate_name)}</strong>
          <div style="font-size:0.85rem;color:var(--text-secondary);">${esc(s.role_placed)} @ ${esc(s.company_placed)}</div>
          ${s.package_hike ? `<div style="font-size:0.82rem;color:#059669;font-weight:700;margin-top:4px;">${esc(s.package_hike)}</div>` : ''}
        </div>
      </div>
    `).join('');
  } catch {}
}

// --- FEEDBACK ---
function setFeedbackRating(stars) {
  state.feedbackRating = stars;
  const btns = document.querySelectorAll('#starPicker button');
  btns.forEach((b, idx) => b.classList.toggle('filled', idx < stars));
}

async function loadFeedback() {
  try {
    const data = await api('/api/feedback');
    document.getElementById('feedbackAvgBadge').textContent = `${data.stats.avgRating || 5} / 5 (${data.stats.total} reviews)`;
    const list = document.getElementById('feedbackList');
    list.innerHTML = (data.feedback || []).slice(0, 6).map(f => `
      <div class="card" style="padding:18px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          <div>
            <strong>${esc(f.name)}</strong>
            <span class="badge badge-slate" style="margin-left:6px;">${esc(f.role_type)}</span>
          </div>
          <div class="stars">${'★'.repeat(f.rating)}${'☆'.repeat(5 - f.rating)}</div>
        </div>
        <div style="font-size:0.78rem;color:var(--cyan-dark);font-weight:600;margin-bottom:6px;">${esc(f.service_used)}</div>
        <p style="font-size:0.9rem;color:#334155;">${esc(f.comment)}</p>
      </div>
    `).join('');
  } catch {}
}

async function submitFeedback(e) {
  e.preventDefault();
  try {
    await api('/api/feedback', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('fbName').value,
        email: document.getElementById('fbEmail').value,
        role_type: document.getElementById('fbRoleType').value,
        service_used: document.getElementById('fbService').value,
        rating: state.feedbackRating,
        comment: document.getElementById('fbComment').value
      })
    });
    e.target.reset();
    setFeedbackRating(5);
    await loadFeedback();
    showToast('Thank you! Your feedback is live.');
  } catch (err) {
    showToast(err.message);
  }
}

// --- CONTACT ---
function jumpToContact(inquiryType) {
  document.getElementById('ctType').value = inquiryType;
  navigateTo('contact');
}

async function submitContact(e) {
  e.preventDefault();
  try {
    const res = await api('/api/contact', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('ctName').value,
        email: document.getElementById('ctEmail').value,
        phone: document.getElementById('ctPhone').value,
        company: document.getElementById('ctCompany').value,
        inquiry_type: document.getElementById('ctType').value,
        subject: document.getElementById('ctSubject').value,
        message: document.getElementById('ctMessage').value
      })
    });
    e.target.reset();
    showToast(res.message);
  } catch (err) {
    showToast(err.message);
  }
}

// --- INIT ---
window.addEventListener('DOMContentLoaded', async () => {
  renderResumePreview();
  await Promise.all([loadJobs(), loadSuccessStories(), loadFeedback(), loadCandidateSession()]);
  trackVisit('home');
});
