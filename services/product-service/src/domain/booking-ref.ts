import {
  BookingCancelledError,
  BookingHoldExpiredError,
  BookingNotConfirmedError,
  NotFoundError,
} from './errors.js';

export type BookingRefStatus = 'held' | 'confirmed' | 'cancelled';

export interface BookingRefProps {
  bookingId: string;
  userId: string;
  ticketedEventId: string;
  status: BookingRefStatus;
  holdExpiresAt: Date | null;
  updatedAt: Date;
}

export type BookingRefIdentity = Pick<
  BookingRefProps,
  'bookingId' | 'userId' | 'ticketedEventId'
>;

export class BookingRef {
  readonly bookingId: string;
  readonly userId: string;
  readonly ticketedEventId: string;
  readonly status: BookingRefStatus;
  readonly holdExpiresAt: Date | null;
  readonly updatedAt: Date;

  private constructor(props: BookingRefProps) {
    this.bookingId = props.bookingId;
    this.userId = props.userId;
    this.ticketedEventId = props.ticketedEventId;
    this.status = props.status;
    this.holdExpiresAt = props.holdExpiresAt;
    this.updatedAt = props.updatedAt;
  }

  static restore(props: BookingRefProps): BookingRef {
    return new BookingRef(props);
  }

  static held(
    input: BookingRefIdentity,
    holdExpiresAt: Date,
    now: Date,
  ): BookingRef {
    return new BookingRef({
      ...input,
      status: 'held',
      holdExpiresAt,
      updatedAt: now,
    });
  }

  static confirmed(input: BookingRefIdentity, now: Date): BookingRef {
    return new BookingRef({
      ...input,
      status: 'confirmed',
      holdExpiresAt: null,
      updatedAt: now,
    });
  }

  static cancelled(input: BookingRefIdentity, now: Date): BookingRef {
    return new BookingRef({
      ...input,
      status: 'cancelled',
      holdExpiresAt: null,
      updatedAt: now,
    });
  }

  assertOrderableBy(userId: string, now: Date): void {
    if (this.userId !== userId) {
      throw new NotFoundError('booking not found');
    }
    if (this.status === 'cancelled') {
      throw new BookingCancelledError();
    }
    if (this.status === 'confirmed') {
      return;
    }
    if (this.status !== 'held' || this.holdExpiresAt === null) {
      throw new BookingNotConfirmedError();
    }
    if (now.getTime() < this.holdExpiresAt.getTime()) {
      return;
    }
    throw new BookingHoldExpiredError();
  }
}
