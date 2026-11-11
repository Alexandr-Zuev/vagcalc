import React, { useMemo, type ReactNode } from 'react';
import type { SearchResult, Evaluation } from '../utils/types';
import { mm, mmUnit } from '../utils/format';

interface Props {
  result: SearchResult;
  margin: number;
  selectedWagonId: string;
  onSelectWagon: (id: string) => void;
  nextWagonId: string;
  onSelectNextWagon: (id: string) => void;
  onDownloadPng: () => void;
  /** Готовый блок схемы, который встаёт между сводкой и таблицей. */
  diagram?: ReactNode;
}

/* ────────────────────────────────────────────────────────────
   Пары вагонов: зазор от тележки соседа до края платформы
   ──────────────────────────────────────────────────────────── */

interface PairRow {
  /** Комбинация «вагон на платформе / сцепленный сосед» */
  pair: string;
  /** Сторона с наихудшим зазором — она и определяет допуск */
  side: 'left' | 'right';
  /** Ближайшая к платформе ось передней тележки соседа */
  axleX: number;
  clearance: number;
  /** Задет ли сосед хотя бы с одной стороны */
  ok: boolean;
}

/**
 * Комбинации «вагон на платформе / сцепленный сосед».
 *
 * Расчёт проверяет каждую комбинацию выбранных типов с обеих сторон, но в
 * таблице обе стороны схлопнуты в одну строку с худшим зазором — иначе
 * половина строк является дубликатами: расстояние от края платформы до
 * тележки соседа симметрично относительно центра вагона, поэтому зазоры
 * слева и справа равны.
 *
 * Все комбинации перечислены, потому что платформа годна только если годны
 * все. Сортировка: сперва нарушения, затем по возрастанию зазора.
 */
function pairRows(e: Evaluation): PairRow[] {
  const merged = new Map<string, PairRow>();
  for (const n of e.nextChecks) {
    const xs = n.axles.map((a) => a.x).sort((p, q) => p - q);
    const axleX = n.side === 'right' ? xs[0] : xs[xs.length - 1];
    const row: PairRow = {
      pair: `${n.currentName} / ${n.nextName}`,
      side: n.side,
      axleX,
      clearance: n.minClearance,
      ok: n.ok,
    };
    const prev = merged.get(row.pair);
    merged.set(row.pair, prev && prev.clearance <= row.clearance ? prev : row);
  }

  return [...merged.values()].sort((a, b) => {
    if (a.ok !== b.ok) return a.ok ? 1 : -1;
    return a.clearance - b.clearance;
  });
}

/* ────────────────────────────────────────────────────────────
   Статус решения
   ──────────────────────────────────────────────────────────── */

/** Заголовок для случая, когда решения нет. */
const IMPOSSIBLE_TITLE = 'Решения нет';

/* ────────────────────────────────────────────────────────────
   Панель
   ──────────────────────────────────────────────────────────── */

const SELECT =
  'border-0 border-b border-neutral-200 bg-transparent py-1 pr-6 text-[12px] text-neutral-900 focus:border-neutral-900 focus:outline-none focus:ring-0';

