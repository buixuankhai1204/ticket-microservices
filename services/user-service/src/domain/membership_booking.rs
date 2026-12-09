use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MembershipBookingStatus {
    Confirmed,
    Cancelled,
}

impl MembershipBookingStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            MembershipBookingStatus::Confirmed => "confirmed",
            MembershipBookingStatus::Cancelled => "cancelled",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        [
            MembershipBookingStatus::Confirmed,
            MembershipBookingStatus::Cancelled,
        ]
        .into_iter()
        .find(|status| status.as_str() == value)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MembershipBooking {
    pub booking_id: Uuid,
    pub user_id: Uuid,
    pub ticketed_event_id: Uuid,
    pub status: MembershipBookingStatus,
}
