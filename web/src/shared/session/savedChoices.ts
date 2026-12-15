const PREFIX = 'tickets.selection.';

export const savedChoiceKey = (name: string) => `${PREFIX}${name}`;

export function forgetSavedChoices(): void {
  Object.keys(sessionStorage)
    .filter((key) => key.startsWith(PREFIX))
    .forEach((key) => sessionStorage.removeItem(key));
}

export function rememberSeatChoice(eventId: string, seatIds: string[]): void {
  sessionStorage.setItem(savedChoiceKey(eventId), JSON.stringify(seatIds));
}
