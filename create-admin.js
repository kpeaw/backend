// One-off script: node create-admin.js "email@example.com" "yourpassword"
require('dotenv').config();
const bcrypt = require('bcryptjs');
const supabase = require('./lib/supabase');

async function main() {
  const [, , email, password] = process.argv;
  if (!email || !password) {
    console.log('Usage: node create-admin.js <email> <password>');
    process.exit(1);
  }

  const password_hash = await bcrypt.hash(password, 10);
  const { data, error } = await supabase
    .from('admins')
    .insert({ email, password_hash })
    .select()
    .single();

  if (error) {
    console.error('Error creating admin:', error.message);
    process.exit(1);
  }

  console.log('Admin created:', data.email);
  process.exit(0);
}

main();