const ResultPanel: React.FC<Props> = ({
  result,
  margin,
  selectedWagonId,
  onSelectWagon,
  nextWagonId,
  onSelectNextWagon,
  onDownloadPng,
  diagram,
}) => {
  const { best, evaluation, evaluated, capped, message } = result;
  const hasSolution = best.lengths.length > 0;

  const pairs = useMemo(() => pairRows(evaluation), [evaluation]);
  const badPairs = pairs.filter((p) => !p.ok).length;

  if (!hasSolution) {
    return (
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
          <h2 className="text-[15px] font-medium text-neutral-900">{IMPOSSIBLE_TITLE}</h2>
        </div>
        <p className="mt-2 max-w-xl text-[13px] leading-relaxed text-neutral-500">
          {message ?? 'Подходящая конфигурация не найдена.'}
        </p>
        <p className="mt-4 text-[11px] tabular-nums text-neutral-400">
          Проверено вариантов: {evaluated.toLocaleString('ru-RU')}
          {capped ? ' — поиск остановлен по лимиту' : ''}
        </p>
      </div>
    );
  }

  return (
    <div className="min-w-0">
      {message && <p className="mb-4 text-[12px] text-amber-700">{message}</p>}

      {/* Выбранная конфигурация — одной строкой */}
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2 border-b border-neutral-200/80 pb-4">
        <div className="flex items-baseline gap-2">
          <span className="text-[10px] uppercase tracking-[0.16em] text-neutral-400">Секции</span>
          <span className="text-[15px] font-medium tabular-nums text-neutral-900">
            {best.lengths.map((l) => mm(l)).join(' + ')}
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-[10px] uppercase tracking-[0.16em] text-neutral-400">Зазор между секциями</span>
          <span className="text-[15px] font-medium tabular-nums text-neutral-900">
            {best.gaps.length ? best.gaps.map((g) => mm(g)).join(' + ') : '—'}
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-[10px] uppercase tracking-[0.16em] text-neutral-400">Длина платформы</span>
          <span className="text-[15px] font-medium tabular-nums text-neutral-900">{mmUnit(best.total)}</span>
        </div>
      </div>

      {/* Управление схемой */}
      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3 text-[12px]">
        {evaluation.wagonReports.length > 0 && (
          <>
            <label className="flex items-center gap-2">
              <span className="text-neutral-400">На платформе</span>
              <select className={SELECT} value={selectedWagonId} onChange={(e) => onSelectWagon(e.target.value)}>
                {evaluation.wagonReports.map((r) => (
                  <option key={r.wagon.id} value={r.wagon.id}>
                    {r.wagon.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-neutral-400">Сцеплён</span>
              <select className={SELECT} value={nextWagonId} onChange={(e) => onSelectNextWagon(e.target.value)}>
                {evaluation.wagonReports.map((r) => (
                  <option key={r.wagon.id} value={r.wagon.id}>
                    {r.wagon.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <button
          onClick={onDownloadPng}
          className="ml-auto text-[12px] text-neutral-500 underline decoration-neutral-300 underline-offset-4 transition-colors hover:text-neutral-900 hover:decoration-neutral-900"
        >
          Скачать PNG
        </button>
      </div>

      {diagram && <div className="mt-7">{diagram}</div>}

      {/* Таблица комбинаций */}
      {pairs.length > 0 && (
        <section className="mt-7">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className="text-[10px] uppercase tracking-[0.16em] text-neutral-400">Комбинации</h3>
            <span className="text-[11px] tabular-nums text-neutral-400">
              {pairs.length} пар{badPairs > 0 ? ` · ${badPairs} с нарушением` : ' · все годны'}
            </span>
          </div>
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-neutral-200 text-left text-[10px] uppercase tracking-[0.12em] text-neutral-400">
                <th className="py-2 pr-4 font-medium">Вагон / сосед</th>
                <th className="py-2 pr-4 text-right font-medium">Зазор</th>
                <th className="py-2 text-right font-medium">Оценка</th>
              </tr>
            </thead>
            <tbody>
              {pairs.map((p) => {
                const ok = p.ok && p.clearance >= margin;
                return (
                  <tr
                    key={p.pair}
                    className="border-b border-neutral-100 last:border-0"
                    title={`${p.side === 'left' ? 'слева' : 'справа'}, ось ${mm(p.axleX)} мм`}
                  >
                    <td className="py-2 pr-4 text-neutral-700">
                      {p.pair.split(' / ').map((part, i) => (
                        <React.Fragment key={i}>
                          {i > 0 && <span className="px-1.5 text-neutral-300">/</span>}
                          {part}
                        </React.Fragment>
                      ))}
                    </td>
                    <td className={`py-2 pr-4 text-right tabular-nums ${ok ? 'text-neutral-900' : 'text-red-600'}`}>
                      {mmUnit(p.clearance)}
                    </td>
                    <td className="py-2 text-right">
                      {!p.ok ? (
                        <span className="text-red-600">на секции</span>
                      ) : ok ? (
                        <span className="text-emerald-700">норма</span>
                      ) : (
                        <span className="text-red-600">мал</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <div className="mt-5 text-right text-[11px] tabular-nums text-neutral-400">
        проверено {evaluated.toLocaleString('ru-RU')}
        {capped ? ' · остановлено по лимиту' : ''}
      </div>
    </div>
  );
};

export default ResultPanel;
