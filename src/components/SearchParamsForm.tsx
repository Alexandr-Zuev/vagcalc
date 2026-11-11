import React from 'react';
import type { SearchParams } from '../utils/types';

interface Props {
  params: SearchParams;
  onChange: (p: SearchParams) => void;
  onCalculate: () => void;
  busy: boolean;
}

const INPUT =
  'w-full border-0 border-b border-neutral-200 bg-transparent px-0 py-1.5 text-[13px] tabular-nums text-neutral-900 focus:border-neutral-900 focus:outline-none focus:ring-0';

const Field: React.FC<{
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}> = ({ label, value, onChange, min, max, step = 10 }) => (
  <label className="block">
    <span className="block text-[11px] text-neutral-400">{label}</span>
    <input
      type="number"
      className={INPUT}
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  </label>
);

const SearchParamsForm: React.FC<Props> = ({ params, onChange, onCalculate, busy }) => {
  const [advanced, setAdvanced] = React.useState(false);
  const set = <K extends keyof SearchParams>(k: K, v: SearchParams[K]) => onChange({ ...params, [k]: v });

  return (
    <div className="space-y-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[11px] font-medium uppercase tracking-[0.16em] text-neutral-400">Параметры</h2>
        <div className="flex items-baseline gap-3 text-[11px]">
          <span className="text-neutral-300">2 секции</span>
          <button
            onClick={() => setAdvanced((v) => !v)}
            className="text-neutral-400 transition-colors hover:text-neutral-900"
          >
            {advanced ? 'скрыть' : 'уточнить'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-4">
        <Field
          label="Длина секции, мм"
          value={params.sectionLength ?? 0}
          onChange={(v) => set('sectionLength', v)}
          min={1000}
          step={10}
        />
        <Field label="Запас m, мм" value={params.margin} onChange={(v) => set('margin', v)} min={0} step={10} />
      </div>

      {/* Зазор между двумя секциями перебирается в заданном диапазоне */}
      <div className="space-y-1">
        <span className="block text-[11px] text-neutral-400">Зазор между секциями, мм</span>
        <div className="grid grid-cols-2 gap-x-4">
          <Field
            label="от"
            value={params.gapMin}
            onChange={(v) => set('gapMin', v)}
            min={0}
            step={10}
          />
          <Field
            label="до"
            value={params.gapMax}
            onChange={(v) => set('gapMax', v)}
            min={0}
            step={10}
          />
        </div>
      </div>

      {advanced && (
        <div className="space-y-4 border-t border-neutral-100 pt-4">
          <div className="grid grid-cols-2 gap-x-4 gap-y-4">
            <Field
              label="Шаг зазора, мм"
              value={params.gapStep}
              onChange={(v) => set('gapStep', Math.max(1, v))}
              min={1}
            />
            <Field
              label="Нижний предел m, мм"
              value={params.marginFloor}
              onChange={(v) => set('marginFloor', v)}
              min={0}
            />
          </div>
        </div>
      )}

      <button
        onClick={onCalculate}
        disabled={busy}
        className="w-full rounded-lg bg-neutral-900 px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-40"
      >
        {busy ? 'Подбор…' : 'Подобрать конфигурацию'}
      </button>
    </div>
  );
};

export default SearchParamsForm;
