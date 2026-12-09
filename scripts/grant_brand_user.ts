/**
 * Creates a dashboard user for one or more brand workspaces, or changes which brands an
 * existing user may open.
 *
 * Usage:
 *   npx tsx --env-file=.env scripts/grant_brand_user.ts --email studio@example.com --password "S3cret-pass" --brands mps --name "Studio Team"
 *   npx tsx --env-file=.env scripts/grant_brand_user.ts --email developer@marketingandpublishinghousellc.com --brands mph,mps
 *
 * A user with brands=mps sees only the Studio workspace. A user with mph,mps gets a workspace switcher.
 * Brands are stored in the login token, so a user who is already signed in must sign out and in again.
 * Existing users keep their password unless --password is given.
 */
import connectDB from '@/lib/db/mongodb';
import User from '@/models/User';
import { hashPassword } from '@/lib/auth';
import { BRAND_KEYS, isBrandKey, type BrandKey } from '@/lib/brands';

interface Args {
  email: string;
  brands: BrandKey[];
  password?: string;
  name?: string;
}

function readFlag(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function parseArgs(): Args {
  const email = (readFlag('--email') || '').trim().toLowerCase();
  const rawBrands = (readFlag('--brands') || '').split(',').map((b) => b.trim().toLowerCase()).filter(Boolean);
  const invalid = rawBrands.filter((b) => !isBrandKey(b));
  if (!email.includes('@')) throw new Error('Give --email <address>.');
  if (rawBrands.length === 0 || invalid.length > 0) {
    throw new Error(`Give --brands with one or more of: ${BRAND_KEYS.join(', ')}${invalid.length ? ` (invalid: ${invalid.join(', ')})` : ''}.`);
  }
  const password = readFlag('--password');
  if (password !== undefined && password.length < 8) throw new Error('Password must be at least 8 characters.');
  return { email, brands: rawBrands as BrandKey[], password, name: readFlag('--name') };
}

async function main() {
  const args = parseArgs();
  await connectDB();

  const existing = await User.findOne({ email: args.email });
  if (!existing && !args.password) throw new Error(`No user ${args.email} yet: give --password to create one.`);

  const set: Record<string, unknown> = { brands: args.brands };
  if (args.name) set.name = args.name;
  if (args.password) {
    const { hash, salt } = hashPassword(args.password);
    set.passwordHash = hash;
    set.salt = salt;
  }

  if (existing) {
    await User.updateOne({ _id: existing._id }, { $set: set });
    console.log(`Updated ${args.email}: brands = ${args.brands.join(', ')}${args.password ? ', password changed' : ''}.`);
  } else {
    await User.create({ email: args.email, role: 'admin', name: args.name || 'Admin', ...set });
    console.log(`Created ${args.email}: brands = ${args.brands.join(', ')}.`);
  }
  console.log('If this user is signed in now, they must sign out and in again to see the change.');
  process.exit(0);
}

main().catch((err) => {
  console.error('Failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
