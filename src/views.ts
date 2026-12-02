import { ADMIN, fields, giftFields, mailFor, status, type Announcement, type Channel, type GiftNumber, type Settings, type State, type Wishlist } from './data';

type AnonymousRecipient = {
  giftNumber: GiftNumber;
  wishes: Partial<Wishlist>;
};

export type ParticipantView = {
  firstName: string;
  wishes?: Wishlist;
  ready: boolean;
  withdrawn: boolean;
  status: string;
  drawn: boolean;
  hasRecipient: boolean;
  ownGiftNumber?: GiftNumber;
  recipient?: AnonymousRecipient;
  unread: number;
  settings: Settings;
  announcements: Announcement[];
};

type MailMessage = { id: string; body: string; time: number; mine: boolean; unread: boolean };
export type MailView = {
  recipientGiftNumber: GiftNumber;
  dialogs: Record<Channel, MailMessage[]>;
};

export type OrganizerEmployee = {
  id: string;
  name: string;
  login: string;
  inviteCode?: string;
  activated: boolean;
  withdrawn: boolean;
  assigned: boolean;
  opened: boolean;
  ready: boolean;
  status: string;
};

export type OrganizerView = {
  employees: OrganizerEmployee[];
  drawn: boolean;
  settings: Settings;
  announcements: Announcement[];
};

function openedRecipient(state: State, id: string): AnonymousRecipient | undefined {
  const recipientId = state.pairs[id];
  const giftNumber = state.giftNumbers?.[recipientId];
  if (!giftNumber) return;
  const wishlist = state.employees.find(person => person.id === recipientId)?.wishes;
  const wishes: Partial<Wishlist> = {};
  for (const { key } of [...giftFields, ...fields]) {
    const text = wishlist?.[key];
    if (typeof text === 'string' && text.trim()) wishes[key] = text;
  }
  return { giftNumber, wishes };
}

export function participantView(state: State): ParticipantView | undefined {
  const person = state.employees.find(item => item.id === state.session);
  if (!person) return;
  const recipient = state.drawn && person.opened ? openedRecipient(state, person.id) : undefined;
  const unread = recipient ? (['recipient', 'santa'] as const).reduce((total, channel) =>
    total + mailFor(state, person.id, channel).items.filter(message => message.unread).length, 0) : 0;
  return {
    firstName: person.name.split(' ')[0],
    wishes: person.wishes,
    ready: !!person.ready,
    withdrawn: person.withdrawn,
    status: status(person, state),
    drawn: state.drawn,
    hasRecipient: state.drawn && !!state.pairs[person.id],
    ownGiftNumber: state.drawn ? state.giftNumbers?.[person.id] : undefined,
    recipient,
    unread,
    settings: state.settings,
    announcements: state.announcements,
  };
}

export function mailView(state: State): MailView | undefined {
  const person = state.employees.find(item => item.id === state.session);
  if (!state.drawn || !person?.opened) return;
  const recipientGiftNumber = state.giftNumbers?.[state.pairs[person.id]];
  if (!recipientGiftNumber) return;
  return {
    recipientGiftNumber,
    dialogs: {
      recipient: mailFor(state, person.id, 'recipient').items,
      santa: mailFor(state, person.id, 'santa').items,
    },
  };
}

export function organizerView(state: State): OrganizerView | undefined {
  if (state.session !== ADMIN) return;
  return {
    drawn: state.drawn,
    settings: state.settings,
    announcements: state.announcements,
    employees: state.employees.map(person => ({
      id: person.id,
      name: person.name,
      login: person.login,
      inviteCode: person.password ? undefined : person.code,
      activated: !!person.password,
      withdrawn: person.withdrawn,
      assigned: !!state.pairs[person.id],
      opened: !!person.opened,
      ready: !!person.ready,
      status: status(person, state),
    })),
  };
}
