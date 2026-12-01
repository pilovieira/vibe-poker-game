// Creates (or resets the password of) an admin: npm run create-admin -- you@example.com
// The password is asked on the terminal (hidden), or taken from ADMIN_PASSWORD for automation.
require('dotenv').config();
const readline = require('readline');
const { createClient } = require('redis');
const { createAuth } = require('../server/auth');

function askPassword(question) {
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = text => { if (text === question) process.stdout.write(text); };
    rl.question(question, answer => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

(async () => {
  const email = process.argv[2];
  if (!email) {
    console.error('Usage: npm run create-admin -- <email>');
    process.exit(1);
  }
  const password = process.env.ADMIN_PASSWORD || await askPassword('Password (min 10 chars): ');
  if (password.length < 10) {
    console.error('Password must have at least 10 characters.');
    process.exit(1);
  }

  const client = createClient({ url: process.env.REDIS_URL || 'redis://127.0.0.1:6379' });
  await client.connect();
  await createAuth(client, process.env.REDIS_PREFIX || 'vibe-poker').setAdmin(email, password);
  await client.quit();
  console.log(`Admin ${email.trim().toLowerCase()} saved.`);
})().catch(err => {
  console.error(err.message);
  process.exit(1);
});
