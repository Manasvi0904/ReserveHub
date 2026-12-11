import { AlertCircle, CheckCircle2, Info, AlertTriangle, X } from 'lucide-react';
import './Common.css';

const VARIANT_ICONS = {
  error: AlertCircle,
  success: CheckCircle2,
  warning: AlertTriangle,
  info: Info,
};

function AlertBanner({ variant = 'info', message, onClose, className = '' }) {
  if (!message) {
    return null;
  }

  const Icon = VARIANT_ICONS[variant] || Info;

  return (
    <div
      className={`alert alert-${variant} ${className}`.trim()}
      role={variant === 'error' ? 'alert' : 'status'}
    >
      <div className="alert-body">
        <Icon className="alert-icon" size={18} aria-hidden="true" />
        <div>{message}</div>
      </div>
      {onClose && (
        <button
          type="button"
          className="alert-close"
          onClick={onClose}
          aria-label="Dismiss notification"
        >
          <X size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export default AlertBanner;
