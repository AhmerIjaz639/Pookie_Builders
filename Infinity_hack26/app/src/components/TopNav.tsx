import { useEffect, useState, type ReactNode } from 'react';
import {
  Bell,
  CalendarCheck,
  CalendarDays,
  ClipboardList,
  HeartPulse,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Stethoscope,
  UserRound,
  X,
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import type { ClinicInfo, NotificationItem, UserProfile } from '../types/shifacare';

export interface NavItem {
  id: string;
  label: string;
}

interface TopNavProps {
  items: NavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  onLogout: () => void;
  loggingOut?: boolean;
  user: UserProfile;
  clinic: ClinicInfo;
  children: ReactNode;
}

const NAV_ICONS = {
  dashboard: LayoutDashboard,
  schedule: CalendarCheck,
  assistant: MessageCircle,
  appointments: CalendarCheck,
  doctors: Stethoscope,
  profile: UserRound,
  history: ClipboardList,
} as const;

export function TopNav({
  items,
  activeId,
  onSelect,
  onLogout,
  loggingOut,
  user,
  clinic,
  children,
}: TopNavProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [readIds, setReadIds] = useState<string[]>([]);
  const activeLabel = items.find((item) => item.id === activeId)?.label ?? 'Dashboard';
  const unreadCount = notifications.filter((item) => !readIds.includes(item.id)).length;
  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

  useEffect(() => {
    let active = true;
    const loadNotifications = async () => {
      try {
        const result = await apiClient.getNotifications();
        if (active) {
          setNotifications(result.notifications);
          setNotificationError(null);
        }
      } catch {
        if (active) setNotificationError('Notifications could not be loaded. Please retry.');
      }
    };

    void loadNotifications();
    const intervalId = window.setInterval(loadNotifications, 60_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  function toggleNotifications() {
    const willOpen = !notificationsOpen;
    setNotificationsOpen(willOpen);
    if (willOpen) {
      setReadIds((current) => [...new Set([...current, ...notifications.map((item) => item.id)])]);
    }
  }

  return (
    <div className="shifa-layout">
      <aside className={`shifa-sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="shifa-brand">
          <div className="shifa-brand-mark">
            <HeartPulse size={20} aria-hidden="true" />
          </div>
          <div>
            <div className="shifa-brand-name">ShifaCare</div>
            <div className="shifa-brand-sub">Family clinic</div>
          </div>
          <button
            type="button"
            className="shifa-close-menu"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="shifa-workspace-label">Workspace</div>
        <nav className="shifa-nav" aria-label="Workspace navigation">
          {items.map((item) => {
            const Icon = NAV_ICONS[item.id as keyof typeof NAV_ICONS] ?? LayoutDashboard;
            return (
              <button
                key={item.id}
                type="button"
                className={activeId === item.id ? 'active' : ''}
                aria-current={activeId === item.id ? 'page' : undefined}
                onClick={() => {
                  onSelect(item.id);
                  setMobileOpen(false);
                }}
              >
                <Icon size={17} aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="shifa-sidebar-bottom">
          <div className="shifa-clinic-status">
            <small>CLINIC STATUS</small>
            <strong><span className="shifa-online-dot" />Open for appointments</strong>
            <small>{clinic.location} · {clinic.timezone}</small>
          </div>
          <div className="shifa-user-mini">
            <div className="shifa-avatar">{initials}</div>
            <div className="shifa-user-copy">
              <strong>{user.name}</strong>
              <small>{user.role === 'reception' ? 'Reception team' : `${user.role} account`}</small>
            </div>
          </div>
        </div>
      </aside>

      <div className="shifa-main">
        <header className="shifa-topbar">
          <div className="shifa-topbar-left">
            <button
              type="button"
              className="shifa-menu-button"
              aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
              onClick={() => setMobileOpen((open) => !open)}
            >
              <Menu size={18} />
            </button>
            <div className="shifa-breadcrumb">
              ShifaCare <span>/</span> <strong>{activeLabel}</strong>
            </div>
          </div>
          <div className="shifa-topbar-actions">
            <div className="shifa-date-pill">
              <CalendarDays size={15} aria-hidden="true" />
              <span>{clinic.todayDisplay}</span>
            </div>
            <div className="shifa-notification-wrap">
              <button
                type="button"
                className="shifa-icon-button"
                aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
                aria-expanded={notificationsOpen}
                onClick={toggleNotifications}
              >
                <Bell size={16} aria-hidden="true" />
                {unreadCount > 0 && <span className="shifa-notification-dot" />}
              </button>
              {notificationsOpen && (
                <section className="shifa-notification-popover" aria-label="Notifications">
                  <div className="shifa-notification-heading">
                    <div>
                      <strong>Notifications</strong>
                      <small>Upcoming visits and recent activity</small>
                    </div>
                    <button type="button" aria-label="Close notifications" onClick={() => setNotificationsOpen(false)}>
                      <X size={16} />
                    </button>
                  </div>
                  {notificationError ? (
                    <div className="shifa-notification-empty" role="alert">
                      {notificationError}
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const result = await apiClient.getNotifications();
                            setNotifications(result.notifications);
                            setNotificationError(null);
                          } catch {
                            setNotificationError('Notifications could not be loaded. Please retry.');
                          }
                        }}
                      >
                        Retry
                      </button>
                    </div>
                  ) : notifications.length ? (
                    <div className="shifa-notification-list">
                      {notifications.map((item) => (
                        <article key={item.id} className="shifa-notification-item">
                          <span className={`shifa-notification-type ${item.kind}`}>
                            {item.kind === 'upcoming' ? <CalendarCheck size={14} /> : <ClipboardList size={14} />}
                          </span>
                          <div>
                            <strong>{item.title}</strong>
                            <p>{item.detail}</p>
                            <small>{item.timestamp}</small>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="shifa-notification-empty">You’re all caught up. No upcoming appointments or recent changes.</p>
                  )}
                </section>
              )}
            </div>
            <button
              type="button"
              className="shifa-logout-button"
              aria-label={loggingOut ? 'Signing out' : 'Logout'}
              onClick={onLogout}
              disabled={loggingOut}
            >
              <LogOut size={15} aria-hidden="true" />
              <span>{loggingOut ? 'Signing out…' : 'Logout'}</span>
            </button>
          </div>
        </header>
        <main className="shifa-content">{children}</main>
      </div>
    </div>
  );
}
