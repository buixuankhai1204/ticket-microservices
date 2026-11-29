package metrics

import (
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
)

var stuckHeldReservations = promauto.NewGauge(prometheus.GaugeOpts{
	Name: "seat_reservations_stuck_held",
	Help: "Seat holds older than SEAT_HOLD_TIMEOUT that no BookingConfirmed or BookingCancelled has settled.",
})

func SetStuckHeldReservations(count int) {
	stuckHeldReservations.Set(float64(count))
}
