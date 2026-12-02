export type Wishlist = Record<'wants' | 'interests' | 'colors' | 'size' | 'avoid' | 'extra', string>
  & Partial<Record<'wantsSecond' | 'wantsThird', string>>;
export type Phase = 'before' | 'registration' | 'closed' | 'awaitingDraw' | 'drawn' | 'draw' | 'delivery' | 'finished';
export type Channel = 'recipient' | 'santa';
export type GiftNumber = string;
export type Announcement = { id: string; title: string; body: string };
export type Settings = {
  title: string; min: number; max: number; start: string; end: string; drawAt: string;
  delivery: string; timezone: string; place: string; rules: string;
};

export const giftHandoverSteps = [
  'Откройте ссылку из приглашения или введите код. Придумайте пароль, чтобы войти.',
  'Напишите письмо Санте. Достаточно указать один подарок, который вас порадует.',
  'После жеребьёвки откройте конверт. В нём будут пожелания коллеги и его номер.',
  'Выберите подарок в пределах бюджета. На упаковке напишите только номер из конверта.',
  'В день вручения положите подарок под ёлку. Свой подарок ищите по номеру из личного кабинета.',
];
export const phaseNames: Record<Phase, string> = {
  before: 'Ожидание регистрации', registration: 'Открыта регистрация', closed: 'Регистрация закрыта',
  awaitingDraw: 'Ожидаем жеребьёвку', drawn: 'Жеребьёвка проведена', draw: 'Подготовка подарков',
  delivery: 'День вручения', finished: 'Мероприятие завершено',
};
type WishField = { key: keyof Wishlist; title: string; placeholder: string };
export const giftFields: WishField[] = [
  { key: 'wants', title: 'Первый вариант', placeholder: 'Например, хороший чай' },
  { key: 'wantsSecond', title: 'Второй вариант', placeholder: 'Например, книга' },
  { key: 'wantsThird', title: 'Третий вариант', placeholder: 'Например, настольная игра' },
];
export const fields: WishField[] = [
  { key: 'interests', title: 'Мои увлечения и интересы', placeholder: 'Например, люблю читать или готовить' },
  { key: 'colors', title: 'Любимые цвета', placeholder: 'Например, зелёный' },
  { key: 'size', title: 'Размер одежды', placeholder: 'Например, 44 (M)' },
  { key: 'avoid', title: 'Что лучше не дарить', placeholder: 'Например, духи или сладости' },
  { key: 'extra', title: 'Что ещё стоит знать Санте', placeholder: 'Например, люблю чай без добавок' },
];
export const emptyWishes: Required<Wishlist> = {
  wants: '', wantsSecond: '', wantsThird: '', interests: '', colors: '', size: '', avoid: '', extra: '',
};
export const date = (value: string) => new Date(value);
export const formatDate = (value: string, timeZone: string) => date(value).toLocaleDateString('ru-RU', {
  timeZone, day: 'numeric', month: 'long', year: 'numeric',
});
export const money = (settings: Settings) => settings.min.toLocaleString('ru-RU') + ' – ' + settings.max.toLocaleString('ru-RU') + ' ₽';
export const formatGiftNumber = (number: GiftNumber) => '№\u00a0' + number;

const russianPlurals = new Intl.PluralRules('ru');
export function pluralForm(value: number, [one, few, many]: readonly [string, string, string]) {
  const form = russianPlurals.select(value);
  return form === 'one' ? one : form === 'few' ? few : many;
}
