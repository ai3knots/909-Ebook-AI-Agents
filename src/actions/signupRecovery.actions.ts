'use server';

import { revalidatePath } from 'next/cache';
import { fail, ok, type ActionResult } from '@/lib/shared';
import {
  runSignupRecoverySweep,
  type SignupRecoveryResult,
} from '@/services/lead/signupRecovery.service';

/** "Recover now": dials one batch of never-called website sign-ups inside their calling hours. */
export async function runSignupRecoveryNowAction(): Promise<ActionResult<SignupRecoveryResult>> {
  try {
    const result = await runSignupRecoverySweep();
    try {
      revalidatePath('/signup-leads');
    } catch {}
    return ok(result);
  } catch (error: unknown) {
    return fail(error, 'Failed to run sign-up recovery');
  }
}
