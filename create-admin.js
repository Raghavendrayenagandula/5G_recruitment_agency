const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');
const db = require('./db');
const { hashPassword } = require('./auth');

async function main() {
  let [, , nameArg, emailArg, passwordArg] = process.argv;

  if (!nameArg || !emailArg || !passwordArg) {
    const rl = readline.createInterface({ input: stdin, output: stdout });
    try {
      nameArg = nameArg || (await rl.question('Admin Full Name: '));
      emailArg = emailArg || (await rl.question('Admin Email: '));
      passwordArg = passwordArg || (await rl.question('Admin Password (min 6 chars): '));
    } finally {
      rl.close();
    }
  }

  const name = (nameArg || '').trim();
  const email = (emailArg || '').trim().toLowerCase();
  const password = passwordArg || '';

  if (!name || !email || password.length < 6) {
    console.error('Error: Name, valid email, and password (min 6 characters) are required.');
    process.exit(1);
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    db.prepare(`
      UPDATE users SET name = ?, password_hash = ?, role = 'admin' WHERE id = ?
    `).run(name, hashPassword(password), existing.id);
    console.log(`Updated existing user "${email}" as Administrator.`);
  } else {
    db.prepare(`
      INSERT INTO users (name, email, password_hash, role, headline)
      VALUES (?, ?, ?, 'admin', 'Administrator - 5G Recruitment Agency')
    `).run(name, email, hashPassword(password));
    console.log(`Created new Administrator account for "${email}".`);
  }

  db.prepare(`
    UPDATE report_settings SET admin_email = ?, updated_at = datetime('now')
    WHERE id = 1 AND admin_email = 'admin@5grecruitment.com'
  `).run(email);
}

main().catch((err) => {
  console.error('Failed to create admin:', err.message);
  process.exit(1);
});
