/**
 * Updates the admin user's password in MongoDB and bumps the global auth session version
 * so all currently logged-in sessions immediately expire.
 *
 * Usage:
 *   npx tsx --env-file=.env scripts/set-admin-password.ts [newPassword] [email]
 */
import connectDB from '@/lib/db/mongodb';
import User from '@/models/User';
import { hashPassword } from '@/lib/auth';
import { bumpActiveSessionVersion } from '@/lib/authSession';
import { seedAdminUser } from '@/lib/db/seedAdmin';

async function main() {
  const newPassword = process.argv[2] || 'Ebookagent#314';
  const targetEmail = (process.argv[3] || 'developer@marketingandpublishinghousellc.com')
    .trim()
    .toLowerCase();

  if (newPassword.length < 8) {
    console.error('❌ Password must be at least 8 characters long.');
    process.exit(1);
  }

  await connectDB();
  await seedAdminUser();

  const user = await User.findOne({ email: targetEmail });
  if (!user) {
    console.error(`❌ Admin user not found for email: ${targetEmail}`);
    process.exit(1);
  }

  const { hash, salt } = hashPassword(newPassword);
  user.passwordHash = hash;
  user.salt = salt;
  await user.save();

  const nextVersion = await bumpActiveSessionVersion();

  console.log(`✅ Password updated in MongoDB for: ${user.email}`);
  console.log(`🔒 Session version rotated to v${nextVersion} — all existing sessions expired.`);
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Script failed:', err);
  process.exit(1);
});

