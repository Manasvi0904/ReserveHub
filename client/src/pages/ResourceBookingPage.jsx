import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CalendarClock,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import AlertBanner from '../components/common/AlertBanner.jsx';
import LoadingSpinner from '../components/common/LoadingSpinner.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import * as bookingService from '../services/bookingService.js';
import * as resourceService from '../services/resourceService.js';
import {
  formatIstDate,
  formatIstDayHeader,
  formatIstTime,
  formatIstTimeSlot,
  formatIstWeekRangeLabel,
  getIstWeekStartString,
  getTodayIstDateString,
  shiftIstDateString,
} from '../utils/dateTime.js';
import { extractErrorMessage } from '../utils/errorUtils.js';
import { getCategoryImage, getCategoryLabel } from '../utils/resourceMeta.js';
import './BookingPage.css';

const MAX_BOOKING_HOURS = 8;
const PREFERRED_START_HOURS = Array.from({ length: 12 }, (_, idx) => idx + 8);
const PREFERRED_DURATIONS = Array.from({ length: MAX_BOOKING_HOURS }, (_, idx) => idx + 1);
const OPERATING_END_HOUR = 20;

const formatHourOption = (hour) => `${String(hour).padStart(2, '0')}:00`;

function ResourceBookingPage() {
  const { id } = useParams();
  const minDate = getTodayIstDateString();
  const minWeekStart = getIstWeekStartString(minDate);

  const [resource, setResource] = useState(null);
  const [viewMode, setViewMode] = useState('daily');
  const [selectedDate, setSelectedDate] = useState(minDate);
  const [slots, setSlots] = useState([]);
  const [selectedSlotIndices, setSelectedSlotIndices] = useState([]);
  const [selectionError, setSelectionError] = useState('');
  const [purpose, setPurpose] = useState('');

  const [prefStartHour, setPrefStartHour] = useState(9);
  const [prefDurationHours, setPrefDurationHours] = useState(1);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsResourceId, setSuggestionsResourceId] = useState(id);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState('');
  const [hasSearchedSuggestions, setHasSearchedSuggestions] = useState(false);

  const [weekAnchorDate, setWeekAnchorDate] = useState(minDate);
  const [weekAvailability, setWeekAvailability] = useState(null);
  const [isLoadingWeek, setIsLoadingWeek] = useState(false);
  const [weekError, setWeekError] = useState('');

  const [dailyRefreshKey, setDailyRefreshKey] = useState(0);
  const [weekRefreshKey, setWeekRefreshKey] = useState(0);
  const pendingDailySelectionRef = useRef(null);
  const suggestionRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  const [isLoadingResource, setIsLoadingResource] = useState(true);
  const [isLoadingSlots, setIsLoadingSlots] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [pageError, setPageError] = useState('');
  const [slotsError, setSlotsError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const clearSuggestions = useCallback(() => {
    suggestionRequestIdRef.current += 1;
    setSuggestions([]);
    setSuggestionsError('');
    setHasSearchedSuggestions(false);
    setIsLoadingSuggestions(false);
  }, []);

  const fetchSuggestions = useCallback(
    async ({ date, startHour, durationHours }) => {
      const requestId = ++suggestionRequestIdRef.current;
      setIsLoadingSuggestions(true);
      setSuggestionsError('');
      setHasSearchedSuggestions(false);

      try {
        const data = await resourceService.getResourceAvailabilitySuggestions(id, {
          date,
          startHour,
          durationHours,
        });

        if (!isMountedRef.current || requestId !== suggestionRequestIdRef.current) {
          return;
        }

        setSuggestions(Array.isArray(data?.suggestions) ? data.suggestions : []);
        setSuggestionsResourceId(id);
        setHasSearchedSuggestions(true);
      } catch (err) {
        if (!isMountedRef.current || requestId !== suggestionRequestIdRef.current) {
          return;
        }
        setSuggestions([]);
        setSuggestionsError(
          extractErrorMessage(err, 'Unable to load alternative slot suggestions.'),
        );
      } finally {
        if (isMountedRef.current && requestId === suggestionRequestIdRef.current) {
          setIsLoadingSuggestions(false);
        }
      }
    },
    [id],
  );

  const fetchAvailability = useCallback(
    async (dateStr) => {
      setIsLoadingSlots(true);
      setSlotsError('');
      try {
        const data = await resourceService.getResourceAvailability(id, dateStr);
        if (!isMountedRef.current) {
          return;
        }
        setSlots(Array.isArray(data?.slots) ? data.slots : []);
        if (data?.resource) {
          setResource((prev) => ({ ...(prev || {}), ...data.resource }));
        }
      } catch (err) {
        if (!isMountedRef.current) {
          return;
        }
        setSlots([]);
        setSlotsError(extractErrorMessage(err, 'Unable to load slot availability.'));
      } finally {
        if (isMountedRef.current) {
          setIsLoadingSlots(false);
        }
      }
    },
    [id],
  );

  useEffect(() => {
    let mounted = true;

    const loadResourceDetails = async () => {
      suggestionRequestIdRef.current += 1;
      try {
        const data = await resourceService.getResourceById(id);
        if (mounted) {
          setResource(data.resource);
          setPageError('');
          setSuggestions([]);
          setSuggestionsError('');
          setHasSearchedSuggestions(false);
          setIsLoadingSuggestions(false);
          setSuggestionsResourceId(id);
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
          const nextSlots = Array.isArray(data?.slots) ? data.slots : [];
          setSlots(nextSlots);
          setSlotsError('');

          const pending = pendingDailySelectionRef.current;
          if (pending && pending.date === selectedDate) {
            pendingDailySelectionRef.current = null;
            const matchedIndices = [];
            for (let offset = 0; offset < pending.durationHours; offset += 1) {
              const targetHour = pending.startHour + offset;
              const matchedIdx = nextSlots.findIndex(
                (s) => s.startHour === targetHour && s.isAvailable,
              );
              if (matchedIdx >= 0) {
                matchedIndices.push(matchedIdx);
              }
            }

            if (matchedIndices.length === pending.durationHours) {
              setSelectedSlotIndices(matchedIndices);
              setSelectionError('');
            } else {
              setSelectedSlotIndices([]);
              setSelectionError(
                pending.source === 'suggestion'
                  ? 'Availability changed and that suggested slot range is no longer fully open. Try finding alternatives again.'
                  : 'Availability changed and that slot is no longer available.',
              );
            }
          }
        }
      } catch (err) {
        if (mounted) {
          pendingDailySelectionRef.current = null;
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
  }, [id, selectedDate, dailyRefreshKey, pageError, isLoadingResource, hasLoadedResource]);

  useEffect(() => {
    if (viewMode !== 'weekly' || pageError || isLoadingResource || !hasLoadedResource) {
      return undefined;
    }

    let mounted = true;

    const loadWeekly = async () => {
      try {
        const data = await resourceService.getResourceWeeklyAvailability(id, weekAnchorDate);
        if (mounted) {
          setWeekAvailability(data);
          setWeekError('');
        }
      } catch (err) {
        if (mounted) {
          setWeekAvailability(null);
          setWeekError(extractErrorMessage(err, 'Unable to load weekly availability calendar.'));
        }
      } finally {
        if (mounted) {
          setIsLoadingWeek(false);
        }
      }
    };

    loadWeekly();
    return () => {
      mounted = false;
    };
  }, [
    id,
    viewMode,
    weekAnchorDate,
    weekRefreshKey,
    pageError,
    isLoadingResource,
    hasLoadedResource,
  ]);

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
    pendingDailySelectionRef.current = null;
    clearSuggestions();
    setSelectedSlotIndices([]);
    setSelectionError('');
    setSlotsError('');
    setIsLoadingSlots(true);
    setSelectedDate(nextDate);
  };

  const handlePrefStartHourChange = (nextHourValue) => {
    const nextStart = Number.parseInt(nextHourValue, 10);
    if (!Number.isInteger(nextStart)) {
      return;
    }
    setPrefStartHour(nextStart);
    if (nextStart + prefDurationHours > OPERATING_END_HOUR) {
      setPrefDurationHours(Math.max(OPERATING_END_HOUR - nextStart, 1));
    }
    clearSuggestions();
  };

  const handlePrefDurationChange = (nextDurationValue) => {
    const nextDuration = Number.parseInt(nextDurationValue, 10);
    if (!Number.isInteger(nextDuration)) {
      return;
    }
    setPrefDurationHours(nextDuration);
    if (prefStartHour + nextDuration > OPERATING_END_HOUR) {
      setPrefStartHour(Math.max(OPERATING_END_HOUR - nextDuration, 8));
    }
    clearSuggestions();
  };

  const handleFindSuggestions = () => {
    fetchSuggestions({
      date: selectedDate,
      startHour: prefStartHour,
      durationHours: prefDurationHours,
    });
  };

  const handleApplySuggestion = (suggestion) => {
    if (!suggestion) {
      return;
    }

    pendingDailySelectionRef.current = {
      date: suggestion.date,
      startHour: suggestion.startHour,
      durationHours: suggestion.durationHours,
      source: 'suggestion',
    };

    setPrefStartHour(suggestion.startHour);
    setPrefDurationHours(suggestion.durationHours);
    clearSuggestions();
    setSubmitError('');
    setSubmitSuccess('');
    setSelectionError('');
    setSlotsError('');
    setIsLoadingSlots(true);
    setSelectedDate(suggestion.date);
    setDailyRefreshKey((prev) => prev + 1);
    setViewMode('daily');
  };

  const handleSwitchViewMode = (nextMode) => {
    if (nextMode === viewMode) {
      return;
    }
    if (nextMode === 'weekly') {
      setIsLoadingWeek(true);
      setWeekError('');
      setWeekAnchorDate(selectedDate || minDate);
    }
    setViewMode(nextMode);
  };

  const handlePreviousWeek = () => {
    const activeWeekStart = weekAvailability?.weekStart || getIstWeekStartString(weekAnchorDate);
    if (activeWeekStart <= minWeekStart) {
      return;
    }
    setIsLoadingWeek(true);
    setWeekError('');
    setWeekAnchorDate(shiftIstDateString(activeWeekStart, -7));
  };

  const handleNextWeek = () => {
    const activeWeekStart = weekAvailability?.weekStart || getIstWeekStartString(weekAnchorDate);
    setIsLoadingWeek(true);
    setWeekError('');
    setWeekAnchorDate(shiftIstDateString(activeWeekStart, 7));
  };

  const handleTodayWeek = () => {
    setIsLoadingWeek(true);
    setWeekError('');
    setWeekAnchorDate(minDate);
    setWeekRefreshKey((prev) => prev + 1);
  };

  const handleRetryDaily = () => {
    setIsLoadingSlots(true);
    setSlotsError('');
    setDailyRefreshKey((prev) => prev + 1);
  };

  const handleRetryWeek = () => {
    setIsLoadingWeek(true);
    setWeekError('');
    setWeekRefreshKey((prev) => prev + 1);
  };

  const handleSelectWeeklySlot = (day, slot) => {
    if (!slot?.isAvailable) {
      return;
    }

    const daySlots = Array.isArray(day?.slots) ? day.slots : [];
    const clickedIdx = daySlots.findIndex((s) => s.startTime === slot.startTime);

    pendingDailySelectionRef.current = {
      date: day.date,
      startHour: slot.startHour,
      durationHours: 1,
      source: 'weekly',
    };
    setPrefStartHour(slot.startHour);
    setPrefDurationHours(1);
    clearSuggestions();
    setSubmitError('');
    setSelectionError('');
    setSlotsError('');
    setSlots(daySlots);
    setSelectedSlotIndices(clickedIdx >= 0 ? [clickedIdx] : []);
    setSelectedDate(day.date);
    setDailyRefreshKey((prev) => prev + 1);
    setViewMode('daily');
  };

  const syncPreferencesFromIndices = (nextIndices) => {
    if (nextIndices.length === 0) {
      return;
    }
    const firstSlot = slots[nextIndices[0]];
    if (!firstSlot) {
      return;
    }
    const nextStart = firstSlot.startHour;
    const nextDuration = nextIndices.length;
    if (nextStart !== prefStartHour || nextDuration !== prefDurationHours) {
      clearSuggestions();
    }
    setPrefStartHour(nextStart);
    setPrefDurationHours(nextDuration);
  };

  const handleSlotToggle = (slotIndex) => {
    const clickedSlot = slots[slotIndex];
    if (!clickedSlot || !clickedSlot.isAvailable) {
      return;
    }

    setSubmitError('');

    if (selectedSlotIndices.length === 0) {
      const next = [slotIndex];
      setSelectedSlotIndices(next);
      syncPreferencesFromIndices(next);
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
        const next = selectedSlotIndices.slice(1);
        setSelectedSlotIndices(next);
        syncPreferencesFromIndices(next);
        setSelectionError('');
        return;
      }

      if (slotIndex === lastIndex) {
        const next = selectedSlotIndices.slice(0, -1);
        setSelectedSlotIndices(next);
        syncPreferencesFromIndices(next);
        setSelectionError('');
        return;
      }

      setSelectionError(
        'Selected time slots must remain consecutive. Deselect from the start or end, or clear your selection.',
      );
      return;
    }

    if (slotIndex === firstIndex - 1) {
      if (selectedSlotIndices.length >= MAX_BOOKING_HOURS) {
        setSelectionError(`Bookings cannot exceed ${MAX_BOOKING_HOURS} consecutive hours.`);
        return;
      }
      const nextFirstSlot = slots[firstIndex];
      if (new Date(clickedSlot.endTime).getTime() === new Date(nextFirstSlot.startTime).getTime()) {
        const next = [slotIndex, ...selectedSlotIndices];
        setSelectedSlotIndices(next);
        syncPreferencesFromIndices(next);
        setSelectionError('');
        return;
      }
    }

    if (slotIndex === lastIndex + 1) {
      if (selectedSlotIndices.length >= MAX_BOOKING_HOURS) {
        setSelectionError(`Bookings cannot exceed ${MAX_BOOKING_HOURS} consecutive hours.`);
        return;
      }
      const prevLastSlot = slots[lastIndex];
      if (new Date(prevLastSlot.endTime).getTime() === new Date(clickedSlot.startTime).getTime()) {
        const next = [...selectedSlotIndices, slotIndex];
        setSelectedSlotIndices(next);
        syncPreferencesFromIndices(next);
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

    if (bookingRange.hours > MAX_BOOKING_HOURS) {
      setSubmitError(`Bookings cannot exceed ${MAX_BOOKING_HOURS} consecutive hours.`);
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

    const attemptedDate = selectedDate;
    const attemptedStartHour = slots[selectedSlotIndices[0]]?.startHour ?? prefStartHour;
    const attemptedDurationHours = bookingRange.hours;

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
      clearSuggestions();
      await fetchAvailability(selectedDate);
      setWeekRefreshKey((prev) => prev + 1);
    } catch (err) {
      const responseStatus = err?.response?.status;
      setSubmitError(extractErrorMessage(err, 'Failed to submit booking request.'));
      setSelectedSlotIndices([]);
      await fetchAvailability(attemptedDate);

      if (responseStatus === 409) {
        setPrefStartHour(attemptedStartHour);
        setPrefDurationHours(attemptedDurationHours);
        await fetchSuggestions({
          date: attemptedDate,
          startHour: attemptedStartHour,
          durationHours: attemptedDurationHours,
        });
      }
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
            Reserve one or more consecutive one-hour slots in Asia/Kolkata (08:00–20:00 IST).
          </p>
        </div>
      </header>

      <div className={`booking-layout${viewMode === 'weekly' ? ' booking-layout-weekly' : ''}`}>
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

          <div className="booking-view-bar">
            <div>
              <h2 className="booking-step-title" style={{ marginBottom: 0 }}>
                Availability Calendar
              </h2>
            </div>
            <div className="view-toggle-group" role="tablist" aria-label="Availability view mode">
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'daily'}
                className={`view-toggle-btn${viewMode === 'daily' ? ' view-toggle-btn-active' : ''}`}
                onClick={() => handleSwitchViewMode('daily')}
              >
                <Calendar size={15} aria-hidden="true" />
                <span>Daily View</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === 'weekly'}
                className={`view-toggle-btn${viewMode === 'weekly' ? ' view-toggle-btn-active' : ''}`}
                onClick={() => handleSwitchViewMode('weekly')}
              >
                <CalendarDays size={15} aria-hidden="true" />
                <span>Weekly View</span>
              </button>
            </div>
          </div>

          <form className="form-stack" onSubmit={handleSubmit} noValidate>
            {viewMode === 'weekly' ? (
              <div>
                <div className="weekly-nav-bar">
                  <div className="weekly-range-title">
                    {weekAvailability
                      ? formatIstWeekRangeLabel(weekAvailability.weekStart, weekAvailability.weekEnd)
                      : 'Monday – Sunday Availability (IST)'}
                  </div>
                  <div className="weekly-nav-actions">
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={handlePreviousWeek}
                      disabled={
                        isLoadingWeek ||
                        (weekAvailability?.weekStart || getIstWeekStartString(weekAnchorDate)) <=
                          minWeekStart
                      }
                    >
                      <ChevronLeft size={15} aria-hidden="true" />
                      <span>Previous Week</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={handleTodayWeek}
                      disabled={isLoadingWeek}
                    >
                      <span>Today</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={handleNextWeek}
                      disabled={isLoadingWeek}
                    >
                      <span>Next Week</span>
                      <ChevronRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="slot-legend" aria-label="Weekly slot availability legend">
                  <span className="legend-item">
                    <span className="legend-dot legend-dot-open" aria-hidden="true" />
                    Available (click to select)
                  </span>
                  <span className="legend-item">
                    <span className="legend-dot legend-dot-booked" aria-hidden="true" />
                    Booked
                  </span>
                  <span className="legend-item">
                    <span className="legend-dot legend-dot-past" aria-hidden="true" />
                    Past / Unavailable
                  </span>
                </div>

                {weekError ? (
                  <AlertBanner
                    variant="error"
                    message={
                      <div className="admin-inline-alert-content">
                        <span>{weekError}</span>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={handleRetryWeek}
                          disabled={isLoadingWeek}
                        >
                          <RefreshCw size={14} aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      </div>
                    }
                  />
                ) : isLoadingWeek || !weekAvailability ? (
                  <LoadingSpinner label="Loading weekly availability calendar..." />
                ) : (
                  <div className="weekly-calendar-scroll">
                    <div
                      className="weekly-grid"
                      role="grid"
                      aria-label="Weekly resource availability grid"
                    >
                      <div className="weekly-grid-corner" role="columnheader">
                        Time (IST)
                      </div>
                      {weekAvailability.days.map((day) => {
                        const { weekday, shortDate } = formatIstDayHeader(day.date);
                        const isToday = day.date === minDate;
                        return (
                          <div
                            key={day.date}
                            role="columnheader"
                            className={`weekly-day-header${isToday ? ' weekly-day-header-today' : ''}`}
                          >
                            <div className="weekly-day-weekday">
                              {weekday}
                              {isToday ? ' (Today)' : ''}
                            </div>
                            <div className="weekly-day-date">{shortDate}</div>
                          </div>
                        );
                      })}

                      {(weekAvailability.days[0]?.slots || []).map((rowSlot, rowIndex) => (
                        <Fragment key={rowSlot.startHour}>
                          <div className="weekly-hour-cell" role="rowheader">
                            {rowSlot.label}
                          </div>
                          {weekAvailability.days.map((day) => {
                            const slot = day.slots[rowIndex];
                            if (!slot) {
                              return (
                                <div
                                  key={`${day.date}-${rowSlot.startHour}`}
                                  className="weekly-slot-cell"
                                />
                              );
                            }

                            let btnClass = 'weekly-slot-open';
                            let label = 'Available';
                            if (slot.isPast) {
                              btnClass = 'weekly-slot-past';
                              label = 'Past';
                            } else if (!slot.isAvailable) {
                              btnClass = 'weekly-slot-booked';
                              label = 'Booked';
                            }

                            return (
                              <div key={slot.startTime} className="weekly-slot-cell" role="gridcell">
                                <button
                                  type="button"
                                  disabled={!slot.isAvailable}
                                  className={`weekly-slot-btn ${btnClass}`}
                                  aria-label={`${day.date} ${slot.label} IST — ${label}`}
                                  onClick={() => handleSelectWeeklySlot(day, slot)}
                                >
                                  {label}
                                </button>
                              </div>
                            );
                          })}
                        </Fragment>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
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
                        Choose 1 to {MAX_BOOKING_HOURS} consecutive available one-hour slots.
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
                      message={
                        <div className="admin-inline-alert-content">
                          <span>{slotsError}</span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={handleRetryDaily}
                            disabled={isLoadingSlots}
                          >
                            <RefreshCw size={14} aria-hidden="true" />
                            <span>Retry</span>
                          </button>
                        </div>
                      }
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

                <div className="suggestions-panel" aria-label="Smart alternative slot suggestions">
                  <div className="suggestions-header">
                    <div>
                      <h3 className="suggestions-title">
                        <Search size={15} aria-hidden="true" />
                        <span>Find Alternative Slots</span>
                      </h3>
                      <p className="suggestions-subtitle">
                        Search nearest available times on this resource starting from the selected date.
                      </p>
                    </div>
                  </div>

                  <div className="suggestions-controls">
                    <div className="suggestions-field">
                      <label htmlFor="pref-start-hour" className="suggestions-label">
                        Preferred Start (IST)
                      </label>
                      <select
                        id="pref-start-hour"
                        className="form-select"
                        value={prefStartHour}
                        onChange={(e) => handlePrefStartHourChange(e.target.value)}
                      >
                        {PREFERRED_START_HOURS.map((hr) => (
                          <option key={hr} value={hr}>
                            {formatHourOption(hr)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="suggestions-field">
                      <label htmlFor="pref-duration-hours" className="suggestions-label">
                        Duration
                      </label>
                      <select
                        id="pref-duration-hours"
                        className="form-select"
                        value={prefDurationHours}
                        onChange={(e) => handlePrefDurationChange(e.target.value)}
                      >
                        {PREFERRED_DURATIONS.map((dur) => (
                          <option key={dur} value={dur}>
                            {dur} {dur === 1 ? 'hour' : 'hours'}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={handleFindSuggestions}
                      disabled={isLoadingSuggestions || !selectedDate}
                    >
                      <Search size={15} aria-hidden="true" />
                      <span>
                        {isLoadingSuggestions ? 'Searching...' : 'Find Alternative Slots'}
                      </span>
                    </button>
                  </div>

                  {suggestionsError ? (
                    <AlertBanner
                      variant="error"
                      message={
                        <div className="admin-inline-alert-content">
                          <span>{suggestionsError}</span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={handleFindSuggestions}
                            disabled={isLoadingSuggestions}
                          >
                            <RefreshCw size={14} aria-hidden="true" />
                            <span>Retry</span>
                          </button>
                        </div>
                      }
                    />
                  ) : isLoadingSuggestions ? (
                    <LoadingSpinner label="Searching alternative slots..." />
                  ) : hasSearchedSuggestions &&
                    suggestionsResourceId === id &&
                    suggestions.length === 0 ? (
                    <div className="suggestions-empty" role="status">
                      No available {prefDurationHours}-hour alternative slot ranges were found on{' '}
                      {selectedDate} or within the next 7 days.
                    </div>
                  ) : suggestionsResourceId === id && suggestions.length > 0 ? (
                    <div className="suggestions-grid" aria-label="Alternative slot options">
                      {suggestions.map((item) => {
                        const isSameDay = item.date === selectedDate;
                        return (
                          <div
                            key={`${item.date}-${item.startHour}-${item.durationHours}`}
                            className="suggestion-card"
                          >
                            <div>
                              <div className="suggestion-card-top">
                                <span className="suggestion-date">
                                  {formatIstDate(`${item.date}T00:00:00+05:30`)}
                                </span>
                                <span
                                  className={`suggestion-tag ${
                                    isSameDay ? 'suggestion-tag-same' : 'suggestion-tag-future'
                                  }`}
                                >
                                  {isSameDay ? 'Same day' : 'Future date'}
                                </span>
                              </div>
                              <div className="suggestion-time">{item.label} IST</div>
                              <div className="suggestion-duration">
                                {item.durationHours} {item.durationHours === 1 ? 'hour' : 'hours'}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm btn-full"
                              onClick={() => handleApplySuggestion(item)}
                            >
                              Select
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </>
            )}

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
