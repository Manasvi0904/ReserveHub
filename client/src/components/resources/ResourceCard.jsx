import { Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getCategoryImage, getCategoryLabel } from '../../utils/resourceMeta.js';
import StatusBadge from '../common/StatusBadge.jsx';

function ResourceCard({ resource }) {
  const categoryLabel = getCategoryLabel(resource.category);
  const imageSrc = getCategoryImage(resource.category);

  return (
    <article className="card resource-card">
      <div className="resource-media">
        <img
          src={imageSrc}
          alt={`${resource.name} (${categoryLabel})`}
          className="resource-img"
          loading="lazy"
        />
      </div>

      <div className="resource-body">
        <div className="resource-top-row">
          <h2 className="resource-name">{resource.name}</h2>
          <StatusBadge status={resource.isActive ? 'active' : 'inactive'} />
        </div>

        <span className="resource-category-pill">{categoryLabel}</span>

        <p className="resource-desc">{resource.description}</p>

        <div className="resource-meta-row">
          <span className="resource-capacity">
            <Users size={15} aria-hidden="true" />
            <span>Capacity: {resource.capacity}</span>
          </span>
          <span>Check date for slots</span>
        </div>

        <div className="resource-actions">
          {resource.isActive ? (
            <Link to={`/resources/${resource.id}/book`} className="btn btn-primary btn-full">
              Book Now
            </Link>
          ) : (
            <button type="button" className="btn btn-secondary btn-full" disabled>
              Unavailable
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export default ResourceCard;
