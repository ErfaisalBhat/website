/**
 * Sets a new password for an admin or teacher, or creates the first admin.
 *
 * Usage (on the server):
 *   cd backend
 *   node utils/setPassword.js admin@example.com
 *
 * A new password signs that person out everywhere.
 */

const path = require('path');
const readline = require('readline/promises');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');
const User = require('../models/User');
const { toText, passwordProblem } = require('./validation');

const main = async () => {
  const email = toText(process.argv[2]);
  if (!email) throw new Error('Add the login email, for example: node utils/setPassword.js admin@example.com');

  await mongoose.connect(process.env.MONGODB_URI);
  let user = await User.findOne({ email });
  if (user?.role === 'student') throw new Error(`${email} is a student account. Students don't use passwords.`);

  const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    if (!user) {
      const answer = await terminal.question(`No account uses ${email}. Create it as an admin? (yes/no) `);
      if (!/^y(es)?$/i.test(answer.trim())) return console.log('Nothing was changed.');
      user = new User({ name: 'Admin', email, role: 'admin' });
    }

    const password = await terminal.question(`New password for ${email}: `);
    const problem = passwordProblem(password);
    if (problem) throw new Error(`${problem}. Nothing was changed.`);

    user.password = password; // hashed by the model before it is stored
    await user.save();
    console.log(`✅ Password saved for ${email}`);
  } finally {
    terminal.close();
  }
};

main()
  .catch((error) => {
    console.error(`❌ ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
