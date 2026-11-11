import React from 'react';
import type { WagonType } from '../utils/types';
import { WAGON_TYPES } from '../data/presets';
import { axleOffsets } from '../utils/geometry';
import {
  saveCustomWagonsToFile,
  isCustomWagon,
  parseCustomWagons,
  wagonProblems,
} from '../utils/customWagons';

/** Три геометрических параметра вагона, из которых строится расчёт. */
const FIELDS = [
  { key: 'baseMm', sym: 'B', short: 'база', label: 'База вагона', hint: 'расстояние между центрами тележек' },
  { key: 'couplerMm', sym: 'C', short: 'сцепки', label: 'Габарит по сцепкам', hint: 'длина по осям сцепок' },
  { key: 'bogieMm', sym: 'b', short: 'тележка', label: 'Колёсная база', hint: 'расстояние между осями тележки' },
] as const;

type FieldKey = (typeof FIELDS)[number]['key'];

interface Draft {
  name: string;
  baseMm: number;
  couplerMm: number;
  bogieMm: number;
}

const EMPTY: Draft = { name: '', baseMm: 9120, couplerMm: 14720, bogieMm: 1800 };

const INPUT =
  'w-full border-0 border-b border-neutral-200 bg-transparent px-0 py-1.5 text-[13px] text-neutral-900 placeholder:text-neutral-300 focus:border-neutral-900 focus:outline-none focus:ring-0';

/** Квадратик выбора: тонкая рамка в покое, заливка в выбранном состоянии. */
const CheckBox: React.FC<{ on: boolean }> = ({ on }) => (
  <span
    className={`grid h-[15px] w-[15px] shrink-0 place-items-center rounded-[4px] border transition-colors ${
      on ? 'border-neutral-900 bg-neutral-900' : 'border-neutral-300 group-hover:border-neutral-500'
    }`}
  >
    {on && (
      <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" aria-hidden="true">
        <path d="M2.5 6.2 5 8.7 9.5 3.5" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )}
  </span>
);

interface Props {
  /** Свои вагоны, сохранённые в хранилище */
  custom: WagonType[];
  /** Идентификаторы отмеченных вагонов — пресеты и свои вместе */
  selectedIds: string[];
  onChangeCustom: (next: WagonType[]) => void;
  onToggle: (id: string) => void;
}

