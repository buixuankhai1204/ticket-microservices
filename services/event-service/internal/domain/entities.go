package domain

import (
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
)

const (
	SeatAvailable = "available"
	SeatReserved  = "reserved"
	SeatBooked    = "booked"
)

const (
	MaxEventNameLength        = 200
	MaxVenueLength            = 200
	MaxEventDescriptionLength = 5000
	MaxSectionNameLength      = 50
	MaxCancelReasonLength     = 500
)

type EventStatus string

const (
	EventDraft     EventStatus = "draft"
	EventOnSale    EventStatus = "on_sale"
	EventPaused    EventStatus = "paused"
	EventCancelled EventStatus = "cancelled"
)

func PubliclyListedStatuses() []EventStatus {
	return []EventStatus{EventOnSale, EventPaused}
}

type Event struct {
	ID              uuid.UUID
	Name            string
	Description     string
	Venue           string
	StartsAt        time.Time
	EndsAt          time.Time
	CreatedAt       time.Time
	Status          EventStatus
	CancelReason    *string
	StatusChangedAt *time.Time
}

func (e Event) HasEnded(now time.Time) bool {
	return !e.EndsAt.After(now)
}

func (e Event) IsPubliclyVisible() bool {
	return e.Status != EventDraft
}

func (e Event) ReservationRefusal(now time.Time) (reason string, refused bool) {
	switch {
	case e.Status == EventCancelled:
		return ReasonEventCancelled, true
	case e.Status != EventOnSale && e.Status != EventPaused:
		return ReasonEventNotFound, true
	case e.HasEnded(now):
		return ReasonEventEnded, true
	case e.Status == EventPaused:
		return ReasonSalesPaused, true
	default:
		return "", false
	}
}

func initialStatus(requested EventStatus) (EventStatus, error) {
	switch requested {
	case "":
		return EventOnSale, nil
	case EventDraft, EventOnSale:
		return requested, nil
	default:
		return "", ErrInvalidEventStatus
	}
}

func validateEventDetails(name, description, venue string, startsAt, endsAt time.Time) error {
	if strings.TrimSpace(name) == "" || utf8.RuneCountInString(name) > MaxEventNameLength {
		return ErrInvalidEvent
	}
	if strings.TrimSpace(venue) == "" || utf8.RuneCountInString(venue) > MaxVenueLength {
		return ErrInvalidEvent
	}
	if utf8.RuneCountInString(description) > MaxEventDescriptionLength {
		return ErrInvalidEvent
	}
	if !endsAt.After(startsAt) {
		return ErrInvalidEvent
	}
	return nil
}

func ValidateEventDetails(name, description, venue string, startsAt, endsAt, now time.Time) error {
	if err := validateEventDetails(name, description, venue, startsAt, endsAt); err != nil {
		return err
	}
	if !endsAt.After(now) {
		return ErrInvalidEvent
	}
	return nil
}

func NewEvent(name, description, venue string, startsAt, endsAt time.Time, status EventStatus) (*Event, error) {
	if err := validateEventDetails(name, description, venue, startsAt, endsAt); err != nil {
		return nil, err
	}
	initial, err := initialStatus(status)
	if err != nil {
		return nil, err
	}
	return &Event{
		ID:          uuid.New(),
		Name:        name,
		Description: description,
		Venue:       venue,
		StartsAt:    startsAt,
		EndsAt:      endsAt,
		CreatedAt:   time.Now().UTC(),
		Status:      initial,
	}, nil
}

func sameStoredInstant(a, b time.Time) bool {
	return a.Truncate(time.Microsecond).Equal(b.Truncate(time.Microsecond))
}

func (e Event) announcesDateChanges() bool {
	return e.Status == EventOnSale || e.Status == EventPaused
}

func (e *Event) UpdateDetails(name, description, venue string, startsAt, endsAt, now time.Time) (changed []string, rescheduled bool, err error) {
	if err := ValidateEventDetails(name, description, venue, startsAt, endsAt, now); err != nil {
		return nil, false, err
	}
	if e.Status == EventCancelled || e.HasEnded(now) {
		return nil, false, ErrEventNotEditable
	}

	startMoved := !sameStoredInstant(e.StartsAt, startsAt)
	endMoved := !sameStoredInstant(e.EndsAt, endsAt)
	changed = []string{}
	if e.Name != name {
		changed = append(changed, "name")
	}
	if e.Description != description {
		changed = append(changed, "description")
	}
	if e.Venue != venue {
		changed = append(changed, "venue")
	}
	if startMoved {
		changed = append(changed, "starts_at")
	}
	if endMoved {
		changed = append(changed, "ends_at")
	}

	e.Name, e.Description, e.Venue, e.StartsAt, e.EndsAt = name, description, venue, startsAt, endsAt
	return changed, e.announcesDateChanges() && (startMoved || endMoved), nil
}

