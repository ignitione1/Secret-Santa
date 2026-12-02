import { useState, type ReactNode } from 'react';
import { CalendarDays, Clipboard, Gift, Megaphone, Settings2, Shuffle, Users } from 'lucide-react';
import { api } from './api';
import { phaseNames, type Announcement, type Phase, type Settings } from './data';
import type { Invitation, OrganizerEmployee, OrganizerView } from './views';

const sections = [{ key: 'stats', title: 'Сводка', Icon: Gift }, { key: 'employees', title: 'Сотрудники', Icon: Users }, { key: 'settings', title: 'Настройки', Icon: Settings2 }, { key: 'draw', title: 'Жеребьёвка', Icon: Shuffle }, { key: 'news', title: 'Объявления', Icon: Megaphone }] as const;
type Section = typeof sections[number]['key'];
const fieldLabels = { title: 'Название мероприятия', min: 'Минимальный бюджет', max: 'Максимальный бюджет', start: 'Открытие регистрации', end: 'Закрытие регистрации', drawAt: 'Жеребьёвка', delivery: 'Вручение подарков', timezone: 'Часовой пояс', place: 'Место вручения', rules: 'Правила участия' };
const dates = ['start', 'end', 'drawAt', 'delivery'] as const;
const emptyNews = { id: '', title: '', body: '' };
const operations = {
  draw: { title: 'Подтвердите жеребьёвку', description: 'Система присвоит подарочные номера и откроет доступ к конвертам. Действие необратимо.', path: '/admin/draw' },
  close: { title: 'Закрыть регистрацию?', description: 'Участники больше не смогут активировать приглашения или редактировать письма.', path: '/admin/close-registration' },
  finish: { title: 'Завершить мероприятие?', description: 'Почта станет доступна только для чтения. Подарочные номера и анонимные анкеты сохранятся.', path: '/admin/finish' },
} as const;
const employeePath = '/admin/employees';
const codeLink = (mode: 'activate' | 'reset', code: string) => new URL('#' + mode + '?code=' + encodeURIComponent(code), location.href).href;

