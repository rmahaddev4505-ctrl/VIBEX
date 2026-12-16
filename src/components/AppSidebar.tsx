import React, { useState } from 'react';
import {
  Atom,
  BookOpen,
  Check,
  Copy,
  Download,
  Lock,
  LogOut,
  PanelLeftClose,
  Pin,
  PinOff,
  Search,
  Smartphone,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ChatSession, WorkspaceView } from '../types';
import type { PhoneHubTab } from './PhoneAccessHubModal';
import { extractUnauthorizedAuthHost } from '../firebase';
import {
  buildChatHistoryPdfBlob,
  buildExportFilename,
  triggerBlobDownload,
} from '../lib/exportReports';

export interface WorkspaceNavItem {
  id: WorkspaceView;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}

interface AppSidebarProps {
  activeView: WorkspaceView;
  sessions: ChatSession[];
  filteredSessions: ChatSession[];
  activeSessionId?: string;
  sessionSearch: string;
  firebaseUser: User | null;
  authReady: boolean;
  authBusy: boolean;
  authNotice: string | null;
  isOnline: boolean;
  cloudSynced: boolean;
  hasPasscode: boolean;
  onNewSession: () => void;
  onSelectView: (view: WorkspaceView) => void;
  onSelectSession: (sessionId: string) => void;
  onTogglePinSession: (sessionId: string) => void;
  onDeleteSession: (sessionId: string) => void;
  onSearchChange: (value: string) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onDismissAuthNotice?: () => void;
  onOpenHub: (tab: PhoneHubTab) => void;
  onLockVault: () => void;
  onCollapseSidebar?: () => void;
}

const SIDEBAR_LINKS: { id: WorkspaceView; label: string; icon: React.ReactNode }[] = [
  { id: 'quantum-lab', label: 'Quantum Lab', icon: <Atom className="h-4 w-4" /> },
  { id: 'security', label: 'Library', icon: <BookOpen className="h-4 w-4" /> },
  { id: 'apk-builder', label: 'Android APK', icon: <Smartphone className="h-4 w-4" /> },
];

