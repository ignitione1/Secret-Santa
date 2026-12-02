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
  'После жеребьёвки посмотри свой подарочный номер и открой конверт, чтобы узнать номер получателя.',
  'Прочитай анонимную анкету получателя.',
  'Выбери и купи подарок в пределах бюджета.',
  'Упакуй подарок.',
  'Напиши на упаковке только номер получателя. Имена отправителя и получателя оставь в секрете.',
  'Оставь подарок под новогодней ёлкой.',
  'В день вручения забери подарок со своим номером.',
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
  { key: 'interests', title: 'Мои увлечения и интересы', placeholder: 'Расскажи, как любишь проводить время' },
  { key: 'colors', title: 'Любимые цвета', placeholder: 'Например, зелёный' },
  { key: 'size', title: 'Размер одежды', placeholder: 'Например, 44 (M)' },
  { key: 'avoid', title: 'Что лучше не дарить', placeholder: 'Укажи, что тебе может не подойти' },
  { key: 'extra', title: 'Дополнительная информация для Санты', placeholder: 'Всё, что поможет Санте выбрать подарок' },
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