export default function Admin({ state, phase, refresh }: { state: OrganizerView; phase: Phase; refresh: () => Promise<void> }) {
  const [section, setSection] = useState<Section>('stats');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [name, setName] = useState('');
  const [login, setLogin] = useState('');
  const [editing, setEditing] = useState<OrganizerEmployee>();
  const [draftSettings, setDraftSettings] = useState<Settings>();
  const [news, setNews] = useState<Announcement>(emptyNews);
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState<keyof typeof operations>();
  const [preview, setPreview] = useState<string[]>();
  const [issued, setIssued] = useState<{ mode: 'activate' | 'reset'; entries: Invitation[] }>();
  const settings = draftSettings ?? state.settings;
  const { invited, active, members, withdrawn, opened, ready } = state.statistics;
  const canDraw = !state.drawn && (phase === 'closed' || phase === 'awaitingDraw') && members >= 3;
  const people = state.employees.filter(person => (person.name + ' ' + person.login).toLowerCase().includes(search.trim().toLowerCase())
    && (!filter || person.status === filter));
  const stats = [['Приглашены', invited], ['Активировали аккаунт', active], ['Участвуют', members], ['Отказались', withdrawn], ['Конверты открыты', opened], ['Подарки готовы', ready], ['Готовность', (members ? Math.round(100 * ready / members) : 0) + '%']];

  async function act(operation: () => Promise<string | void>, success = '') {
    if (pending) return;
    setPending(true);
    setError('');
    setNotice('');
    try {
      const result = await operation();
      setNotice(result ?? success);
      await refresh();
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      setPending(false);
    }
  }

  async function readImport(file: File) {
    if (file.size > 512 * 1024 || !/\.xlsx$/i.test(file.name)) throw Error('Выберите файл .xlsx размером до 512 КБ.');
    const { default: readExcel } = await import('read-excel-file');
    let rows: Awaited<ReturnType<typeof readExcel>>;
    try { rows = await readExcel(file); } catch { throw Error('Не удалось прочитать Excel. Проверьте формат файла.'); }
    const names: string[] = [];
    for (const [index, row] of rows.entries()) {
      const cells = row.slice(0, 3).map(value => value === null ? '' : typeof value === 'string' ? value.trim() : null);
      if (cells.every(value => value === '')) continue;
      if (index === 0 && cells.filter(Boolean).every(value => value && /^(имя|фио|фамилия|сотрудник|имя и фамилия|фамилия и имя)$/i.test(value))) continue;
      const fullName = cells.slice(0, 2).filter(Boolean).join(' ');
      if (cells.includes(null) || cells[2] || fullName.length > 100 || !/\S\s+\S/.test(fullName)) {
        throw Error(`Строка ${index + 1}. Укажите ФИО в первой колонке или имя и фамилию в двух колонках.`);
      }
      names.push(fullName);
      if (names.length > 50) throw Error('В одном файле допускается до 50 сотрудников.');
    }
    if (!names.length) throw Error('В файле нет сотрудников.');
    const result = await api<{ names: string[] }>(employeePath + '/import/preview', { method: 'POST', body: { names } });
    setPreview(result.names);
  }

  async function issue(person: OrganizerEmployee, mode: 'activate' | 'reset') {
    const { code } = await api<{ code: string }>(`${employeePath}/${person.id}/${mode === 'reset' ? 'reset' : 'invitation'}`, { method: 'POST' });
    setIssued({ mode, entries: [{ name: person.name, login: person.login, code }] });
  }

  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setNotice('Скопировано.'); }
    catch { setError('Не удалось скопировать. Выделите текст и скопируйте вручную.'); }
  }

  return <main className="frame admin-page"><div className="eyebrow"><CalendarDays size={16} /> {phaseNames[phase]}</div><h1>Панель организатора</h1>
    <nav className="tabs" aria-label="Разделы панели">{sections.map(({ key, title, Icon }) =>
      <button key={key} aria-current={section === key ? 'page' : undefined} onClick={() => { setSection(key); setError(''); setNotice(''); }}><Icon size={17} />{title}</button>
    )}</nav>
    {notice && <p className="success" role="status">{notice}</p>}{error && <p className="error" role="alert">{error}</p>}
    {section === 'stats' && <><div className="stats">{stats.map(([label, count]) => <article className="panel" key={label}><span>{label}</span><strong>{count}</strong></article>)}</div>
      <section className="panel"><h2>Контроль подарков</h2>{state.drawn ? <ul className="status-list">
        {state.employees.filter(person => person.assigned).map(person => <li key={person.id}><span>{person.name}</span><span>{person.status}</span></li>)}
      </ul> : <p>Статусы появятся после жеребьёвки.</p>}</section></>}
    {section === 'employees' && <section className="panel"><h2>Сотрудники</h2>
      <div className="admin-tools"><label>Поиск<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Имя или логин" /></label>
        <label>Статус<select value={filter} onChange={event => setFilter(event.target.value)}><option value="">Все статусы</option>
          {Array.from(new Set(state.employees.map(person => person.status))).map(value => <option key={value}>{value}</option>)}</select></label></div>
      <form className="admin-tools employee-create" onSubmit={event => {
        event.preventDefault();
        void act(async () => {
          const entry = await api<Invitation>(employeePath, { method: 'POST', body: { name, ...(login.trim() ? { login } : {}) } });
          setName(''); setLogin(''); setIssued({ mode: 'activate', entries: [entry] });
        }, 'Сотрудник добавлен.');
      }}>
        <label>Имя и фамилия<input required maxLength={100} value={name} onChange={event => setName(event.target.value)} /></label>
        <label>Логин по желанию<input maxLength={32} value={login} onChange={event => setLogin(event.target.value)} /></label>
        <button className="button red" disabled={pending || state.drawn}>Добавить сотрудника</button>
      </form>
      <label className="import">Импорт из Excel (.xlsx)<input type="file" aria-describedby="excel-format" accept=".xlsx" disabled={pending || state.drawn} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = '';
        if (file) void act(() => readImport(file));
      }} /><small id="excel-format">ФИО в первой колонке или имя и фамилия в двух. До 50 сотрудников, до 512 КБ.</small></label>
      <div className="employee-table"><table><thead><tr><th>Сотрудник</th><th>Статус</th><th>Приглашение</th><th>Действия</th></tr></thead><tbody>
        {people.map(person => <tr key={person.id}><td data-label="Сотрудник"><strong>{person.name}</strong><small>{person.login}</small></td>
          <td data-label="Статус">{person.status}</td><td data-label="Приглашение">{person.activated ? 'Активировано' : 'Ожидает активации'}</td>
          <td data-label="Действия"><div className="table-actions">
            <button disabled={pending} onClick={() => setEditing(person)}>Изменить</button>
            {person.activated ? <button disabled={pending} onClick={() => {
              if (window.confirm('Выдать код сброса пароля и завершить все сессии сотрудника?')) void act(() => issue(person, 'reset'));
            }}>Сбросить пароль</button> : <button disabled={pending} onClick={() => void act(() => issue(person, 'activate'))}>Перевыпустить код</button>}
            {!state.drawn && <button disabled={pending} onClick={() => void act(() => api(`${employeePath}/${person.id}/participation`,
              { method: 'PUT', body: { withdrawn: !person.withdrawn } }), 'Статус участия обновлён.')}>{person.withdrawn ? 'Вернуть' : 'Исключить'}</button>}
          </div></td></tr>)}</tbody></table>
        {!people.length && <p>Сотрудники не найдены.</p>}</div>
    </section>}
    {section === 'settings' && <section className="panel"><h2>Настройки мероприятия</h2><form className="form settings-form" onSubmit={event => {
      event.preventDefault(); void act(async () => {
        await api('/admin/settings', { method: 'PUT', body: settings });
        setDraftSettings(undefined);
      }, 'Настройки сохранены.');
    }}>{(Object.keys(fieldLabels) as (keyof Settings)[]).map(key => {
      const numeric = key === 'min' || key === 'max';
      const isDate = dates.some(value => value === key);
      return <label key={key}>{fieldLabels[key]}
        {key === 'rules' ? <textarea required maxLength={4000} value={settings[key]}
          onChange={event => setDraftSettings({ ...settings, [key]: event.target.value })} rows={4} /> :
          <input required min={numeric ? 0 : undefined} type={numeric ? 'number' : isDate ? 'datetime-local' : 'text'}
            readOnly={(state.drawn || phase === 'finished') && (isDate || key === 'timezone')} value={settings[key]}
            onChange={event => setDraftSettings({ ...settings, [key]: numeric ? event.target.valueAsNumber : event.target.value })} />}
      </label>;
    })}<button className="button red" disabled={pending}>Сохранить настройки</button></form></section>}
    {section === 'draw' && <section className="panel"><h2>Жеребьёвка</h2><p>Участников: {members}</p>
      <p>{state.drawn ? 'Жеребьёвка завершена. Номера и конверты доступны в личных кабинетах участников.'
        : phase === 'finished' ? 'Мероприятие завершено.' : phase !== 'closed' && phase !== 'awaitingDraw' ? 'Запуск доступен после закрытия регистрации.'
          : members < 3 ? 'Нужны как минимум три участника.' : 'Всё готово. Можно запускать жеребьёвку.'}</p>
      <div className="buttons">
        {phase === 'registration' && <button className="button ghost" disabled={pending} onClick={() => setConfirm('close')}>Закрыть регистрацию</button>}
        {!state.drawn && <button className="button red" disabled={pending || !canDraw} onClick={() => setConfirm('draw')}>Запустить жеребьёвку</button>}
        {state.drawn && phase !== 'finished' && <button className="button red" disabled={pending} onClick={() => setConfirm('finish')}>Завершить мероприятие</button>}
      </div>
    </section>}
    {section === 'news' && <section className="panel"><h2>Объявления</h2><form className="form" onSubmit={event => {
      event.preventDefault();
      void act(async () => {
        await api('/admin/announcements' + (news.id ? '/' + news.id : ''), { method: news.id ? 'PUT' : 'POST', body: { title: news.title, body: news.body } });
        setNews(emptyNews);
      }, 'Объявление сохранено.');
    }}><label>Заголовок<input required maxLength={160} value={news.title} onChange={event => setNews({ ...news, title: event.target.value })} /></label>
      <label>Текст<textarea required maxLength={4000} value={news.body} onChange={event => setNews({ ...news, body: event.target.value })} rows={4} /></label>
      <div className="buttons"><button className="button red" disabled={pending}>{news.id ? 'Сохранить изменения' : 'Опубликовать'}</button>
        {news.id && <button className="button ghost" type="button" onClick={() => setNews(emptyNews)}>Отмена</button>}</div></form>
      <div className="announcements">{state.announcements.map(item => <article key={item.id}><h3>{item.title}</h3><p>{item.body}</p>
        <div className="table-actions"><button onClick={() => setNews(item)}>Редактировать</button><button disabled={pending} onClick={() => {
          if (window.confirm('Удалить объявление?')) void act(async () => {
            await api('/admin/announcements/' + item.id, { method: 'DELETE' });
            if (news.id === item.id) setNews(emptyNews);
          }, 'Объявление удалено.');
        }}>Удалить</button></div></article>)}</div></section>}
    {editing && <Dialog title="Редактирование сотрудника" close={() => setEditing(undefined)}><form className="form" onSubmit={event => {
      event.preventDefault();
      void act(async () => {
        await api(employeePath + '/' + editing.id, { method: 'PATCH', body: { name: editing.name, login: editing.login } });
        setEditing(undefined);
      }, 'Данные сотрудника сохранены.');
    }}><label>Имя и фамилия<input required maxLength={100} value={editing.name} onChange={event => setEditing({ ...editing, name: event.target.value })} /></label>
      <label>Логин<input required maxLength={32} value={editing.login} onChange={event => setEditing({ ...editing, login: event.target.value })} /></label>
      {error && <p className="error" role="alert">{error}</p>}<button className="button red" disabled={pending}>Сохранить</button></form></Dialog>}
    {confirm && <Dialog title={operations[confirm].title} close={() => setConfirm(undefined)}><p>{operations[confirm].description}</p>
      <button className="button red" disabled={pending} onClick={() => {
        const operation = confirm;
        setConfirm(undefined);
        void act(async () => {
          const result = await api<{ backupCreated: boolean } | undefined>(operations[operation].path, { method: 'POST' });
          if (operation === 'draw') return result?.backupCreated ? 'Жеребьёвка завершена. Резервная копия создана.'
            : 'Жеребьёвка сохранена. Автоматическую копию создать не удалось. Сообщите администратору сервера.';
          return operation === 'close' ? 'Регистрация закрыта.' : 'Мероприятие завершено.';
        });
      }}>Подтвердить</button></Dialog>}
    {preview && <Dialog title="Проверка импорта" close={() => setPreview(undefined)}><p>Будет добавлено сотрудников: {preview.length}.</p>
      <ol className="import-preview">{preview.map(person => <li key={person}>{person}</li>)}</ol>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="button red" disabled={pending} onClick={() => void act(async () => {
        const { invitations } = await api<{ invitations: Invitation[] }>(employeePath + '/import', { method: 'POST', body: { names: preview } });
        setPreview(undefined); setIssued({ mode: 'activate', entries: invitations });
      }, 'Сотрудники импортированы.')}>Добавить сотрудников</button></Dialog>}
    {issued && <Dialog title={issued.mode === 'reset' ? 'Код сброса пароля' : 'Приглашения'} close={() => setIssued(undefined)}>
      <p>{issued.mode === 'reset' ? 'Передайте код сотруднику лично. Он действует 30 минут и используется один раз.'
        : 'Коды показаны только сейчас. Передайте каждому сотруднику его код или персональную ссылку.'}</p>
      <ul className="issued-codes">{issued.entries.map(entry => <li key={entry.code}><strong>{entry.name}</strong><small>{entry.login}</small><code>{entry.code}</code>
        <div className="table-actions"><button onClick={() => void copy(entry.code)}><Clipboard size={14} />Код</button>
          <button onClick={() => void copy(codeLink(issued.mode, entry.code))}>Ссылка</button></div></li>)}</ul>
      {issued.entries.length > 1 && <button className="button ghost" onClick={() => void copy(issued.entries.map(entry =>
        [entry.name, entry.login, entry.code, codeLink(issued.mode, entry.code)].join('\t')).join('\n'))}>Скопировать список</button>}
      {notice && <p className="success" role="status">{notice}</p>}{error && <p className="error" role="alert">{error}</p>}
    </Dialog>}
  </main>;
}

function Dialog({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  return <dialog className="dialog panel" ref={element => { if (element && !element.open) element.showModal(); }} onCancel={close}>
    <h2>{title}</h2>{children}<button className="text-button dialog-close" onClick={close}>Закрыть</button>
  </dialog>;
}
