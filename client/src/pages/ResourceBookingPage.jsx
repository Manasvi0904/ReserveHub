import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CalendarClock, Users } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import AlertBanner from '../components/common/AlertBanner.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import * as bookingService from '../services/bookingService.js';
import * as resourceService from '../services/resourceService.js';
import { formatIstTime, formatIstTimeSlot, getTodayIstDateString } from '../utils/dateTime.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import { getCategoryImage, getCategoryLabel } from '../utils/resourceMeta.js';
import './BookingPage.css';

function ResourceBookingPage() {
  const { id } = useParams();
  const minDate = getTodayIstDateString();

  const [resource, setResource] = useState(null);
  const [selectedDate, setSelectedDate] = useState(minDate);
  const [slots, setSlots] = useState([]);
  const [selectedSlotIndices, setSelectedSlotIndices] = useState([]);
  const [selectionError, setSelectionError] = useState('');
  const [purpose, setPurpose] = useState('');

  const [isLoadingResource, setIsLoadingResource] = useState(true);
  const [isLoadingSlots, setIsLoadingSlots] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [pageError, setPageError] = useState('');
  const [slotsError, setSlotsError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  const fetchAvailability = useCallback(
    async (dateStr) => {
      setIsLoadingSlots(true);
      setSlotsError('');
      try {
        const data = await resourceService.getResourceAvailability(id, dateStr);
        setSlots(Array.isArray(data?.slots) ? data.slots : []);
        if (data?.resource) {
          setResource((prev) => ({ ...(prev || {}), ...data.resource }));
        }
      } catch (err) {
        setSlots([]);
        setSlotsError(extractErrorMessage(err, 'Unable to load slot availability.'));
      } finally {
        setIsLoadingSlots(false);
      }
    },
    [id],
  );

  useEffect(() => {
    let mounted = true;

    const loadResourceDetails = async () => {
      try {
        const data = await resourceService.getResourceById(id);
        if (mounted) {
          setResource(data.resource);
          setPageError('');
        }
      } catch (err) {
        if (mounted) {
          setPageError(extractErrorMessage(err, 'Unable to load resource details.'));
          setIsLoadingSlots(false);
        }
      } finally {
        if (mounted) {
          setIsLoadingResource(false);
        }
      }
    };

    loadResourceDetails();
    return () => {
      mounted = false;
    };
  }, [id]);

  const hasLoadedResource = Boolean(resource?.id);

  useEffect(() => {
    if (pageError || isLoadingResource || !hasLoadedResource) {
      return undefined;
    }

    let mounted = true;

    const loadSlots = async () => {
      try {
        const data = await resourceService.getResourceAvailability(id, selectedDate);
        if (mounted) {
          setSlots(Array.isArray(data?.slots) ? data.slots : []);
          setSlotsError('');
        }
      } catch (err) {
        if (mounted) {
          setSlots([]);
          setSlotsError(extractErrorMessage(err, 'Unable to load slot availability.'));
        }
      } finally {
        if (mounted) {
          setIsLoadingSlots(false);
        }
      }
    };

    loadSlots();
    return () => {
      mounted = false;
    };
  }, [id, selectedDate, pageError, isLoadingResource, hasLoadedResource]);

  const bookingRange = (() => {
    if (selectedSlotIndices.length === 0) {
      return null;
    }

    const firstSlot = slots[selectedSlotIndices[0]];
    const lastSlot = slots[selectedSlotIndices[selectedSlotIndices.length - 1]];
    if (!firstSlot || !lastSlot) {
      return null;
    }

    return {
      startTime: firstSlot.startTime,
      endTime: lastSlot.endTime,
      hours: selectedSlotIndices.length,
    };
  })();

  const handleDateChange = (nextDate) => {
    setSelectedSlotIndices([]);
    setSelectionError('');
    setSlotsError('');
    setIsLoadingSlots(true);
    setSelectedDate(nextDate);
  };

  const handleSlotToggle = (slotIndex) => {
    const clickedSlot = slots[slotIndex];
    if (!clickedSlot || !clickedSlot.isAvailable) {
      return;
    }

    setSubmitError('');

    if (selectedSlotIndices.length === 0) {
      setSelectedSlotIndices([slotIndex]);
      setSelectionError('');
      return;
    }

    const firstIndex = selectedSlotIndices[0];
    const lastIndex = selectedSlotIndices[selectedSlotIndices.length - 1];

    if (selectedSlotIndices.includes(slotIndex)) {
      if (selectedSlotIndices.length === 1) {
        setSelectedSlotIndices([]);
        setSelectionError('');
        return;
      }

      if (slotIndex === firstIndex) {
        setSelectedSlotIndices(selectedSlotIndices.slice(1));
        setSelectionError('');
        return;
      }

      if (slotIndex === lastIndex) {
        setSelectedSlotIndices(selectedSlotIndices.slice(0, -1));
        setSelectionError('');
        return;
      }

      setSelectionError(
        'Selected time slots must remain consecutive. Deselect from the start or end, or clear your selection.',
      );
      return;
    }

    if (slotIndex === firstIndex - 1) {
      const nextFirstSlot = slots[firstIndex];
      if (new Date(clickedSlot.endTime).getTime() === new Date(nextFirstSlot.startTime).getTime()) {
        setSelectedSlotIndices([slotIndex, ...selectedSlotIndices]);
        setSelectionError('');
        return;
      }
    }

    if (slotIndex === lastIndex + 1) {
      const prevLastSlot = slots[lastIndex];
      if (new Date(prevLastSlot.endTime).getTime() === new Date(clickedSlot.startTime).getTime()) {
        setSelectedSlotIndices([...selectedSlotIndices, slotIndex]);
        setSelectionError('');
        return;
      }
    }

    setSelectionError(
      'Please select consecutive available time slots. Clear your current selection to choose a different range.',
    );
  };

  const handleClearSlots = () => {
    setSelectedSlotIndices([]);
    setSelectionError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitError('');
    setSubmitSuccess('');
    setSelectionError('');

    if (!bookingRange) {
      setSubmitError('Please select one or more consecutive available time slots.');
      return;
    }

    const trimmedPurpose = purpose.trim();
    if (!trimmedPurpose) {
      setSubmitError('Please provide a booking purpose.');
      return;
    }
    if (trimmedPurpose.length > 500) {
      setSubmitError('Booking purpose cannot exceed 500 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await bookingService.createBooking({
        resourceId: id,
        startTime: bookingRange.startTime,
        endTime: bookingRange.endTime,
        purpose: trimmedPurpose,
      });

      const hourLabel = bookingRange.hours === 1 ? '1 hour' : `${bookingRange.hours} hours`;
      setSubmitSuccess(
        `${response.message || 'Booking request submitted successfully.'} Selected time (${formatIstTimeSlot(bookingRange.startTime, bookingRange.endTime)}, ${hourLabel}) is pending administrator approval.`,
      );
      setPurpose('');
      setSelectedSlotIndices([]);
      await fetchAvailability(selectedDate);
    } catch (err) {
      setSubmitError(extractErrorMessage(err, 'Failed to submit booking request.'));
      setSelectedSlotIndices([]);
      await fetchAvailability(selectedDate);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingResource) {
    return <LoadingSpinner label="Loading resource details..." />;
  }

  if (pageError || !resource) {
    return (
      <div>
        <Link to="/resources" className="back-link">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>Back to Resources</span>
        </Link>
        <AlertBanner variant="error" message={pageError || 'Resource not found.'} />
      </div>
    );
  }

  const categoryLabel = getCategoryLabel(resource.category);
  const imageSrc = getCategoryImage(resource.category);

  return (
    <div>
      <Link to="/resources" className="back-link">
        <ArrowLeft size={16} aria-hidden="true" />
        <span>Back to Resources</span>
      </Link>

      <header className="page-header">
        <div>
          <h1 className="page-title">Request Booking</h1>
          <p className="page-subtitle">
            Reserve a fixed one-hour time slot in Asia/Kolkata (08:00–20:00 IST).
          </p>
        </div>
      </header>

      <div className="booking-layout">
        <aside className="card booking-resource-card">
          <div className="resource-media">
            <img
              src={imageSrc}
              alt={`${resource.name} (${categoryLabel})`}
              className="resource-img"
            />
          </div>
          <div className="booking-resource-body">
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
              <span>1-Hour Slots</span>
            </div>
          </div>
        </aside>

        <section className="card booking-panel">
          {submitSuccess && (
            <div style={{ marginBottom: 'var(--space-4)' }}>
              <AlertBanner
                variant="success"
                message={
                  <span>
                    {submitSuccess}{' '}
                    <Link to="/my-bookings" style={{ textDecoration: 'underline', fontWeight: 600 }}>
                      View My Bookings
                    </Link>
                  </span>
                }
                onClose={() => setSubmitSuccess('')}
              />
            </div>
          )}

          {submitError && (
            <div style={{ marginBottom: 'var(--space-4)' }}>
              <AlertBanner
                variant="error"
                message={submitError}
                onClose={() => setSubmitError('')}
              />
            </div>
          )}

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="booking-date" className="form-label">
                Select Date (Asia/Kolkata IST)
              </label>
              <input
                id="booking-date"
                type="date"
                className="form-input"
                min={minDate}
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                required
              />
            </div>

            <div>
              <div className="booking-slots-header">
                <div>
                  <h3 className="booking-step-title">Select Time Slots</h3>
                  <p className="booking-slots-hint">
                    Choose one or more consecutive available one-hour slots.
                  </p>
                </div>
                {selectedSlotIndices.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={handleClearSlots}
                  >
                    Clear selection
                  </button>
                )}
              </div>

              {selectionError && (
                <AlertBanner
                  variant="warning"
                  message={selectionError}
                  onClose={() => setSelectionError('')}
                  className="mb-4"
                />
              )}

              <div className="slot-legend" aria-label="Slot status legend">
                <span className="legend-item">
                  <span className="legend-dot legend-dot-open" aria-hidden="true" />
                  Available
                </span>
                <span className="legend-item">
                  <span className="legend-dot legend-dot-selected" aria-hidden="true" />
                  Selected
                </span>
                <span className="legend-item">
                  <span className="legend-dot legend-dot-booked" aria-hidden="true" />
                  Booked
                </span>
                <span className="legend-item">
                  <span className="legend-dot legend-dot-past" aria-hidden="true" />
                  Past
                </span>
              </div>

              {slotsError ? (
                <AlertBanner
                  variant="error"
                  message={slotsError}
                  onClose={() => setSlotsError('')}
                />
              ) : isLoadingSlots ? (
                <LoadingSpinner label="Checking slot availability..." />
              ) : (
                <div className="slots-grid" role="group" aria-label="Available time slots">
                  {slots.map((slot, index) => {
                    const isSelected = selectedSlotIndices.includes(index);
                    let stateClass = 'slot-btn-open';
                    let stateLabel = 'Available';

                    if (slot.isPast) {
                      stateClass = 'slot-btn-past';
                      stateLabel = 'Past';
                    } else if (!slot.isAvailable) {
                      stateClass = 'slot-btn-booked';
                      stateLabel = 'Booked';
                    } else if (isSelected) {
                      stateClass = 'slot-btn-selected';
                      stateLabel = 'Selected';
                    }

                    return (
                      <button
                        key={slot.startTime}
                        type="button"
                        disabled={!slot.isAvailable}
                        onClick={() => handleSlotToggle(index)}
                        className={`slot-btn ${stateClass}`}
                        aria-pressed={isSelected}
                      >
                        <span className="slot-time-text">{slot.label}</span>
                        <span className="slot-state-text">{stateLabel}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="booking-purpose" className="form-label">
                Booking Purpose
              </label>
              <textarea
                id="booking-purpose"
                className="form-textarea"
                rows={3}
                maxLength={500}
                placeholder="Describe the academic session, club activity, or workshop..."
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                required
              />
              <div className="char-counter">
                <span>Required (pending requests do not block slots until approved).</span>
                <span>{purpose.trim().length} / 500</span>
              </div>
            </div>

            <div className="booking-summary-box" aria-label="Booking summary">
              <div className="summary-row">
                <span className="summary-label">Resource</span>
                <span className="summary-val">{resource.name}</span>
              </div>
              <div className="summary-row">
                <span className="summary-label">Date (IST)</span>
                <span className="summary-val">{selectedDate || '—'}</span>
              </div>
              <div className="summary-row">
                <span className="summary-label">Start Time</span>
                <span className="summary-val">
                  {bookingRange ? `${formatIstTime(bookingRange.startTime)} IST` : 'No slot selected'}
                </span>
              </div>
              <div className="summary-row">
                <span className="summary-label">End Time</span>
                <span className="summary-val">
                  {bookingRange ? `${formatIstTime(bookingRange.endTime)} IST` : '—'}
                </span>
              </div>
              <div className="summary-row">
                <span className="summary-label">Total Duration</span>
                <span className="summary-val">
                  {bookingRange
                    ? `${bookingRange.hours} ${bookingRange.hours === 1 ? 'hour' : 'hours'}`
                    : '—'}
                </span>
              </div>
              <div className="summary-row">
                <span className="summary-label">Initial Status</span>
                <span className="summary-val">Pending Administrator Approval</span>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={isSubmitting || isLoadingSlots || !bookingRange}
            >
              <CalendarClock size={17} aria-hidden="true" />
              <span>
                {isSubmitting ? 'Submitting Request...' : 'Submit Booking Request'}
              </span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

export default ResourceBookingPage;