func (e *Event) Publish(now time.Time) error { return e.moveStatus(EventDraft, EventOnSale, now) }
func (e *Event) Pause(now time.Time) error   { return e.moveStatus(EventOnSale, EventPaused, now) }
func (e *Event) Resume(now time.Time) error  { return e.moveStatus(EventPaused, EventOnSale, now) }

func ValidateCancelReason(reason string) (string, error) {
	reason = strings.TrimSpace(reason)
	if reason == "" || utf8.RuneCountInString(reason) > MaxCancelReasonLength || strings.ContainsRune(reason, 0) {
		return "", ErrInvalidCancelReason
	}
	return reason, nil
}

func (e *Event) Cancel(reason string, now time.Time) error {
	reason, err := ValidateCancelReason(reason)
	if err != nil {
		return err
	}
	if (e.Status != EventOnSale && e.Status != EventPaused) || e.HasEnded(now) {
		return ErrInvalidTransition
	}
	e.Status = EventCancelled
	e.CancelReason = &reason
	e.StatusChangedAt = &now
	return nil
}

func (e *Event) moveStatus(from, to EventStatus, now time.Time) error {
	if e.Status != from || e.HasEnded(now) {
		return ErrInvalidTransition
	}
	e.Status = to
	e.StatusChangedAt = &now
	return nil
}

type EventChangeAction string

const (
	EventChangeCreated   EventChangeAction = "created"
	EventChangeUpdated   EventChangeAction = "updated"
	EventChangePublished EventChangeAction = "published"
	EventChangePaused    EventChangeAction = "paused"
	EventChangeResumed   EventChangeAction = "resumed"
	EventChangeCancelled EventChangeAction = "cancelled"
)

type EventChange struct {
	ID            uuid.UUID
	EventID       uuid.UUID
	ActorID       uuid.UUID
	Action        EventChangeAction
	FromStatus    *EventStatus
	ToStatus      *EventStatus
	Reason        *string
	ChangedFields []string
	OccurredAt    time.Time
}

func NewEventCreatedChange(e Event, actorID uuid.UUID) EventChange {
	to := e.Status
	return EventChange{
		ID:            uuid.New(),
		EventID:       e.ID,
		ActorID:       actorID,
		Action:        EventChangeCreated,
		ToStatus:      &to,
		ChangedFields: []string{},
		OccurredAt:    e.CreatedAt,
	}
}

func NewStatusChange(action EventChangeAction, e Event, actorID uuid.UUID, from EventStatus, now time.Time) EventChange {
	to := e.Status
	return EventChange{
		ID:            uuid.New(),
		EventID:       e.ID,
		ActorID:       actorID,
		Action:        action,
		FromStatus:    &from,
		ToStatus:      &to,
		Reason:        e.CancelReason,
		ChangedFields: []string{},
		OccurredAt:    now,
	}
}

func NewUpdatedChange(e Event, actorID uuid.UUID, changed []string, now time.Time) EventChange {
	return EventChange{
		ID:            uuid.New(),
		EventID:       e.ID,
		ActorID:       actorID,
		Action:        EventChangeUpdated,
		ChangedFields: changed,
		OccurredAt:    now,
	}
}

const MaxSeatsPerEvent = 200_000

type SectionSpec struct {
	Name        string
	Rows        int
	SeatsPerRow int
	PriceMinor  int64
}

type SeatException struct {
	Section    string
	Row        string
	Number     string
	Remove     bool
	PriceMinor *int64
}

type LayoutSpec struct {
	Sections   []SectionSpec
	Exceptions []SeatException
}

type seatAdjust struct {
	remove bool
	price  *int64
}

func seatKey(section, row, number string) string {
	return section + "\x00" + row + "\x00" + number
}

func NewEventWithSeats(name, description, venue string, startsAt, endsAt time.Time, status EventStatus, layout LayoutSpec) (*Event, []Seat, error) {
	event, err := NewEvent(name, description, venue, startsAt, endsAt, status)
	if err != nil {
		return nil, nil, err
	}

	sections, err := validateSections(layout.Sections)
	if err != nil {
		return nil, nil, err
	}

	adjustments, err := indexExceptions(layout.Exceptions, sections)
	if err != nil {
		return nil, nil, err
	}

	seats, err := initSeats(event.ID, layout.Sections, adjustments)
	if err != nil {
		return nil, nil, err
	}
	if len(seats) == 0 {
		return nil, nil, ErrEventRequiresSeats
	}
	return event, seats, nil
}

func validateSections(specs []SectionSpec) (map[string]SectionSpec, error) {
	if len(specs) == 0 {
		return nil, ErrEventRequiresSeats
	}

	byName := make(map[string]SectionSpec, len(specs))
	total := 0
	for _, s := range specs {
		s.Name = strings.TrimSpace(s.Name)
		if s.Name == "" || s.Rows < 1 || s.SeatsPerRow < 1 || s.PriceMinor < 0 {
			return nil, ErrInvalidLayout
		}
		if utf8.RuneCountInString(s.Name) > MaxSectionNameLength {
			return nil, ErrInvalidLayout
		}
		if _, dup := byName[s.Name]; dup {
			return nil, ErrInvalidLayout
		}
		if s.Rows > MaxSeatsPerEvent || s.SeatsPerRow > MaxSeatsPerEvent {
			return nil, ErrLayoutTooLarge
		}
		byName[s.Name] = s

		total += s.Rows * s.SeatsPerRow
		if total > MaxSeatsPerEvent {
			return nil, ErrLayoutTooLarge
		}
	}
	return byName, nil
}

