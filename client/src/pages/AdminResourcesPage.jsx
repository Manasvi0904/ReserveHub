import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Plus, Search } from 'lucide-react';
import AlertBanner from '../components/common/AlertBanner.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import ResourceFormModal from '../components/resources/ResourceFormModal.jsx';
import * as resourceService from '../services/resourceService.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import {
  getCategoryImage,
  getCategoryLabel,
  RESOURCE_CATEGORY_OPTIONS,
} from '../utils/resourceMeta.js';
import './Resources.css';
import './AdminPages.css';

function AdminResourcesPage() {
  const [resources, setResources] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [activeFilter, setActiveFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [formState, setFormState] = useState({ isOpen: false, resource: null });
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [statusTarget, setStatusTarget] = useState(null);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);

  const parseIsActiveParam = (value) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return undefined;
  };

  const refreshResources = useCallback(async (category, activeVal) => {
    try {
      const data = await resourceService.listResources({
        category,
        isActive: parseIsActiveParam(activeVal),
      });
      setResources(Array.isArray(data?.resources) ? data.resources : []);
      setError('');
    } catch (err) {
      setError(extractErrorMessage(err, 'Unable to load resources.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    const loadInitial = async () => {
      try {
        const data = await resourceService.listResources({
          category: categoryFilter,
          isActive: parseIsActiveParam(activeFilter),
        });
        if (isMounted) {
          setResources(Array.isArray(data?.resources) ? data.resources : []);
          setError('');
        }
      } catch (err) {
        if (isMounted) {
          setError(extractErrorMessage(err, 'Unable to load resources.'));
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadInitial();
    return () => {
      isMounted = false;
    };
  }, [categoryFilter, activeFilter]);

  const filteredResources = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    if (!keyword) return resources;
    return resources.filter(
      (item) =>
        item.name.toLowerCase().includes(keyword) ||
        item.description.toLowerCase().includes(keyword),
    );
  }, [resources, searchQuery]);

  const handleSaveResource = async (payload) => {
    setIsSaving(true);
    setFormError('');
    setSuccessMsg('');
    try {
      if (formState.resource) {
        await resourceService.updateResource(formState.resource.id, payload);
        setSuccessMsg(`"${payload.name}" updated successfully.`);
      } else {
        await resourceService.createResource(payload);
        setSuccessMsg(`"${payload.name}" created successfully.`);
      }
      setFormState({ isOpen: false, resource: null });
      setIsLoading(true);
      await refreshResources(categoryFilter, activeFilter);
    } catch (err) {
      setFormError(extractErrorMessage(err, 'Unable to save resource.'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmToggleStatus = async () => {
    if (!statusTarget) return;

    const nextActive = !statusTarget.isActive;
    setIsTogglingStatus(true);
    setError('');
    setSuccessMsg('');
    try {
      await resourceService.updateResourceStatus(statusTarget.id, nextActive);
      setSuccessMsg(
        `"${statusTarget.name}" has been ${nextActive ? 'activated' : 'deactivated'}.`,
      );
      setStatusTarget(null);
      setIsLoading(true);
      await refreshResources(categoryFilter, activeFilter);
    } catch (err) {
      setStatusTarget(null);
      setError(extractErrorMessage(err, 'Unable to update resource active status.'));
    } finally {
      setIsTogglingStatus(false);
    }
  };

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Manage Resources</h1>
          <p className="page-subtitle">
            Add campus facilities, update details, or toggle active booking visibility.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setFormError('');
            setFormState({ isOpen: true, resource: null });
          }}
        >
          <Plus size={17} aria-hidden="true" />
          <span>Add Resource</span>
        </button>
      </header>

      <div className="admin-toolbar">
        <div className="search-input-wrap admin-toolbar-search">
          <Search size={17} className="search-icon" aria-hidden="true" />
          <label htmlFor="admin-resource-search" className="sr-only">
            Search resources
          </label>
          <input
            id="admin-resource-search"
            type="search"
            className="form-input search-input"
            placeholder="Search by name or description..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="admin-resource-category" className="sr-only">
            Filter by category
          </label>
          <select
            id="admin-resource-category"
            className="form-select admin-toolbar-select"
            value={categoryFilter}
            onChange={(e) => {
              setIsLoading(true);
              setError('');
              setCategoryFilter(e.target.value);
            }}
          >
            <option value="all">All Categories</option>
            {RESOURCE_CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="admin-resource-active" className="sr-only">
            Filter by active status
          </label>
          <select
            id="admin-resource-active"
            className="form-select admin-toolbar-select"
            value={activeFilter}
            onChange={(e) => {
              setIsLoading(true);
              setError('');
              setActiveFilter(e.target.value);
            }}
          >
            <option value="all">All Statuses</option>
            <option value="true">Active Only</option>
            <option value="false">Inactive Only</option>
          </select>
        </div>
      </div>

      {successMsg && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <AlertBanner
            variant="success"
            message={successMsg}
            onClose={() => setSuccessMsg('')}
          />
        </div>
      )}

      {error && (
        <div style={{ marginBottom: 'var(--space-4)' }}>
          <AlertBanner variant="error" message={error} onClose={() => setError('')} />
        </div>
      )}

      {isLoading ? (
        <LoadingSpinner label="Loading campus resources..." />
      ) : filteredResources.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No Matching Resources"
          description="Try changing your filters or add a new campus resource."
        />
      ) : (
        <div className="card table-card">
          <div className="table-wrapper">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Resource</th>
                  <th>Category</th>
                  <th>Capacity</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredResources.map((item) => {
                  const categoryLabel = getCategoryLabel(item.category);
                  return (
                    <tr key={item.id}>
                      <td>
                        <div className="resource-thumb-cell">
                          <img
                            src={getCategoryImage(item.category)}
                            alt=""
                            className="resource-thumb"
                          />
                          <div>
                            <strong>{item.name}</strong>
                            <div className="admin-list-sub">{item.description}</div>
                          </div>
                        </div>
                      </td>
                      <td>{categoryLabel}</td>
                      <td>{item.capacity}</td>
                      <td>
                        <StatusBadge status={item.isActive ? 'active' : 'inactive'} />
                      </td>
                      <td>
                        <div className="action-btn-group">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setFormError('');
                              setFormState({ isOpen: true, resource: item });
                            }}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className={`btn btn-sm ${
                              item.isActive ? 'btn-danger-outline' : 'btn-outline'
                            }`}
                            onClick={() => setStatusTarget(item)}
                          >
                            {item.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ResourceFormModal
        key={formState.resource?.id || (formState.isOpen ? 'create' : 'closed')}
        isOpen={formState.isOpen}
        initialResource={formState.resource}
        isBusy={isSaving}
        serverError={formError}
        onClearError={() => setFormError('')}
        onSubmit={handleSaveResource}
        onClose={() => {
          setFormError('');
          setFormState({ isOpen: false, resource: null });
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(statusTarget)}
        title={
          statusTarget?.isActive ? 'Deactivate Resource' : 'Activate Resource'
        }
        message={
          statusTarget?.isActive
            ? `Deactivating "${statusTarget.name}" hides it from faculty and club heads for new requests while preserving existing bookings.`
            : `Activate "${statusTarget?.name}" so approved faculty and club heads can browse and book it?`
        }
        confirmLabel={statusTarget?.isActive ? 'Deactivate' : 'Activate'}
        cancelLabel="Cancel"
        confirmVariant={statusTarget?.isActive ? 'danger' : 'primary'}
        isBusy={isTogglingStatus}
        onConfirm={handleConfirmToggleStatus}
        onCancel={() => setStatusTarget(null)}
      />
    </div>
  );
}

export default AdminResourcesPage;
