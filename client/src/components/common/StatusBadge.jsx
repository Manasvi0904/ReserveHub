import './Common.css';

const STATUS_MAP = {
  approved: { label: 'Approved', tone: 'success' },
  active: { label: 'Active', tone: 'success' },
  pending: { label: 'Pending', tone: 'warning' },
  rejected: { label: 'Rejected', tone: 'error' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
  completed: { label: 'Completed', tone: 'neutral' },
  inactive: { label: 'Inactive', tone: 'neutral' },
};

function StatusBadge({ status }) {
  const key = String(status || '').toLowerCase();
  const config = STATUS_MAP[key] || { label: status || 'Unknown', tone: 'neutral' };

  return (
    <span className={`status-badge status-badge-${config.tone}`}>
      <span className="status-dot" aria-hidden="true" />
      {config.label}
    </span>
  );
}

export default StatusBadge;