func indexExceptions(exceptions []SeatException, sections map[string]SectionSpec) (map[string]seatAdjust, error) {
	byKey := make(map[string]seatAdjust, len(exceptions))
	for _, ex := range exceptions {
		sec, ok := sections[strings.TrimSpace(ex.Section)]
		if !ok {
			return nil, ErrInvalidLayout
		}
		row, err1 := strconv.Atoi(ex.Row)
		num, err2 := strconv.Atoi(ex.Number)
		if err1 != nil || err2 != nil || row < 1 || row > sec.Rows || num < 1 || num > sec.SeatsPerRow {
			return nil, ErrInvalidLayout
		}
		if !ex.Remove && ex.PriceMinor == nil {
			return nil, ErrInvalidLayout
		}
		if ex.PriceMinor != nil && *ex.PriceMinor < 0 {
			return nil, ErrInvalidLayout
		}
		key := seatKey(sec.Name, ex.Row, ex.Number)
		if _, dup := byKey[key]; dup {
			return nil, ErrInvalidLayout
		}
		byKey[key] = seatAdjust{remove: ex.Remove, price: ex.PriceMinor}
	}
	return byKey, nil
}

func initSeats(eventID uuid.UUID, specs []SectionSpec, adjustments map[string]seatAdjust) ([]Seat, error) {
	total := 0
	for _, s := range specs {
		total += s.Rows * s.SeatsPerRow
	}

	seats := make([]Seat, 0, total)
	for _, s := range specs {
		secName := strings.TrimSpace(s.Name)
		for r := 1; r <= s.Rows; r++ {
			rs := strconv.Itoa(r)
			for n := 1; n <= s.SeatsPerRow; n++ {
				ns := strconv.Itoa(n)

				price := s.PriceMinor
				if a, ok := adjustments[seatKey(secName, rs, ns)]; ok {
					if a.remove {
						continue
					}
					if a.price != nil {
						price = *a.price
					}
				}

				seat, err := NewSeat(eventID, secName, rs, ns, price)
				if err != nil {
					return nil, err
				}
				seats = append(seats, *seat)
			}
		}
	}
	return seats, nil
}

type Seat struct {
	ID         uuid.UUID
	EventID    uuid.UUID
	Section    string
	Row        string
	Number     string
	Status     string
	PriceMinor int64
}

func NewSeat(eventID uuid.UUID, section, row, number string, priceMinor int64) (*Seat, error) {
	if eventID == uuid.Nil {
		return nil, ErrInvalidSeat
	}
	if strings.TrimSpace(number) == "" {
		return nil, ErrInvalidSeat
	}
	if priceMinor < 0 {
		return nil, ErrInvalidSeat
	}
	return &Seat{
		ID:         uuid.New(),
		EventID:    eventID,
		Section:    section,
		Row:        row,
		Number:     number,
		Status:     SeatAvailable,
		PriceMinor: priceMinor,
	}, nil
}

func (s *Seat) Reserve() error {
	if s.Status != SeatAvailable {
		return ErrSeatUnavailable
	}
	s.Status = SeatReserved
	return nil
}

func (s *Seat) Release() error {
	if s.Status != SeatReserved {
		return ErrSeatUnavailable
	}
	s.Status = SeatAvailable
	return nil
}

func (s *Seat) IsAvailable() bool { return s.Status == SeatAvailable }

const (
	ReservationHeld      = "held"
	ReservationFinalized = "finalized"
	ReservationReleased  = "released"
)

type SeatReservation struct {
	BookingID uuid.UUID
	EventID   uuid.UUID
	SeatIDs   []uuid.UUID
	Status    string
}

func (r *SeatReservation) Finalize() error {
	switch r.Status {
	case ReservationHeld:
		r.Status = ReservationFinalized
		return nil
	case ReservationFinalized, ReservationReleased:
		return nil
	default:
		return ErrReservationNotHeld
	}
}

func cancellationFreesConfirmedSeats(reason string) bool {
	switch reason {
	case ReasonUserCancelled, ReasonEventCancelled, ReasonAdminCancelled:
		return true
	default:
		return false
	}
}

func (r *SeatReservation) Release(reason string) error {
	switch {
	case r.Status == ReservationHeld,
		r.Status == ReservationFinalized && cancellationFreesConfirmedSeats(reason):
		r.Status = ReservationReleased
		return nil
	case r.Status == ReservationReleased:
		return nil
	default:
		return ErrReservationNotHeld
	}
}
