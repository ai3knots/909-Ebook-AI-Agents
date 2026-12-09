import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import User from '@/models/User';
import { verifyPassword, createSessionToken, setSessionCookie } from '@/lib/auth';
import { getActiveSessionVersion } from '@/lib/authSession';
import { seedAdminUser } from '@/lib/seedAdmin';
import { normalizeUserBrands } from '@/lib/brands/dashboard';

export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json();

    if (!email || !password) {
      return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
    }

    await connectDB();

    // Auto-seed admin user if not exists
    await seedAdminUser();

    const user = await User.findOne({ email: String(email).trim().toLowerCase() });
    if (!user) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    const isValid = verifyPassword(password, user.salt, user.passwordHash);
    if (!isValid) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    const activeSessionVersion = await getActiveSessionVersion();

    const token = createSessionToken({
      id: String(user._id),
      email: user.email,
      role: user.role || 'admin',
      sv: activeSessionVersion,
      brands: normalizeUserBrands(user.brands),
    });

    await setSessionCookie(token);

    return NextResponse.json({
      success: true,
      user: {
        id: user._id,
        email: user.email,
        name: user.name || 'Admin',
        role: user.role,
        brands: normalizeUserBrands(user.brands),
      },
    });
  } catch (error: any) {
    console.error('Error during login:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
