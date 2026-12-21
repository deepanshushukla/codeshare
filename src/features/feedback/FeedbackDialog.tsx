import { useEffect, useId, useState, type FormEvent } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ExternalLink } from 'lucide-react';
import {
  FEEDBACK_MAX_LENGTH,
  githubIssueUrl,
  sendFeedback,
  type FeedbackKind,
} from '../../lib/feedback';
import styles from './FeedbackDialog.module.scss';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // 'report': "Report this room" (phishing, malware, abuse) from a room's
  // menu. Same pipeline -- stored and emailed -- tagged so it stands out.
  mode?: 'feedback' | 'report';
};

export const REPORT_PREFIX = '[Room report]';

const KINDS: Array<{ value: FeedbackKind; label: string }> = [
  { value: 'bug', label: 'Bug' },
  { value: 'idea', label: 'Idea' },
  { value: 'other', label: 'Other' },
];

const PLACEHOLDER: Record<FeedbackKind, string> = {
  bug: 'What happened, and what did you expect?',
  idea: 'What would make CodeShare better for you?',
  other: 'Anything on your mind…',
};

/**
 * Send feedback to the maintainer: saved to Supabase and emailed (see
 * src/lib/feedback.ts). A GitHub link is offered too, for people who'd rather
 * track it in public.
 */
export default function FeedbackDialog({ open, onOpenChange, mode = 'feedback' }: Props) {
  const isReport = mode === 'report';
  const fieldId = useId();
  const [kind, setKind] = useState<FeedbackKind>('idea');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  // Honeypot: hidden from people, filled in by naive bots.
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  // Fresh form every time it opens after a successful send.
  useEffect(() => {
    if (open && sent) {
      setSent(false);
      setMessage('');
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const pageUrl = typeof window === 'undefined' ? undefined : window.location.href;

  async function handleSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (submitting) return;
    setError(null);
    if (website) {
      // Pretend it worked; don't tell a bot what tripped it.
      setSent(true);
      return;
    }
    setSubmitting(true);
    const result = await sendFeedback(
      isReport
        ? { kind: 'other', message: `${REPORT_PREFIX} ${pageUrl ?? ''}\n\n${message.trim()}`, email, pageUrl }
        : { kind, message, email, pageUrl },
    );
    setSubmitting(false);
    if (result.ok) setSent(true);
    else setError(result.error);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.content} aria-describedby={`${fieldId}-desc`}>
          <div className={styles.header}>
            <Dialog.Title className={styles.title}>{sent ? 'Thank you!' : isReport ? 'Report this room' : 'Send feedback'}</Dialog.Title>
            <Dialog.Close className={styles.close} aria-label="Close">
              <svg width="14" height="14" viewBox="0 0 24 24" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' }}>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </Dialog.Close>
          </div>

          {sent ? (
            <div className={styles.form}>
              <p id={`${fieldId}-desc`} className={styles.notice}>
                {isReport ? 'Thanks — the maintainer will review this room.' : 'Your feedback reached the maintainer.'}
                {email.trim() ? " If it needs a reply, you'll hear back by email." : ''}
              </p>
              <Dialog.Close className={styles.submit}>Done</Dialog.Close>
            </div>
          ) : (
            <form className={styles.form} onSubmit={handleSubmit}>
              <p id={`${fieldId}-desc`} className={styles.hint}>
                {isReport
                  ? 'Is this room phishing for passwords, spreading malware or abusive? Tell us and it will be reviewed.'
                  : 'Found a bug or have an idea? It goes straight to the person who builds CodeShare.'}
              </p>

              {!isReport && (
              <div className={styles.kinds} role="radiogroup" aria-label="Type of feedback">
                {KINDS.map((k) => (
                  <button
                    key={k.value}
                    type="button"
                    role="radio"
                    aria-checked={kind === k.value}
                    className={styles.kind}
                    onClick={() => setKind(k.value)}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              )}

              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${fieldId}-message`}>{isReport ? 'What’s wrong with it?' : 'Message'}</label>
                <textarea
                  id={`${fieldId}-message`}
                  className={`${styles.input} ${styles.textarea}`}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  placeholder={isReport ? 'e.g. it shows a fake Google login page' : PLACEHOLDER[kind]}
                  maxLength={FEEDBACK_MAX_LENGTH}
                  rows={5}
                  required
                  autoFocus
                />
              </div>

              <div className={styles.field}>
                <label className={styles.label} htmlFor={`${fieldId}-email`}>
                  Email <span className={styles.optional}>(optional, if you'd like a reply)</span>
                </label>
                <input
                  id={`${fieldId}-email`}
                  className={styles.input}
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  maxLength={320}
                  autoComplete="email"
                />
              </div>

              <input
                className={styles.honeypot}
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                value={website}
                onChange={(event) => setWebsite(event.target.value)}
              />

              {error && <p className={styles.error} role="alert">{error}</p>}

              <button type="submit" className={styles.submit} disabled={submitting || !message.trim()}>
                {submitting ? 'Sending…' : isReport ? 'Send report' : 'Send feedback'}
              </button>

{!isReport && (
              <a
                className={styles.github}
                href={githubIssueUrl(kind, message, pageUrl)}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} aria-hidden="true" />
                Or open an issue on GitHub
              </a>
              )}
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
