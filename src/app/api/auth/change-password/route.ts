import { NextRequest, NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import User from '@/models/User';
import {
  getSessionUser,
  verifyPassword,
  hashPassword,
  clearSessionCookie,
} from '@/lib/auth';
import { bumpActiveSessionVersion } from '@/lib/authSession';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  try {
    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: please sign in again.' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    const currentPassword = String(body?.currentPassword || '');
    const newPassword = String(body?.newPassword || '');
    const confirmPassword = String(body?.confirmPassword || '');

    if (!currentPassword || !newPassword || !confirmPassword) {
      return NextResponse.json(
        { success: false, error: 'All password fields are required.' },
        { status: 400 }
      );
    }

    if (newPassword.length < 8) {
      return NextResponse.json(
        { success: false, error: 'New password must be at least 8 characters long.' },
        { status: 400 }
      );
    }

    if (newPassword !== confirmPassword) {
      return NextResponse.json(
        { success: false, error: 'New password and confirmation do not match.' },
        { status: 400 }
      );
    }

    if (newPassword === currentPassword) {
      return NextResponse.json(
        { success: false, error: 'New password must be different from your current password.' },
        { status: 400 }
      );
    }

    await connectDB();

    const user = await User.findById(sessionUser.id)
      || (sessionUser.email
        ? await User.findOne({ email: String(sessionUser.email).toLowerCase() })
        : null);

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Admin user account not found.' },
        { status: 404 }
      );
    }

    const isCurrentValid = verifyPassword(currentPassword, user.salt, user.passwordHash);
    if (!isCurrentValid) {
      return NextResponse.json(
        { success: false, error: 'Current password is incorrect.' },
        { status: 400 }
      );
    }

    const { hash, salt } = hashPassword(newPassword);
    user.passwordHash = hash;
    user.salt = salt;
    await user.save();

    // Rotate global session version so EVERY browser/device must log in again
    const newVersion = await bumpActiveSessionVersion();
    await clearSessionCookie();

    return NextResponse.json({
      success: true,
      message: 'Password updated successfully. All active sessions have been signed out.',
      sessionVersion: newVersion,
    });
  } catch (error: any) {
    console.error('[ChangePassword API Error]', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update password.' },
      { status: 500 }
    );
  }
}

