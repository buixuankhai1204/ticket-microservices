use super::discount::DiscountStatus;
use super::entities::BookingStatus;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BookingTally {
    pub status: BookingStatus,
    pub discount_status: Option<DiscountStatus>,
    pub checked_in: bool,
    pub bookings: i64,
    pub seats: i64,
    pub subtotal_minor: Option<i64>,
    pub discount_minor: Option<i64>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct StatusCounts {
    pub pending: i64,
    pub held: i64,
    pub confirmed: i64,
    pub cancelled: i64,
}

impl StatusCounts {
    fn slot(&mut self, status: BookingStatus) -> &mut i64 {
        match status {
            BookingStatus::Pending => &mut self.pending,
            BookingStatus::Held => &mut self.held,
            BookingStatus::Confirmed => &mut self.confirmed,
            BookingStatus::Cancelled => &mut self.cancelled,
        }
    }

    pub fn open(&self) -> i64 {
        self.pending
            .saturating_add(self.held)
            .saturating_add(self.confirmed)
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct BookingSummary {
    pub by_status: StatusCounts,
    pub confirmed_seats: i64,
    pub ticket_value_minor: i64,
    pub discount_minor: i64,
    pub checked_in_bookings: i64,
    pub checked_in_seats: i64,
}

impl BookingSummary {
    pub fn from_tallies(tallies: &[BookingTally]) -> Self {
        tallies.iter().fold(Self::default(), |mut summary, tally| {
            let count = summary.by_status.slot(tally.status);
            *count = count.saturating_add(tally.bookings);
            if tally.status != BookingStatus::Confirmed {
                return summary;
            }
            summary.confirmed_seats = summary.confirmed_seats.saturating_add(tally.seats);
            summary.ticket_value_minor = summary
                .ticket_value_minor
                .saturating_add(tally.subtotal_minor.unwrap_or(0));
            if tally.discount_status == Some(DiscountStatus::Applied) {
                summary.discount_minor = summary
                    .discount_minor
                    .saturating_add(tally.discount_minor.unwrap_or(0));
            }
            if tally.checked_in {
                summary.checked_in_bookings =
                    summary.checked_in_bookings.saturating_add(tally.bookings);
                summary.checked_in_seats = summary.checked_in_seats.saturating_add(tally.seats);
            }
            summary
        })
    }

    pub fn net_minor(&self) -> i64 {
        self.ticket_value_minor.saturating_sub(self.discount_minor)
    }

    pub fn open_bookings(&self) -> i64 {
        self.by_status.open()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tally(
        status: BookingStatus,
        discount_status: Option<DiscountStatus>,
        checked_in: bool,
        (bookings, seats): (i64, i64),
        subtotal_minor: Option<i64>,
        discount_minor: Option<i64>,
    ) -> BookingTally {
        BookingTally {
            status,
            discount_status,
            checked_in,
            bookings,
            seats,
            subtotal_minor,
            discount_minor,
        }
    }

    #[test]
    fn only_confirmed_bookings_carry_value_and_only_their_applied_discounts_are_taken_off() {
        use BookingStatus::{Cancelled, Confirmed, Held, Pending};
        use DiscountStatus::{Applied, Rejected};
        let summary = BookingSummary::from_tallies(&[
            tally(
                Confirmed,
                Some(Applied),
                true,
                (2, 3),
                Some(2_000),
                Some(200),
            ),
            tally(
                Confirmed,
                Some(Rejected),
                false,
                (1, 1),
                Some(500),
                Some(50),
            ),
            tally(Confirmed, None, false, (4, 6), None, None),
            tally(Confirmed, None, true, (1, 2), Some(300), None),
            tally(Held, Some(Applied), false, (1, 1), Some(700), Some(70)),
            tally(Pending, None, false, (3, 3), None, None),
            tally(Cancelled, Some(Applied), true, (2, 4), Some(900), Some(90)),
        ]);

        assert_eq!(
            summary.by_status,
            StatusCounts {
                pending: 3,
                held: 1,
                confirmed: 8,
                cancelled: 2
            }
        );
        assert_eq!(summary.open_bookings(), 12);
        assert_eq!(summary.confirmed_seats, 12);
        assert_eq!(summary.ticket_value_minor, 2_800);
        assert_eq!(summary.discount_minor, 200);
        assert_eq!(summary.net_minor(), 2_600);
        assert_eq!(
            (summary.checked_in_bookings, summary.checked_in_seats),
            (3, 5)
        );
    }

    #[test]
    fn sums_saturate_instead_of_overflowing() {
        let huge = tally(
            BookingStatus::Confirmed,
            Some(DiscountStatus::Applied),
            true,
            (i64::MAX, i64::MAX),
            Some(i64::MAX),
            Some(i64::MAX),
        );
        let summary = BookingSummary::from_tallies(&[huge.clone(), huge]);

        assert_eq!(summary.by_status.confirmed, i64::MAX);
        assert_eq!(summary.open_bookings(), i64::MAX);
        assert_eq!(summary.ticket_value_minor, i64::MAX);
        assert_eq!(summary.net_minor(), 0);
        assert_eq!(summary.checked_in_seats, i64::MAX);

        let empty = BookingSummary::from_tallies(&[]);
        assert_eq!((empty.open_bookings(), empty.net_minor()), (0, 0));
    }
}
