import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Link } from 'react-router-dom';
import { FileCode2, FileArchive, FolderOpen, Gamepad2, Link2, LogIn, LogOut, Menu, MessageSquareText, Sparkles, Flag, Rocket } from 'lucide-react';
import type { SessionType } from './sessionType';
import type { RoomExportContent } from './exportActions';
import styles from './RoomMenu.module.scss';

const NEW_SESSION_LABEL: Record<SessionType, string> = {
  web: 'Start a new JS App',
  react: 'Start React App',
  python: 'Start Python Script',
};

type Props = {
  exportContent: RoomExportContent;
  themeName: string;
  onCopyLink: () => void;
  onPublish: () => void;
  onOpenTheme: () => void;
  onExport: (kind: 'html' | 'zip') => void;
  onNewSession: (type: SessionType) => void;
  onTakeBreak: () => void;
  onFeedback: () => void;
  onReport: () => void;
  // Account section. `accountLoading` hides it entirely until auth resolves,
  // so a logged-in visitor never sees a flash of "Log in".
  accountLoading: boolean;
  email: string | null;
  isAnonymous: boolean;
  onLogin: () => void;
  onLogout: () => void;
};

/**
 * The room's single secondary-actions menu, on every screen size: copy link,
 * theme, export, start another room, and the account. Everything that isn't
 * editing (tabs), presence, privacy or Run lives here, so the header stays
 * calm. One flat Radix menu, with no nested dropdowns inside it, so it can't
 * close itself under a nested portal's click.
 *
 * Every action that opens something longer-lived than the menu (theme drawer,
 * login modal) is owned by Header: menu content unmounts on select.
 */
export default function RoomMenu({
  exportContent,
  themeName,
  onCopyLink,
  onPublish,
  onOpenTheme,
  onExport,
  onNewSession,
  onTakeBreak,
  onFeedback,
  onReport,
  accountLoading,
  email,
  isAnonymous,
  onLogin,
  onLogout,
}: Props) {
  const currentType: SessionType = exportContent.sessionType ?? 'web';
  const otherTypes = (Object.keys(NEW_SESSION_LABEL) as SessionType[]).filter((type) => type !== currentType);

  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger className={styles.trigger} aria-label="Menu" title="Menu">
        <Menu size={18} aria-hidden="true" />
      </DropdownMenu.Trigger>
      {/* Portaled: inline it would sit behind CodeMirror's stacking context. */}
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={styles.content} sideOffset={8} align="end">
          <DropdownMenu.Item className={styles.item} onSelect={onCopyLink}>
            <Link2 size={15} aria-hidden="true" />
            Copy room link
          </DropdownMenu.Item>
          <DropdownMenu.Item className={styles.item} onSelect={onPublish}>
            <Rocket size={15} aria-hidden="true" />
            Publish
            <span className={styles.hint}>share to play</span>
          </DropdownMenu.Item>
          <DropdownMenu.Item className={styles.item} onSelect={onOpenTheme}>
            <span className={styles.swatch} aria-hidden="true" />
            Theme
            <span className={styles.hint}>{themeName}</span>
          </DropdownMenu.Item>

          <DropdownMenu.Separator className={styles.separator} />
          <DropdownMenu.Label className={styles.label}>Export</DropdownMenu.Label>
          <DropdownMenu.Item className={styles.item} onSelect={() => onExport('html')}>
            <FileCode2 size={15} aria-hidden="true" />
            HTML file
          </DropdownMenu.Item>
          <DropdownMenu.Item className={styles.item} onSelect={() => onExport('zip')}>
            <FileArchive size={15} aria-hidden="true" />
            Zip file
          </DropdownMenu.Item>

          <DropdownMenu.Separator className={styles.separator} />
          {otherTypes.map((type) => (
            <DropdownMenu.Item key={type} className={styles.item} onSelect={() => onNewSession(type)}>
              <Sparkles size={15} aria-hidden="true" />
              {NEW_SESSION_LABEL[type]}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Item className={styles.item} onSelect={onTakeBreak}>
            <Gamepad2 size={15} aria-hidden="true" />
            Take a break
            <span className={styles.hint}>game</span>
          </DropdownMenu.Item>
          <DropdownMenu.Item className={styles.item} onSelect={onFeedback}>
            <MessageSquareText size={15} aria-hidden="true" />
            Send feedback
          </DropdownMenu.Item>
          <DropdownMenu.Item className={styles.item} onSelect={onReport}>
            <Flag size={15} aria-hidden="true" />
            Report this room
          </DropdownMenu.Item>

          {!accountLoading && (
            <>
              <DropdownMenu.Separator className={styles.separator} />
              {isAnonymous ? (
                <DropdownMenu.Item className={styles.item} onSelect={onLogin}>
                  <LogIn size={15} aria-hidden="true" />
                  Log in
                </DropdownMenu.Item>
              ) : (
                <>
                  {email && (
                    <DropdownMenu.Label className={styles.email} title={email}>
                      {email}
                    </DropdownMenu.Label>
                  )}
                  <DropdownMenu.Item className={styles.item} asChild>
                    <Link to="/my-rooms">
                      <FolderOpen size={15} aria-hidden="true" />
                      My Rooms
                    </Link>
                  </DropdownMenu.Item>
                  <DropdownMenu.Item className={styles.item} onSelect={onLogout}>
                    <LogOut size={15} aria-hidden="true" />
                    Log out
                  </DropdownMenu.Item>
                </>
              )}
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
