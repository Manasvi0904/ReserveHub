import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { RESOURCE_CATEGORY_OPTIONS } from '../../utils/resourceMeta.js';
import AlertBanner from '../common/AlertBanner.jsx';

function ResourceFormModal({
  isOpen,
  initialResource,
  isBusy,
  serverError,
  onClearError,
  onSubmit,
  onClose,
}) {
  const isEditing = Boolean(initialResource);
  const [name, setName] = useState(initialResource?.name || '');
  const [category, setCategory] = useState(initialResource?.category || 'meeting-room');
  const [capacity, setCapacity] = useState(
    initialResource?.capacity !== undefined ? String(initialResource.capacity) : '10',
  );
  const [description, setDescription] = useState(initialResource?.description || '');
  const [isActive, setIsActive] = useState(
    initialResource?.isActive !== undefined ? initialResource.isActive : true,
  );
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isBusy) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isBusy, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleFormSubmit = (event) => {
    event.preventDefault();
    setLocalError('');
    if (onClearError) onClearError();

    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    const parsedCapacity = Number(capacity);

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      setLocalError('Resource name must be between 2 and 100 characters.');
      return;
    }
    if (!Number.isInteger(parsedCapacity) || parsedCapacity < 1) {
      setLocalError('Capacity must be a whole integer of at least 1.');
      return;
    }
    if (trimmedDesc.length === 0 || trimmedDesc.length > 500) {
      setLocalError('Description is required and cannot exceed 500 characters.');
      return;
    }

    const payload = {
      name: trimmedName,
      category,
      capacity: parsedCapacity,
      description: trimmedDesc,
      ...(!isEditing ? { isActive } : {}),
    };

    onSubmit(payload);
  };

  const activeError = localError || serverError;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="resource-form-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div className="modal-card modal-card-wide">
        <div className="modal-header">
          <h3 id="resource-form-title" className="modal-title">
            {isEditing ? 'Edit Resource' : 'Add New Resource'}
          </h3>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            disabled={isBusy}
            aria-label="Close modal"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {activeError && (
          <div style={{ marginTop: 'var(--space-3)' }}>
            <AlertBanner
              variant="error"
              message={activeError}
              onClose={() => {
                setLocalError('');
                if (onClearError) onClearError();
              }}
            />
          </div>
        )}

        <form className="form-stack" style={{ marginTop: 'var(--space-4)' }} onSubmit={handleFormSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="res-form-name" className="form-label">
              Resource Name
            </label>
            <input
              id="res-form-name"
              type="text"
              className="form-input"
              maxLength={100}
              placeholder="e.g., Seminar Hall B"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="admin-two-col">
            <div className="form-group">
              <label htmlFor="res-form-category" className="form-label">
                Category
              </label>
              <select
                id="res-form-category"
                className="form-select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {RESOURCE_CATEGORY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="res-form-capacity" className="form-label">
                Capacity
              </label>
              <input
                id="res-form-capacity"
                type="number"
                min={1}
                step={1}
                className="form-input"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="res-form-description" className="form-label">
              Description
            </label>
            <textarea
              id="res-form-description"
              className="form-textarea"
              rows={3}
              maxLength={500}
              placeholder="Describe room equipment, seating, and intended academic usage..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
            />
            <span className="form-helper">{description.trim().length} / 500 characters</span>
          </div>

          {!isEditing && (
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              <span>Active immediately (visible for faculty and club head booking)</span>
            </label>
          )}

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={isBusy}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isBusy}>
              {isBusy
                ? 'Saving...'
                : isEditing
                  ? 'Save Changes'
                  : 'Create Resource'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ResourceFormModal;
