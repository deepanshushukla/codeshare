import { ensureAnonymousSession, supabase } from './supabase';

export type FeedbackKind = 'bug' | 'idea' | 'other';

export type FeedbackInput = {
  kind: FeedbackKind;
  message: string;
  email?: string;
  // Filled in by the form; where the visitor was when they wrote it.
  pageUrl?: string;
};

export type FeedbackResult = { ok: true } | { ok: false; error: string };

export const FEEDBACK_MAX_LENGTH = 4000;

export const GITHUB_ISSUES_URL = 'https://github.com/deepanshushukla/codeshare/issues/new';

/**
 * Stores the message in Postgres (the record that matters), then asks
 * api/feedback to email it. The email is best effort: once the row is saved
 * the visitor has succeeded, whatever happens to the notification.
 */
export async function sendFeedback(input: FeedbackInput): Promise<FeedbackResult> {
  const message = input.message.trim();
  if (!message) return { ok: false, error: 'Write a message first.' };

  try {
    await ensureAnonymousSession();
    const { data: id, error } = await supabase.rpc('submit_feedback', {
      p_kind: input.kind,
      p_message: message.slice(0, FEEDBACK_MAX_LENGTH),
      p_email: input.email?.trim() || null,
      p_page_url: input.pageUrl ?? null,
      p_user_agent: typeof navigator === 'undefined' ? null : navigator.userAgent,
    });
    if (error || typeof id !== 'string') {
      if (error?.message?.includes('rate limited')) {
        return { ok: false, error: "You've sent a lot of feedback recently. Try again in a bit." };
      }
      return { ok: false, error: "Couldn't send your feedback. Please try again." };
    }
    void notify(id);
    return { ok: true };
  } catch {
    return { ok: false, error: "Couldn't send your feedback. Check your connection and try again." };
  }
}

async function notify(id: string): Promise<void> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id }),
      keepalive: true,
    });
  } catch {
    // The message is already stored; a missed email isn't the visitor's problem.
  }
}

/** A prefilled "new issue" link, for people who'd rather file it on GitHub. */
export function githubIssueUrl(kind: FeedbackKind, message: string, pageUrl?: string): string {
  const title = message.trim().split('\n')[0].slice(0, 80);
  const body = [
    message.trim(),
    '',
    '---',
    pageUrl ? `Page: ${pageUrl}` : null,
    typeof navigator === 'undefined' ? null : `Browser: ${navigator.userAgent}`,
  ]
    .filter((line) => line !== null)
    .join('\n');
  const params = new URLSearchParams({ title, body });
  if (kind === 'bug') params.set('labels', 'bug');
  else if (kind === 'idea') params.set('labels', 'enhancement');
  return `${GITHUB_ISSUES_URL}?${params.toString()}`;
}
