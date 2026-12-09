/**
 * Post-payment onboarding forms. Pure config, shared by server and client code.
 * A form with `url: null` is skipped by the sender until its real link is supplied.
 */
export type OnboardingFormKey =
  | 'illustration_brief'
  | 'book_cover'
  | 'formatting_publishing'
  | 'editing_proofreading';

export type OnboardingTrack = 'publishing' | 'ghostwriting' | 'audiobook' | 'marketing';

export interface OnboardingForm {
  key: OnboardingFormKey;
  title: string;
  url: string | null;
  description: string;
}

export const ONBOARDING_FORMS: Record<OnboardingFormKey, OnboardingForm> = {
  illustration_brief: {
    key: 'illustration_brief',
    title: 'Illustration Brief Form',
    url: 'https://docs.google.com/forms/d/e/1FAIpQLSdKGnKGOSzZuCk7RCJFMoagWsz2JbAfzsEkKmyGfQSbVDywcw/viewform',
    description: 'Tell our illustrators the style, characters and scenes you have in mind.',
  },
  book_cover: {
    key: 'book_cover',
    title: 'Book Cover Questionnaire',
    url: 'https://docs.google.com/forms/d/e/1FAIpQLSe9mMYKFqSXx1MYqK1vP2NqBAOa-As7IibtfoSen4oN-ZABhA/viewform',
    description: 'Share your cover vision so our designers can get started.',
  },
  formatting_publishing: {
    key: 'formatting_publishing',
    title: 'Book Formatting and Publishing Form',
    // TODO: real link pending from the client. It was a duplicate of the cover form, so it is held back.
    url: null,
    description: 'Your trim size, interior layout and publishing preferences.',
  },
  editing_proofreading: {
    key: 'editing_proofreading',
    title: 'Editing & Proofreading Form',
    url: 'https://docs.google.com/forms/d/e/1FAIpQLSepJNUOYidj4TuAh82vI_yN4vOBcJitkxJgsoC0JMoVXRZDfg/viewform',
    description: 'Your manuscript details and editing preferences.',
  },
};

const FORMS_BY_TRACK: Record<OnboardingTrack, OnboardingFormKey[]> = {
  publishing: ['editing_proofreading', 'book_cover', 'formatting_publishing'],
  ghostwriting: ['editing_proofreading', 'book_cover'],
  audiobook: [],
  marketing: ['book_cover'],
};

export function normalizeTrack(raw?: string | null): OnboardingTrack {
  const t = (raw || '').toLowerCase();
  if (t.includes('ghost')) return 'ghostwriting';
  if (t.includes('audio')) return 'audiobook';
  if (t.includes('market')) return 'marketing';
  return 'publishing';
}

/** Forms that apply to a service track. The illustration brief is added only for children's books. */
export function formsForTrack(track: OnboardingTrack, isChildrensBook = false): OnboardingForm[] {
  const keys = [...FORMS_BY_TRACK[track]];
  if (isChildrensBook && track !== 'audiobook') keys.unshift('illustration_brief');
  return keys.map((k) => ONBOARDING_FORMS[k]);
}
