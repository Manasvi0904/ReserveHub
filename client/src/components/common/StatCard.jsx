import './Common.css';

function StatCard({ label, value, icon: Icon, tone = 'blue' }) {
  return (
    <div className="card stat-card">
      {Icon && (
        <div className={`stat-icon stat-icon-${tone}`} aria-hidden="true">
          <Icon size={22} />
        </div>
      )}
      <div className="stat-content">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
      </div>
    </div>
  );
}

export default StatCard;
