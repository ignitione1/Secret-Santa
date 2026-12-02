import { useState } from 'react';
import { CalendarDays, Clipboard, Gift, Megaphone, Settings2, Shuffle, Users } from 'lucide-react';
import { createEmployee, date, newCode, phaseNames, updateEmployee, type Announcement, type Phase, type Settings } from './data';
import type { Commit } from './pages';
import type { OrganizerEmployee, OrganizerView } from './views';

const sections = [{ key: 'stats', title: 'Сводка', Icon: Gift }, { key: 'employees', title: 'Сотрудники', Icon: Users }, { key: 'settings', title: 'Настройки', Icon: Settings2 }, { key: 'draw', title: 'Жеребьёвка', Icon: Shuffle }, { key: 'news', title: 'Объявления', Icon: Megaphone }] as const;
type Section = typeof sections[number]['key'];
const fieldLabels = { title: 'Название мероприятия', min: 'Минимальный бюджет', max: 'Максимальный бюджет', start: 'Открытие регистрации', end: 'Закрытие регистрации', drawAt: 'Жеребьёвка', delivery: 'Вручение подарков', place: 'Место вручения', rules: 'Правила участия' };
const dates = ['start', 'end', 'drawAt', 'delivery'] as const;

export default function Admin({ state, phase, commit, runDraw }: { state: OrganizerView; phase: Phase; commit: Commit; runDraw: () => void | Promise<void> }) {
  const [section, setSection] = useState<Section>('stats');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<OrganizerEmployee>();
  const [settings, setSettings] = useState(state.settings);
  const [news, setNews] = useState<Announcement>({ id: '', title: '', body: '' });
  const [uploading, setUploading] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const invited = state.employees.length;
  const active = state.employees.filter(person => person.activated).length;
  const members = state.employees.filter(person => person.activated && !person.withdrawn).length;
  const withdrawn = state.employees.filter(person => person.withdrawn).length;
  const opened = state.employees.filter(person => person.opened).length;
  const ready = state.employees.filter(person => person.ready).length;
  const people = state.employees.filter(person => (person.name + ' ' + person.login).toLowerCase().includes(search.trim().toLowerCase()) && (!filter || person.status === filter));
  const stats = [['Приглашены', invited], ['Активировали аккаунт', active], ['Участвуют', members], ['Отказались', withdrawn], ['Конверты открыты', opened], ['Подарки готовы', ready], ['Готовность', (members ? Math.round(100 * ready / members) : 0) + '%']];
  const act = async (operation: () => void | Promise<void>, success: string) => {
    setError(''); setNotice('');
    try { await operation(); setNotice(success); } catch (issue) { setError((issue as Error).message); }
  };
  return <main className="frame admin-page"><div className="eyebrow"><CalendarDays size={16} /> {phaseNames[phase]}</div><h1>Панель организатора</h1>
    <nav className="tabs" aria-label="Разделы панели">{sections.map(({ key, title, Icon }) => <button key={key} aria-current={section === key ? 'page' : undefined} onClick={() => { setSection(key); setError(''); setNotice(''); }}><Icon size={17} />{title}</button>)}</nav>
    {notice && <p className="success" role="status">{notice}</p>}{error && <p className="error" role="alert">{error}</p>}
    {section === 'stats' && <><div className="stats">{stats.map(([label, count]) => <article className="panel" key={label}><span>{label}</span><strong>{count}</strong></article>)}</div><section className="panel"><h2>Контроль подарков</h2>{state.drawn ? <ul className="status-list">{state.employees.filter(person => person.assigned).map(person => <li key={person.id}><span>{person.name}</span><span>{person.status}</span></li>)}</ul> : <p>Статусы появятся после жеребьёвки.</p>}</section></>}
    {section === 'employees' && <section className="panel"><h2>Сотрудники</h2>
      <div className="admin-tools"><label>Поиск<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Имя или логин" /></label>
        <label>Статус<select value={filter} onChange={event => setFilter(event.target.value)}><option value="">Все статусы</option>{Array.from(new Set(state.employees.map(person => person.status))).map(value => <option key={value}>{value}</option>)}</select></label></div>
      <form className="admin-tools" onSubmit={event => { event.preventDefault(); void act(() => { commit(previous => createEmployee(previous, name)); setName(''); }, 'Сотрудник добавлен, код приглашения создан.'); }}>
        <label>Имя и фамилия<input required value={name} onChange={event => setName(event.target.value)} /></label><button className="button red" disabled={state.drawn}>Добавить сотрудника</button>
      </form>
      <label className="import">Импорт из Excel (.xlsx)<input type="file" aria-label="Импорт из Excel (.xlsx)" aria-describedby="excel-format" accept=".xlsx" disabled={uploading || state.drawn} onChange={event => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        if (!file) return;
        setUploading(true);
        void act(async () => {
          const { default: readExcel } = await import('read-excel-file');
          const rows = await readExcel(file);
          const names = rows.map(row => {
            const [first, second] = row.map(value => String(value ?? '').trim());
            return [first, second].filter(Boolean).join(' ');
          }).filter(value => value && !/^(имя|фио|фамилия|сотрудник)(\s+фамилия|\s+имя)?$/i.test(value));
          if (!names.length) throw Error('В таблице нет сотрудников.');
          commit(previous => names.reduce((next, entry) => createEmployee(next, entry), previous));
        }, 'Сотрудники импортированы.').finally(() => { setUploading(false); input.value = ''; });
      }} /><small id="excel-format">Первая колонка — имя и фамилия, либо две колонки — имя и фамилия.</small></label>
      <div className="employee-table"><table><thead><tr><th>Сотрудник</th><th>Статус</th><th>Приглашение</th><th>Действия</th></tr></thead><tbody>{people.map(person =>
        <tr key={person.id}><td data-label="Сотрудник"><strong>{person.name}</strong><small>{person.login}</small></td><td data-label="Статус">{person.status}</td>
          <td data-label="Приглашение">{person.activated ? 'Активировано' : <><code>{person.inviteCode}</code><div className="table-actions"><button title="Скопировать код" onClick={() => void act(() => navigator.clipboard.writeText(person.inviteCode ?? ''), 'Код скопирован.')}><Clipboard size={14} /> Код</button><button onClick={() => void act(() => navigator.clipboard.writeText(new URL('#activate?code=' + encodeURIComponent(person.inviteCode ?? ''), location.href).href), 'Ссылка скопирована.')}>Ссылка</button></div></>}</td>
          <td data-label="Действия"><div className="table-actions"><button onClick={() => setEditing(person)}>Изменить</button>
            {person.activated ? <button onClick={() => void act(() => {
              if (window.confirm('Сбросить пароль и выдать временный пароль?')) {
                const temporary = newCode();
                commit(previous => updateEmployee(previous, person.id, { password: temporary }));
                window.prompt('Передайте сотруднику временный пароль.', temporary);
              }
            }, 'Данные сотрудника обновлены.')}>Сбросить пароль</button> : <button onClick={() => void act(() => commit(previous => updateEmployee(previous, person.id, { code: newCode() })), 'Код перевыпущен.')}>Перевыпустить код</button>}
            {!state.drawn && <button onClick={() => void act(() => commit(previous => updateEmployee(previous, person.id, { withdrawn: !person.withdrawn })), 'Статус участия обновлён.')}>{person.withdrawn ? 'Вернуть' : 'Исключить'}</button>}</div></td></tr>)}</tbody></table>
        {!people.length && <p>Сотрудники не найдены.</p>}</div>
    </section>}
    {section === 'settings' && <section className="panel"><h2>Настройки мероприятия</h2><form className="form settings-form" onSubmit={event => {
      event.preventDefault(); void act(() => {
        const values = dates.map(key => +date(settings[key]));
        if (values.some((value, index) => !Number.isFinite(value) || (index > 0 && value <= values[index - 1]))) throw Error('Даты должны идти в порядке этапов.');
        if (settings.min < 0 || settings.max < settings.min) throw Error('Проверьте диапазон бюджета.');
        commit(previous => ({ ...previous, settings }));
      }, 'Настройки сохранены.');
    }}>{(Object.keys(fieldLabels) as (keyof Settings)[]).map(key => <label key={key}>{fieldLabels[key]}
      {key === 'rules' ? <textarea required value={settings[key]} onChange={event => setSettings({ ...settings, [key]: event.target.value })} rows={4} /> : <input required min={key === 'min' || key === 'max' ? 0 : undefined} type={key === 'min' || key === 'max' ? 'number' : dates.some(value => value === key) ? 'datetime-local' : 'text'} value={settings[key]} onChange={event => setSettings({ ...settings, [key]: key === 'min' || key === 'max' ? event.target.valueAsNumber : event.target.value })} />}</label>)}
      <button className="button red">Сохранить настройки</button></form></section>}
    {section === 'draw' && <section className="panel"><h2>Жеребьёвка</h2><p>Участников: {members}</p><p>{state.drawn ? 'Жеребьёвка завершена. Номера и конверты доступны в личных кабинетах участников.' : phase !== 'closed' ? 'Запуск доступен после закрытия регистрации.' : members < 2 ? 'Нужны как минимум два участника.' : 'Всё готово. Можно запускать жеребьёвку.'}</p>
      <button className="button red" disabled={state.drawn || phase !== 'closed' || members < 2} onClick={() => setConfirm(true)}>Запустить жеребьёвку</button>
    </section>}
    {section === 'news' && <section className="panel"><h2>Объявления</h2><form className="form" onSubmit={event => {
      event.preventDefault();
      void act(() => {
        if (!news.title.trim() || !news.body.trim()) throw Error('Заполните заголовок и текст.');
        const entry = { ...news, title: news.title.trim(), body: news.body.trim(), id: news.id || crypto.randomUUID() };
        commit(previous => ({ ...previous, announcements: news.id ? previous.announcements.map(item => item.id === news.id ? entry : item) : [...previous.announcements, entry] }));
        setNews({ id: '', title: '', body: '' });
      }, 'Объявление сохранено.');
    }}><label>Заголовок<input required value={news.title} onChange={event => setNews({ ...news, title: event.target.value })} /></label><label>Текст<textarea required value={news.body} onChange={event => setNews({ ...news, body: event.target.value })} rows={4} /></label><div className="buttons"><button className="button red">{news.id ? 'Сохранить изменения' : 'Опубликовать'}</button>{news.id && <button className="button ghost" type="button" onClick={() => setNews({ id: '', title: '', body: '' })}>Отмена</button>}</div></form>
      <div className="announcements">{state.announcements.map(item => <article key={item.id}><h3>{item.title}</h3><p>{item.body}</p><div className="table-actions"><button onClick={() => setNews(item)}>Редактировать</button><button onClick={() => {
        if (window.confirm('Удалить объявление?')) void act(() => { commit(previous => ({ ...previous, announcements: previous.announcements.filter(entry => entry.id !== item.id) })); if (news.id === item.id) setNews({ id: '', title: '', body: '' }); }, 'Объявление удалено.');
      }}>Удалить</button></div></article>)}</div></section>}
    {editing && <Dialog title="Редактирование сотрудника" close={() => setEditing(undefined)}><form className="form" onSubmit={event => {
      event.preventDefault();
      void act(() => {
        const nextName = editing.name.trim().replace(/\s+/g, ' ');
        if (!nextName.includes(' ')) throw Error('Введите имя и фамилию.');
        commit(previous => updateEmployee(previous, editing.id, { name: nextName })); setEditing(undefined);
      }, 'Имя сохранено.');
    }}><label>Имя и фамилия<input required value={editing.name} onChange={event => setEditing({ ...editing, name: event.target.value })} /></label><button className="button red">Сохранить</button></form></Dialog>}
    {confirm && <Dialog title="Подтвердите жеребьёвку" close={() => setConfirm(false)}><p>Система присвоит участникам подарочные номера, распределит получателей и откроет доступ к конвертам. Действие необратимо.</p><div className="buttons"><button className="button red" onClick={() => { setConfirm(false); void act(runDraw, 'Жеребьёвка успешно завершена.'); }}>Подтвердить</button><button className="button ghost" onClick={() => setConfirm(false)}>Отмена</button></div></Dialog>}
  </main>;
}

function Dialog({ title, children, close }: { title: string; children: React.ReactNode; close: () => void }) {
  return <dialog className="dialog panel" ref={element => { if (element && !element.open) element.showModal(); }} onCancel={close}>
    <h2>{title}</h2>{children}<button className="text-button" onClick={close}>Закрыть</button>
  </dialog>;
}