const WagonSelector: React.FC<Props> = ({ custom, selectedIds, onChangeCustom, onToggle }) => {
  const [draft, setDraft] = React.useState<Draft>(EMPTY);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [touched, setTouched] = React.useState(false);
  const [ioNote, setIoNote] = React.useState<string | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [saved, setSaved] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const savedTimer = React.useRef<number | undefined>(undefined);

  /** Выгрузка своих вагонов в файл + короткое подтверждение на экране. */
  const saveToFile = async () => {
    const result = await saveCustomWagonsToFile(custom);
    if (result === 'canceled') return;
    window.clearTimeout(savedTimer.current);
    if (result === 'error') {
      setSaved(null);
      setSaveError(true);
      savedTimer.current = window.setTimeout(() => setSaveError(false), 3500);
      return;
    }
    setSaveError(false);
    // Если записать в выбранную папку не удалось, файл ушёл в загрузки —
    // так и пишем, чтобы его не искали на старом месте.
    setSaved(result === 'saved' ? 'сохранено' : 'сохранено в загрузки');
    savedTimer.current = window.setTimeout(() => setSaved(null), 3500);
  };

  // Пресеты и свои вагоны живут в одном списке; свои — просто в конце
  const allWagons = [...WAGON_TYPES, ...custom];
  const editing = editingId ? custom.find((w) => w.id === editingId) ?? null : null;
  const problems = wagonProblems(draft);
  const valid = problems.length === 0;

  const startEdit = (w: WagonType) => {
    setDraft({ name: w.name, baseMm: w.baseMm, couplerMm: w.couplerMm, bogieMm: w.bogieMm });
    setEditingId(w.id);
    setTouched(false);
    setFormOpen(true);
  };

  const cancel = () => {
    setDraft(EMPTY);
    setEditingId(null);
    setTouched(false);
    setFormOpen(false);
  };

  const submit = () => {
    setTouched(true);
    if (!valid) return;
    const baseName = draft.name.trim() || (editing ? editing.name : 'Свой вагон');
    // Одно и то же имя в общем списке не должно встречаться дважды
    let name = baseName;
    if (!editing) {
      const taken = new Set(allWagons.map((w) => w.name.trim().toLowerCase()));
      for (let n = 2; taken.has(name.trim().toLowerCase()); n++) name = `${baseName} ${n}`;
    }
    const dims = { baseMm: draft.baseMm, couplerMm: draft.couplerMm, bogieMm: draft.bogieMm };
    if (editing) {
      onChangeCustom(custom.map((w) => (w.id === editing.id ? { ...w, name, ...dims } : w)));
    } else {
      const added: WagonType = { id: `custom-${Date.now()}`, name, ...dims };
      onChangeCustom([...custom, added]);
      onToggle(added.id);
      setIoNote(null);
    }
    setDraft(EMPTY);
    setEditingId(null);
    setTouched(false);
    setFormOpen(false);
  };

  const remove = (id: string) => {
    onChangeCustom(custom.filter((w) => w.id !== id));
    if (selectedIds.includes(id)) onToggle(id);
    if (editingId === id) cancel();
  };

  /** Импорт из текстового файла. Повторный импорт одного и того же не плодит дубли. */
  const importFile = async (file: File) => {
    let added = 0;
    let updated = 0;
    let skipped = 0;
    try {
      const { wagons, skipped: bad } = parseCustomWagons(await file.text());
      skipped = bad.length;
      const byId = new Map(custom.map((w) => [w.id, w]));
      const byName = new Map(custom.map((w) => [w.name.trim().toLowerCase(), w]));
      const touchedIds: string[] = [];
      for (const w of wagons) {
        const twin = byId.get(w.id) ?? byName.get(w.name.trim().toLowerCase());
        if (twin) {
          // уже есть такой же — обновляем значения, чтобы файл был источником правды
          byId.set(twin.id, { ...twin, ...w, id: twin.id });
          touchedIds.push(twin.id);
          updated++;
        } else {
          byId.set(w.id, w);
          touchedIds.push(w.id);
          added++;
        }
      }
      onChangeCustom([...byId.values()]);
      // Импортированные вагоны сразу отмечаем, чтобы они попали в подбор
      for (const id of new Set(touchedIds)) {
        if (!selectedIds.includes(id)) onToggle(id);
      }
      const parts = [`добавлено: ${added}`];
      if (updated > 0) parts.push(`обновлено: ${updated}`);
      if (skipped > 0) parts.push(`пропущено строк: ${skipped}`);
      setIoNote(parts.join(', '));
    } catch {
      setIoNote('Не удалось прочитать файл');
    }
  };

  const set = (k: FieldKey | 'name', v: number | string) => setDraft((d) => ({ ...d, [k]: v }));

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[11px] font-medium uppercase tracking-[0.16em] text-neutral-400">Вагоны</h2>
        <span className="text-[11px] tabular-nums text-neutral-400">выбрано {selectedIds.length}</span>
      </div>

      {/* Один общий список: пресеты, затем свои вагоны */}
      <div className="divide-y divide-neutral-100">
        {allWagons.map((w) => {
          const on = selectedIds.includes(w.id);
          const own = isCustomWagon(w);
          return (
            <div
              key={w.id}
              className={`group flex items-center gap-1 py-1.5 ${
                editingId === w.id ? 'text-neutral-900' : ''
              }`}
            >
              <label
                className="flex min-w-0 flex-1 cursor-pointer select-none items-center gap-2.5"
                title={`B = ${w.baseMm} мм · C = ${w.couplerMm} мм · b = ${w.bogieMm} мм`}
              >
                <input type="checkbox" checked={on} onChange={() => onToggle(w.id)} className="sr-only" />
                <CheckBox on={on} />
                <span
                  className={`truncate text-[13px] transition-colors ${
                    on ? 'text-neutral-900' : 'text-neutral-500 group-hover:text-neutral-800'
                  }`}
                >
                  {w.name}
                </span>
              </label>
              {own && (
                <span className="flex shrink-0 items-center gap-1.5">
                  <button
                    onClick={() => startEdit(w)}
                    className="text-neutral-300 transition-colors hover:text-neutral-800"
                    aria-label="Изменить вагон"
                    title="Изменить параметры"
                  >
                    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
                      <path
                        d="M11.4 2.6a1.4 1.4 0 0 1 2 2L5.6 12.4l-2.6.6.6-2.6 7.8-7.8Z"
                        stroke="currentColor"
                        strokeWidth="1.2"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                  <button
                    onClick={() => remove(w.id)}
                    className="text-[14px] leading-none text-neutral-300 transition-colors hover:text-red-600"
                    aria-label="Удалить вагон"
                    title="Удалить"
                  >
                    ×
                  </button>
                </span>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-[11px]">
        <button
          onClick={() => (formOpen ? cancel() : setFormOpen(true))}
          className="text-neutral-500 transition-colors hover:text-neutral-900"
        >
          {formOpen ? '− Свой вагон' : '+ Свой вагон'}
        </button>
        <div className="flex items-center gap-3">
          <button
            onClick={() => fileRef.current?.click()}
            className="text-neutral-500 transition-colors hover:text-neutral-900"
            title="Загрузить список из текстового файла"
          >
            загрузить
          </button>
          <button
            onClick={saveToFile}
            disabled={custom.length === 0}
            className={`transition-colors ${
              custom.length === 0 ? 'text-neutral-300' : 'text-neutral-500 hover:text-neutral-900'
            }`}
            title="Сохранить свои вагоны в файл moy-vagony.txt"
          >
            сохранить
          </button>
          {saved && <span className="text-emerald-700">{saved}</span>}
          {saveError && <span className="text-red-600">не удалось сохранить</span>}
          <input
            ref={fileRef}
            type="file"
            accept=".txt,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              // сброс, иначе повторный выбор того же файла не даст события change
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {ioNote && <p className="text-[11px] text-neutral-400">{ioNote}</p>}

      {/* Ввод нового вагона */}
      {formOpen && (
        <div className="space-y-4 rounded-xl border border-neutral-200/80 p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] uppercase tracking-[0.16em] text-neutral-400">
              {editing ? 'Изменить вагон' : 'Новый вагон'}
            </span>
            <button onClick={cancel} className="text-[11px] text-neutral-400 transition-colors hover:text-neutral-900">
              отмена
            </button>
          </div>

          <label className="block">
            <span className="block text-[11px] text-neutral-400">Название</span>
            <input
              type="text"
              className={INPUT}
              placeholder="например, вагон РУМН-2337360"
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
            />
          </label>

          <div className="grid grid-cols-3 gap-3">
            {FIELDS.map((f) => (
              <label key={f.key} className="block" title={`${f.label} — ${f.hint}`}>
                <span className="block text-[11px] text-neutral-400">
                  <i className="font-serif text-neutral-500">{f.sym}</i> · {f.short}
                </span>
                <input
                  type="number"
                  className={`${INPUT} tabular-nums`}
                  value={draft[f.key]}
                  min={0}
                  step={10}
                  aria-label={`${f.label}, мм`}
                  onChange={(e) => set(f.key, Number(e.target.value))}
                />
              </label>
            ))}
          </div>

          <p className="text-[11px] leading-relaxed text-neutral-400">
            B — база вагона, C — габарит по сцепкам, b — колёсная база. Размеры в мм.
          </p>

          {/* Что получится из этих чисел */}
          {valid && (
            <p className="text-[11px] text-neutral-400">
              Оси от центра:{' '}
              <span className="font-mono text-neutral-600">
                {axleOffsets({
                  id: 'draft',
                  name: '',
                  baseMm: draft.baseMm,
                  couplerMm: draft.couplerMm,
                  bogieMm: draft.bogieMm,
                })
                  .map((o) => Math.round(o))
                  .join(', ')}{' '}
                мм
              </span>
            </p>
          )}

          {/* Ошибки показываем только после попытки сохранить */}
          {touched && !valid && (
            <ul className="space-y-0.5 text-[11px] text-red-600">
              {problems.map((p) => (
                <li key={p}>— {p}</li>
              ))}
            </ul>
          )}

          <button
            onClick={submit}
            disabled={!valid}
            className={`w-full rounded-lg px-3 py-2 text-[12px] font-medium transition-colors ${
              valid ? 'bg-neutral-900 text-white hover:bg-neutral-800' : 'cursor-not-allowed bg-neutral-100 text-neutral-400'
            }`}
          >
            {editing ? 'Сохранить' : 'Добавить вагон'}
          </button>
        </div>
      )}
    </div>
  );
};

export default WagonSelector;
