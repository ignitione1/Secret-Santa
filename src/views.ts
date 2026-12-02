import type { Announcement, Channel, GiftNumber, Phase, Settings, Wishlist } from './data';

export type AnonymousRecipient = { giftNumber: GiftNumber; wishes: Partial<Wishlist> };
export type Unread = Record<Channel, number>;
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
  unread: Unread;
};
export type MailMessage = { id: number; body: string; time: number; mine: boolean; unread: boolean };
export type MailPageView = { items: MailMessage[]; more: boolean };
export type OrganizerEmployee = {
  id: string; name: string; login: string; activated: boolean; withdrawn: boolean;
  assigned: boolean; opened: boolean; ready: boolean; status: string;
};
export type OrganizerView = {
  employees: OrganizerEmployee[]; drawn: boolean; settings: Settings; announcements: Announcement[];
  statistics: { invited: number; active: number; members: number; withdrawn: number; opened: number; ready: number };
};
type EventView = { now: number; phase: Phase; settings: Settings; members: number };
export type ServerView = EventView & (
  { role: 'participant'; account: ParticipantView; announcements: Announcement[] } | { role: 'organizer' | null }
);
export type Invitation = { name: string; login: string; code: string };
