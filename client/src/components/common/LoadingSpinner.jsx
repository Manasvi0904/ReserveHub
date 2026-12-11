import './Common.css';

function LoadingSpinner({ fullPage = false, label = 'Loading...' }) {
  return (
    <div
      className={`spinner-wrap ${fullPage ? 'spinner-fullpage' : ''}`}
      role="status"
      aria-live="polite"
    >
      <div className="spinner-ring" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export default LoadingSpinner;
