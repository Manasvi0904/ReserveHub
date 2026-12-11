import { useEffect, useMemo, useState } from 'react';
import { Building2, Search } from 'lucide-react';
import AlertBanner from '../components/common/AlertBanner.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import ResourceCard from '../components/resources/ResourceCard.jsx';
import * as resourceService from '../services/resourceService.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import { RESOURCE_CATEGORY_OPTIONS } from '../utils/resourceMeta.js';
import './Resources.css';

function ResourcesPage() {
  const [resources, setResources] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let isMounted = true;

    const fetchResources = async () => {
      try {
        const data = await resourceService.listResources({ category: selectedCategory });
        if (isMounted) {
          setResources(Array.isArray(data?.resources) ? data.resources : []);
          setError('');
        }
      } catch (err) {
        if (isMounted) {
          setError(extractErrorMessage(err, 'Unable to load campus resources.'));
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    fetchResources();
    return () => {
      isMounted = false;
    };
  }, [selectedCategory]);

  const handleCategoryChange = (nextCategory) => {
    setIsLoading(true);
    setError('');
    setSelectedCategory(nextCategory);
  };

  const filteredResources = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    if (!keyword) {
      return resources;
    }

    return resources.filter(
      (item) =>
        item.name.toLowerCase().includes(keyword) ||
        item.description.toLowerCase().includes(keyword) ||
        item.category.toLowerCase().includes(keyword),
    );
  }, [resources, searchQuery]);

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Resources</h1>
          <p className="page-subtitle">
            Browse active campus spaces and verify date-specific slot availability before booking.
          </p>
        </div>
      </header>

      <div className="resources-toolbar">
        <div className="search-input-wrap">
          <Search size={17} className="search-icon" aria-hidden="true" />
          <label htmlFor="resource-search" className="sr-only">
            Search resources
          </label>
          <input
            id="resource-search"
            type="search"
            className="form-input search-input"
            placeholder="Search resources by name or description..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="resource-category-filter" className="sr-only">
            Filter by category
          </label>
          <select
            id="resource-category-filter"
            className="form-select"
            value={selectedCategory}
            onChange={(e) => handleCategoryChange(e.target.value)}
          >
            <option value="all">All Categories</option>
            {RESOURCE_CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: 'var(--space-6)' }}>
          <AlertBanner variant="error" message={error} onClose={() => setError('')} />
        </div>
      )}

      {isLoading ? (
        <LoadingSpinner label="Loading active resources..." />
      ) : filteredResources.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No Matching Resources"
          description="Try selecting a different category or clearing your search filter."
          action={
            (selectedCategory !== 'all' || searchQuery) && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  handleCategoryChange('all');
                  setSearchQuery('');
                }}
              >
                Clear Filters
              </button>
            )
          }
        />
      ) : (
        <section className="resources-grid" aria-label="Resource catalog">
          {filteredResources.map((resource) => (
            <ResourceCard key={resource.id} resource={resource} />
          ))}
        </section>
      )}
    </div>
  );
}

export default ResourcesPage;
