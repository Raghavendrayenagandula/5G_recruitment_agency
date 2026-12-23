const ROLE_KEYWORDS = {
  '5g': ['5G NR', 'OpenRAN', 'SA Core', 'AMF/SMF/UPF', 'Massive MIMO', 'RF Optimization', 'Network Slicing', '3GPP', 'Kubernetes', 'MEC'],
  'cloud': ['Kubernetes', 'Terraform', 'AWS', 'CI/CD', 'Docker', 'Istio', 'Prometheus', 'Zero Trust', 'Microservices', 'GitOps'],
  'ai': ['Python', 'PyTorch', 'TensorFlow', 'MLOps', 'LLM', 'FastAPI', 'Kubeflow', 'Feature Store', 'NLP', 'Model Monitoring'],
  'firmware': ['Embedded C', 'FreeRTOS', '5G RedCap', 'NB-IoT', 'ARM Cortex', 'SPI/I2C', 'UART', 'Low Power', 'DMA', 'Board Bring-up'],
  'recruitment': ['Technical Sourcing', 'Boolean Search', 'ATS', 'Stakeholder Management', 'RPO', 'Offer Negotiation', 'Talent Pipeline'],
  'default': ['Agile', 'System Architecture', 'Cross-functional Leadership', 'Automation', 'KPI Optimization', 'Cloud Integration']
};

const ACTION_VERBS = [
  'Architected', 'Spearheaded', 'Engineered', 'Optimized', 'Automated',
  'Scaled', 'Delivered', 'Orchestrated', 'Accelerated', 'Pioneered'
];

function detectDomainKeywords(targetRole = '', jobDescription = '') {
  const text = `${targetRole} ${jobDescription}`.toLowerCase();
  let matched = [];
  if (/(5g|telecom|ran|rf|core|network|mimo)/.test(text)) matched = matched.concat(ROLE_KEYWORDS['5g']);
  if (/(cloud|devops|sre|kubernetes|aws|edge|platform)/.test(text)) matched = matched.concat(ROLE_KEYWORDS['cloud']);
  if (/(ai|ml|machine learning|data|nlp|llm)/.test(text)) matched = matched.concat(ROLE_KEYWORDS['ai']);
  if (/(firmware|embedded|iot|hardware|silicon|rtos)/.test(text)) matched = matched.concat(ROLE_KEYWORDS['firmware']);
  if (/(recruit|talent|hr|hiring|rpo)/.test(text)) matched = matched.concat(ROLE_KEYWORDS['recruitment']);
  if (matched.length === 0) matched = ROLE_KEYWORDS['default'];
  return [...new Set(matched)];
}

function enhanceBullet(bullet, index) {
  const trimmed = (bullet || '').trim().replace(/^[-•*]\s*/, '');
  if (!trimmed) return '';
  const startsWithStrongVerb = ACTION_VERBS.some(v => trimmed.toLowerCase().startsWith(v.toLowerCase()));
  const verb = ACTION_VERBS[index % ACTION_VERBS.length];
  let improved = startsWithStrongVerb
    ? trimmed
    : `${verb} ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`;

  if (!/\d+%|\d+x|\$\d+|\d+\s*(ms|s|hrs|days|users|nodes|sites|clusters)/i.test(improved)) {
    improved += ' — driving measurable efficiency gains and production reliability.';
  }
  return improved;
}

function analyzeAndEnhanceResume(payload = {}) {
  const {
    fullName = 'Candidate',
    targetRole = 'Senior Technology Specialist',
    yearsExperience = 4,
    skills = '',
    summary = '',
    experiences = [],
    education = [],
    jobDescription = ''
  } = payload;

  const userSkills = skills
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  const recommendedPool = detectDomainKeywords(targetRole, jobDescription);
  const lowerUserSkills = new Set(userSkills.map(s => s.toLowerCase()));
  const missingKeywords = recommendedPool.filter(k => !lowerUserSkills.has(k.toLowerCase())).slice(0, 6);

  // Build AI-enhanced summary
  const topSkillsText = userSkills.slice(0, 5).join(', ') || recommendedPool.slice(0, 4).join(', ');
  const expYears = Number(yearsExperience) || 3;
  const generatedSummary =
    `Results-driven ${targetRole} with ${expYears}+ years of experience delivering high-availability systems and measurable business outcomes. ` +
    `Deep expertise in ${topSkillsText}. Proven track record of collaborating across engineering and leadership teams to accelerate delivery timelines, improve reliability, and scale mission-critical initiatives.`;

  // Enhance experience bullets
  const enhancedExperiences = (Array.isArray(experiences) ? experiences : []).map((exp) => {
    const rawBullets = Array.isArray(exp.bullets)
      ? exp.bullets
      : String(exp.bullets || '').split('\n').filter(Boolean);
    const improvedBullets = rawBullets.map((b, idx) => enhanceBullet(b, idx)).filter(Boolean);
    return {
      ...exp,
      bullets: improvedBullets
    };
  });

  // Calculate ATS Score
  let score = 30;
  if (fullName.trim().length > 2) score += 8;
  if (targetRole.trim().length > 2) score += 8;
  if ((summary || generatedSummary).length > 80) score += 12;
  score += Math.min(userSkills.length * 3, 18);

  const allBullets = enhancedExperiences.flatMap(e => e.bullets || []);
  if (allBullets.length >= 2) score += 10;
  const quantifiedCount = allBullets.filter(b => /\d+%|\d+x|\d+/.test(b)).length;
  score += Math.min(quantifiedCount * 4, 10);
  if (Array.isArray(education) && education.length > 0 && education[0].degree) score += 4;

  score = Math.min(98, Math.max(35, score));

  const suggestions = [];
  if (userSkills.length < 5) {
    suggestions.push('Add at least 6–8 role-specific technical skills so ATS filters rank your profile higher.');
  }
  if (quantifiedCount < 2) {
    suggestions.push('Include concrete numbers (e.g., "reduced latency by 32%", "managed 40+ 5G sites") in experience bullets.');
  }
  if (!summary || summary.trim().length < 60) {
    suggestions.push('Use the AI-generated Executive Summary to immediately establish domain authority in the top third of your resume.');
  }
  if (missingKeywords.length > 0) {
    suggestions.push(`Consider adding relevant industry keywords if applicable to your background: ${missingKeywords.slice(0, 4).join(', ')}.`);
  }
  if (suggestions.length === 0) {
    suggestions.push('Strong ATS alignment! Tailor your headline and top 3 skills to each specific job posting before submitting.');
  }

  return {
    atsScore: score,
    enhancedSummary: generatedSummary,
    enhancedExperiences,
    missingKeywords,
    suggestions,
    keywordMatchRate: Math.min(96, Math.round(((recommendedPool.length - missingKeywords.length) / Math.max(1, recommendedPool.length)) * 100))
  };
}

module.exports = {
  analyzeAndEnhanceResume
};