export const AppSidebar: React.FC<AppSidebarProps> = ({
  activeView,
  sessions,
  filteredSessions,
  activeSessionId,
  sessionSearch,
  firebaseUser,
  authReady,
  authBusy,
  authNotice,
  isOnline,
  cloudSynced,
  hasPasscode,
  onNewSession,
  onSelectView,
  onSelectSession,
  onTogglePinSession,
  onDeleteSession,
  onSearchChange,
  onSignIn,
  onSignOut,
  onDismissAuthNotice,
  onOpenHub,
  onLockVault,
  onCollapseSidebar,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [copiedAuthHost, setCopiedAuthHost] = useState(false);
  const unauthorizedHost = extractUnauthorizedAuthHost(authNotice);

  const pinnedSessions = filteredSessions.filter((s) => s.pinned);
  const recentSessions = filteredSessions.filter((s) => !s.pinned);

  const renderSessionRow = (session: ChatSession) => {
    const isCurrent = activeView === 'chat' && session.id === activeSessionId;
    return (
      <div
        key={session.id}
        className={`group flex items-center gap-1 rounded-xl px-3 py-2 text-[13px] transition-colors duration-150 ${
          isCurrent
            ? 'bg-[var(--vb-elevated)] font-medium text-[var(--vb-text)]'
            : 'text-[var(--vb-text)]/85 hover:bg-[var(--vb-elevated)]/70 hover:text-[var(--vb-text)]'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectSession(session.id)}
          className="min-w-0 flex-1 truncate text-left"
        >
          {session.title}
        </button>

        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            onClick={() => onTogglePinSession(session.id)}
            aria-label={session.pinned ? `Unpin ${session.title}` : `Pin ${session.title}`}
            title={session.pinned ? 'Unpin' : 'Pin chat'}
            className="rounded-md p-1 text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-border)] hover:text-[var(--vb-text)]"
          >
            {session.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => onDeleteSession(session.id)}
            aria-label={`Delete session ${session.title}`}
            title="Delete chat"
            className="rounded-md p-1 text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-danger-soft)] hover:text-[var(--vb-danger-text)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  };

  const userInitials = (firebaseUser?.displayName || firebaseUser?.email || 'M')
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex h-full flex-col bg-[var(--vb-bg)] text-[var(--vb-text)] select-none">
      {/* Top Brand + Search + Collapse Row */}
      <div className="flex items-center justify-between px-4 pt-3.5 pb-2">
        <button
          type="button"
          onClick={() => onSelectView('chat')}
          className="flex items-center gap-2 text-[16px] font-semibold tracking-tight text-[var(--vb-text)] transition-opacity hover:opacity-80"
        >
          <img
            src="/assets/aistudio/vibex_grok_3d_redesigned_v_d3da4192.jpeg"
            alt="Vibex app icon"
            className="h-6 w-6 rounded-md object-cover"
          />
          <span>Vibex</span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setSearchOpen((prev) => {
                if (prev) onSearchChange('');
                return !prev;
              });
            }}
            aria-label="Search chats"
            title="Search chats"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
          >
            {searchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
          </button>
          {onCollapseSidebar && (
            <button
              type="button"
              onClick={onCollapseSidebar}
              aria-label="Close sidebar"
              title="Close sidebar"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Search Input */}
      {searchOpen && (
        <div className="vb-fade-up px-3 pb-2">
          <input
            type="search"
            autoFocus
            value={sessionSearch}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search chats..."
            aria-label="Search chats"
            className="w-full rounded-xl border border-[var(--vb-border)] bg-[var(--vb-input)] px-3 py-1.5 text-xs text-[var(--vb-text)] placeholder-[var(--vb-muted)] outline-none focus:border-[var(--vb-accent)]"
          />
        </div>
      )}

      {/* Primary Action + Clean Flat Nav Links */}
      <div className="space-y-0.5 px-2.5 pt-1 pb-2">
        <button
          type="button"
          onClick={onNewSession}
          aria-label="New chat"
          className="flex w-full items-center gap-2.5 rounded-xl bg-[var(--vb-elevated)] px-3 py-2 text-[13.5px] font-medium text-[var(--vb-text)] transition-colors duration-150 hover:bg-[var(--vb-border)]"
        >
          <SquarePen className="h-4 w-4 text-[var(--vb-text)]/90" />
          <span>New chat</span>
        </button>

        <nav aria-label="Primary Workspace" className="space-y-0.5 pt-1">
          {SIDEBAR_LINKS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] font-normal whitespace-nowrap transition-colors duration-150 ${
                  active
                    ? 'bg-[var(--vb-elevated)] font-medium text-[var(--vb-text)]'
                    : 'text-[var(--vb-text)]/85 hover:bg-[var(--vb-elevated)]/70 hover:text-[var(--vb-text)]'
                }`}
              >
                <span className="text-[var(--vb-text)]/80">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            data-testid="sidebar-install-app-btn"
            onClick={() => onOpenHub('install')}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13.5px] font-normal whitespace-nowrap text-[var(--vb-text)]/85 transition-colors duration-150 hover:bg-[var(--vb-elevated)]/70 hover:text-[var(--vb-text)]"
          >
            <Download className="h-4 w-4 text-[var(--vb-text)]/80" />
            <span>Install App</span>
          </button>
        </nav>
      </div>

      {/* Scrollable Pinned + Recents History */}
      <div
        data-testid="encrypted-sessions-list"
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2.5 py-2"
      >
        {pinnedSessions.length > 0 && (
          <div>
            <div className="px-3 pb-1.5 text-[11px] font-medium text-[var(--vb-muted)]">
              Pinned
            </div>
            <div className="space-y-0.5">{pinnedSessions.map(renderSessionRow)}</div>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between px-3 pb-1.5">
            <span className="text-[11px] font-medium text-[var(--vb-muted)]">Recents</span>
            {sessions.length > 0 && (
              <button
                type="button"
                data-testid="sidebar-export-history-btn"
                onClick={() => {
                  const blob = buildChatHistoryPdfBlob(sessions);
                  triggerBlobDownload(blob, buildExportFilename('vibex-chat-history', 'all', 'pdf'));
                }}
                aria-label="Export chat history PDF"
                title="Export chat history (.pdf)"
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium text-[var(--vb-muted)] transition-colors hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
              >
                <Download className="h-3 w-3" />
                <span>Export</span>
              </button>
            )}
          </div>
          {recentSessions.length === 0 ? (
            <p className="px-3 py-2 text-xs text-[var(--vb-muted)]">No chats yet.</p>
          ) : (
            <div className="space-y-0.5">{recentSessions.map(renderSessionRow)}</div>
          )}
        </div>
      </div>

      {/* Bottom Profile Row (ChatGPT-style clean account trigger) */}
      <div className="relative border-t border-[var(--vb-border-subtle)] px-2.5 py-2.5">
        {accountMenuOpen && firebaseUser && (
          <div className="vb-pop-in absolute right-2.5 bottom-full left-2.5 mb-2 space-y-1 rounded-2xl border border-[var(--vb-border)] bg-[var(--vb-input)] p-1.5 shadow-2xl">
            <div className="px-2.5 py-1.5 text-[11px] text-[var(--vb-muted)]">
              <div className="truncate font-medium text-[var(--vb-text)]">
                {firebaseUser.email}
              </div>
              <div>{isOnline ? (cloudSynced ? 'Cloud vault synced' : 'Syncing...') : 'Offline'}</div>
            </div>
            {hasPasscode && (
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen(false);
                  onLockVault();
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--vb-text)] transition-colors hover:bg-[var(--vb-elevated)]"
              >
                <Lock className="h-3.5 w-3.5 text-[var(--vb-muted)]" />
                <span>Lock Vault</span>
              </button>
            )}
            <button
              type="button"
              data-testid="google-signout-btn"
              disabled={authBusy}
              onClick={() => {
                setAccountMenuOpen(false);
                onSignOut();
              }}
              className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-xs font-medium text-[var(--vb-danger-text)] transition-colors hover:bg-[var(--vb-danger-soft)] disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign out</span>
            </button>
          </div>
        )}

        <div data-testid="firebase-auth-card">
          {firebaseUser ? (
            <button
              type="button"
              onClick={() => setAccountMenuOpen((v) => !v)}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors duration-150 hover:bg-[var(--vb-elevated)]"
            >
              {firebaseUser.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt={firebaseUser.displayName || 'Account avatar'}
                  referrerPolicy="no-referrer"
                  className="h-7 w-7 shrink-0 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-black">
                  {userInitials}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-[var(--vb-text)]">
                  {firebaseUser.displayName || 'Vibex User'}
                </div>
                <div className="truncate text-[11px] text-[var(--vb-muted)]">
                  {isOnline ? (cloudSynced ? 'Synced' : 'Free') : 'Offline'}
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              data-testid="google-signin-btn"
              disabled={authBusy || !authReady}
              onClick={onSignIn}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors duration-150 hover:bg-[var(--vb-elevated)] disabled:opacity-50"
            >
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-black">
                V
              </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-[var(--vb-text)]">
                    {authBusy ? 'Signing in...' : 'Sign in with Google'}
                  </div>
                  <div className="truncate text-[11px] text-[var(--vb-muted)]">
                    Open access · Optional sync
                  </div>
                </div>
              </button>
          )}

          {authNotice && (
            <div
              data-testid="auth-notice"
              className="mt-2 rounded-xl border border-[var(--vb-border)] bg-[var(--vb-surface)] px-2.5 py-2 text-[11px] leading-snug text-[var(--vb-muted)]"
            >
              <div className="flex items-start justify-between gap-1.5">
                <p className="min-w-0 flex-1 text-[var(--vb-danger-text)]">{authNotice}</p>
                {onDismissAuthNotice && (
                  <button
                    type="button"
                    onClick={onDismissAuthNotice}
                    aria-label="Dismiss auth notice"
                    className="shrink-0 rounded p-0.5 text-[var(--vb-muted)] hover:bg-[var(--vb-elevated)] hover:text-[var(--vb-text)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              {unauthorizedHost && (
                <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[var(--vb-border-subtle)] pt-1.5">
                  <span className="truncate font-mono text-[10px] text-[var(--vb-muted)]">
                    {unauthorizedHost}
                  </span>
                  <button
                    type="button"
                    data-testid="copy-auth-domain-btn"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(unauthorizedHost)
                        .then(() => {
                          setCopiedAuthHost(true);
                          window.setTimeout(() => setCopiedAuthHost(false), 1800);
                        })
                        .catch(() => {});
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[var(--vb-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--vb-text)] hover:bg-[var(--vb-border)]"
                  >
                    {copiedAuthHost ? (
                      <>
                        <Check className="h-2.5 w-2.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-2.5 w-2.5" />
                        <span>Copy host</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
