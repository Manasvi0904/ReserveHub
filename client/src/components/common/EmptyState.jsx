import './Common.css';

function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="card empty-state">
      {Icon && (
        <div className="empty-state-icon" aria-hidden="true">
          <Icon size={24} />
        </div>
      )}
      <h3 className="empty-state-title">{title}</h3>
      {description && <p className="empty-state-desc">{description}</p>}
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

export default EmptyState;
