// Shared wire code; the UI classifies only a confirmed capacity response,
// not arbitrary network errors, 409s or temporarily unavailable configuration.
export const REMINDER_CAPACITY_CODE='reminder-capacity';
export class ReminderCapacityError extends Error{
 constructor(){super('Ride reminder capacity reached');this.name='ReminderCapacityError';}
}
export const isReminderCapacity=(error:unknown):error is ReminderCapacityError=>error instanceof ReminderCapacityError;
export const REMINDER_CAPACITY_MESSAGE='Ride reminders are currently full. You can keep playing normally without reminders and try again later.';
