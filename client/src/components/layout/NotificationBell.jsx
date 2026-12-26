import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellOff, CheckCheck, ChevronLeft, ChevronRight } from 'lucide-react';
import * as notificationService from '../../services/notificationService.js';
import { formatRelativeTime } from '../../utils/dateTime.js';
import { extractErrorMessage } from '../../utils/errorUtils.js';
import AlertBanner from '../common/AlertBanner.jsx';
import LoadingSpinner from '../common/LoadingSpinner.jsx';
import './NotificationBell.css';

const POLL_INTERVAL_MS = 30000;
const PAGE_SIZE = 8;

function NotificationBell({ userId }) {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
    hasMore: false,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [markingId, setMarkingId] = useState('');
  const [error, setError] = useState('');

  const containerRef = useRef(null);
  const isOpenRef = useRef(isOpen);
  const pageRef = useRef(page);
  const activeUserRef = useRef(userId);
  const listSeqRef = useRef(0);
  const unreadSeqRef = useRef(0);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  useEffect(() => {
    activeUserRef.current = userId;
  }, [userId]);

  const fetchUnreadCount = useCallback(async () => {
    const requestUserId = activeUserRef.current;
    if (!requestUserId) return;
    const reqSeq = ++unreadSeqRef.current;
    try {
      const data = await notificationService.getUnreadCount();
      if (
        activeUserRef.current === requestUserId &&
        reqSeq === unreadSeqRef.current &&
        typeof data?.unreadCount === 'number'
      ) {
        setUnreadCount(data.unreadCount);
      }
    } catch {
      // Avoid noisy UI alerts on background unread-count polls.
    }
  }, []);

  const fetchNotifications = useCallback(async (targetPage = 1, { silent = false } = {}) => {
    const requestUserId = activeUserRef.current;
    if (!requestUserId) return;
    const reqSeq = ++listSeqRef.current;
    const unreadReqSeq = ++unreadSeqRef.current;
    if (!silent) {
      setIsLoading(true);
    }
    try {
      const data = await notificationService.listNotifications({
        page: targetPage,
        limit: PAGE_SIZE,
      });
      if (activeUserRef.current !== requestUserId || reqSeq !== listSeqRef.current) return;
      setNotifications(Array.isArray(data?.notifications) ? data.notifications : []);
      if (unreadReqSeq === unreadSeqRef.current && typeof data?.unreadCount === 'number') {
        setUnreadCount(data.unreadCount);
      }
      if (data?.pagination) {
        setPagination(data.pagination);
      }
      setError('');
    } catch (err) {
      if (activeUserRef.current === requestUserId && reqSeq === listSeqRef.current && !silent) {
        setError(extractErrorMessage(err, 'Unable to load notifications.'));
      }
    } finally {
      if (activeUserRef.current === requestUserId && reqSeq === listSeqRef.current && !silent) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!userId) {
      return undefined;
    }

    let isMounted = true;
    const reqSeq = ++unreadSeqRef.current;
    const syncInitialUnread = async () => {
      try {
        const data = await notificationService.getUnreadCount();
        if (
          isMounted &&
          activeUserRef.current === userId &&
          reqSeq === unreadSeqRef.current &&
          typeof data?.unreadCount === 'number'
        ) {
          setUnreadCount(data.unreadCount);
        }
      } catch {
        // Avoid noisy UI alerts on background unread-count polls.
      }
    };

    syncInitialUnread();
    const intervalId = setInterval(() => {
      if (isOpenRef.current) {
        fetchNotifications(pageRef.current, { silent: true });
      } else {
        fetchUnreadCount();
      }
    }, POLL_INTERVAL_MS);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
    };
  }, [userId, fetchUnreadCount, fetchNotifications]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleOutsideClick = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  const handleTogglePanel = () => {
    if (isOpen) {
      setIsOpen(false);
      return;
    }
    setPage(1);
    setError('');
    setIsOpen(true);
    fetchNotifications(1);
  };

  const handlePageChange = (nextPage) => {
    setPage(nextPage);
    fetchNotifications(nextPage);
  };

  const handleMarkOneRead = async (item) => {
    if (!item || item.isRead || markingId || isMarkingAll) return;

    const mutationUser = activeUserRef.current;
    const unreadMutSeq = ++unreadSeqRef.current;
    setMarkingId(item.id);
    setError('');
    try {
      const data = await notificationService.markNotificationAsRead(item.id);
      if (activeUserRef.current !== mutationUser) return;
      setNotifications((prev) =>
        prev.map((entry) =>
          entry.id === item.id ? { ...entry, isRead: true, readAt: data?.notification?.readAt } : entry,
        ),
      );
      if (unreadMutSeq === unreadSeqRef.current) {
        if (typeof data?.unreadCount === 'number') {
          setUnreadCount(data.unreadCount);
        } else {
          setUnreadCount((prev) => Math.max(0, prev - 1));
        }
      }
    } catch (err) {
      if (activeUserRef.current === mutationUser) {
        setError(extractErrorMessage(err, 'Unable to mark notification as read.'));
      }
    } finally {
      if (activeUserRef.current === mutationUser) {
        setMarkingId('');
      }
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || isMarkingAll || markingId) return;

    const mutationUser = activeUserRef.current;
    const unreadMutSeq = ++unreadSeqRef.current;
    listSeqRef.current += 1;
    setIsMarkingAll(true);
    setError('');
    try {
      const data = await notificationService.markAllNotificationsAsRead();
      if (activeUserRef.current !== mutationUser) return;
      setNotifications((prev) =>
        prev.map((entry) => (entry.isRead ? entry : { ...entry, isRead: true })),
      );
      if (unreadMutSeq === unreadSeqRef.current) {
        setUnreadCount(typeof data?.unreadCount === 'number' ? data.unreadCount : 0);
      }
    } catch (err) {
      if (activeUserRef.current === mutationUser) {
        setError(extractErrorMessage(err, 'Unable to mark all notifications as read.'));
      }
    } finally {
      if (activeUserRef.current === mutationUser) {
        setIsMarkingAll(false);
      }
    }
  };

  if (!userId) {
    return null;
  }

  return (
    <div className="notification-bell-wrapper" ref={containerRef}>
      <button
        type="button"
        className={`notification-bell-btn ${isOpen ? 'active' : ''}`}
        onClick={handleTogglePanel}
        aria-label={
          unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'
        }
        aria-expanded={isOpen}
        aria-haspopup="dialog"
      >
        <Bell size={19} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="notification-badge" aria-hidden="true">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          className="notification-panel"
          role="dialog"
          aria-label="Notifications"
        >
          <div className="notification-panel-header">
            <div className="notification-panel-title-group">
              <h2 className="notification-panel-title">Notifications</h2>
              {unreadCount > 0 && (
                <span className="notification-count-pill">{unreadCount} new</span>
              )}
            </div>

            <button
              type="button"
              className="notification-mark-all-btn"
              onClick={handleMarkAllRead}
              disabled={unreadCount === 0 || isMarkingAll}
            >
              <CheckCheck size={14} aria-hidden="true" />
              <span>{isMarkingAll ? 'Marking...' : 'Mark all read'}</span>
            </button>
          </div>

          {error && (
            <div className="notification-panel-alert">
              <AlertBanner
                variant="error"
                message={error}
                onClose={() => setError('')}
              />
            </div>
          )}

          <div className="notification-panel-body">
            {isLoading ? (
              <div className="notification-panel-state">
                <LoadingSpinner label="Loading notifications..." />
              </div>
            ) : notifications.length === 0 ? (
              <div className="notification-panel-state notification-empty">
                <BellOff size={26} aria-hidden="true" />
                <p className="notification-empty-title">You&apos;re all caught up</p>
                <p className="notification-empty-subtitle">
                  Account updates and booking notifications will appear here.
                </p>
              </div>
            ) : (
              <ul className="notification-list">
                {notifications.map((item) => (
                  <li
                    key={item.id}
                    className={`notification-item ${item.isRead ? 'read' : 'unread'}`}
                  >
                    <button
                      type="button"
                      className="notification-item-btn"
                      onClick={() => handleMarkOneRead(item)}
                      disabled={markingId === item.id}
                      aria-label={
                        item.isRead
                          ? `${item.title}: ${item.message}`
                          : `Mark unread notification as read: ${item.title}`
                      }
                    >
                      <span
                        className={`notification-unread-dot ${item.isRead ? 'is-read' : ''}`}
                        aria-hidden="true"
                      />
                      <div className="notification-item-content">
                        <div className="notification-item-top">
                          <span className="notification-item-title">{item.title}</span>
                          <span className="notification-item-time">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>
                        <p className="notification-item-message">{item.message}</p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {pagination.totalPages > 1 && (
            <div className="notification-panel-footer">
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => handlePageChange(page - 1)}
                disabled={page <= 1 || isLoading}
              >
                <ChevronLeft size={14} aria-hidden="true" />
                <span>Prev</span>
              </button>
              <span className="notification-page-info">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => handlePageChange(page + 1)}
                disabled={!pagination.hasMore || isLoading}
              >
                <span>Next</span>
                <ChevronRight size={14} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default NotificationBell;
