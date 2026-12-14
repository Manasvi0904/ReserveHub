import './Common.css';

function StatCard({ label, value, meta, icon: Icon, tone = 'blue', highlighted = false }) {
  return (
    <div className={`card stat-card${highlighted ? ' stat-card-highlight' : ''}`}>
      {Icon && (
        <div className={`stat-icon stat-icon-${tone}`} aria-hidden="true">
          <Icon size={22} />
        </div>
      )}
      <div className="stat-content">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{label}</div>
        {meta && <div className="stat-meta">{meta}</div>}
      </div>
    </div>
  );
}

export default StatCard;
