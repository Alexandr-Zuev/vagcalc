import { useMemo, useRef, useState } from 'react';
import WagonSelector from './components/WagonSelector';
import SearchParamsForm from './components/SearchParamsForm';
import ResultPanel from './components/ResultPanel';
import SchemeDiagram from './components/SchemeDiagram';
import { WAGON_TYPES } from './data/presets';
import { search } from './utils/solver';
import { loadCustomWagons, saveCustomWagons } from './utils/customWagons';
import type { SearchParams, SearchResult, WagonType } from './utils/types';
import './App.css';

const DEFAULT_PARAMS: SearchParams = {
  // Секций всегда две; задаётся длина каждой секции, а зазор перебирается.
  sectionLength: 7980,
  sectionCount: 2,
  equalSections: true,
  sectionMin: 3000,
  sectionMax: 8000,
  sectionStep: 10,
  gapMin: 1000,
  gapMax: 3000,
  gapStep: 10,
  margin: 100,
  marginFloor: 50,
  totalMax: 25000,
};

function App() {
  // Пресеты и свои вагоны — один общий список; свои хранятся в localStorage.
  const [customWagons, setCustomWagons] = useState<WagonType[]>(() => loadCustomWagons());
  const [selectedIds, setSelectedIds] = useState<string[]>(() => loadCustomWagons().map((w) => w.id));
  const [params, setParams] = useState<SearchParams>(DEFAULT_PARAMS);
  const [result, setResult] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [selectedWagonId, setSelectedWagonId] = useState<string>('');
  const [nextWagonId, setNextWagonId] = useState<string>('');
  const svgHostRef = useRef<HTMLDivElement>(null);

  const allWagons = useMemo(() => [...WAGON_TYPES, ...customWagons], [customWagons]);
  const wagons = useMemo(
    () => allWagons.filter((w) => selectedIds.includes(w.id)),
    [allWagons, selectedIds],
  );

  const canCalculate = wagons.length > 0;

  /** Изменение списка своих вагонов сразу сохраняется в хранилище. */
  const updateCustomWagons = (next: WagonType[]) => {
    setCustomWagons(next);
    saveCustomWagons(next);
  };

  const toggleWagon = (id: string) => {
    setSelectedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  };

  const calculate = () => {
    if (!canCalculate) return;
    setBusy(true);
    setTimeout(() => {
      try {
        const res = search(wagons, params);
        setResult(res);
        if (!res.evaluation.wagonReports.some((r) => r.wagon.id === selectedWagonId)) {
          setSelectedWagonId(res.evaluation.wagonReports[0]?.wagon.id ?? '');
        }
        if (!wagons.some((w) => w.id === nextWagonId)) {
          setNextWagonId('');
        }
      } catch (err) {
        console.error('Подбор конфигурации не удался', err);
        setResult(null);
      } finally {
        setBusy(false);
      }
    }, 30);
  };

  const shown = result;

  const selectedWagon: WagonType | null = useMemo(() => {
    if (!shown) return null;
    return shown.evaluation.wagonReports.find((r) => r.wagon.id === selectedWagonId)?.wagon ?? shown.evaluation.wagonReports[0]?.wagon ?? null;
  }, [shown, selectedWagonId]);

  /**
   * Сцепленный сосед, выбранный для показа на схеме. Если выбор сброшен или
   * совпадает с вагоном на платформе, берём первый отличный от него — иначе
   * схема рисовала бы вагон, сцепленный сам с собой, и проверка в
   * SchemeDiagram не нашла бы подходящую пару.
   */
  const nextWagon: WagonType | null = useMemo(() => {
    if (!selectedWagon) return wagons[0] ?? null;
    const chosen = wagons.find((w) => w.id === nextWagonId);
    if (chosen && chosen.id !== selectedWagon.id) return chosen;
    return wagons.find((w) => w.id !== selectedWagon.id) ?? selectedWagon;
  }, [nextWagonId, selectedWagon, wagons]);

  const downloadPng = () => {
    const svg = svgHostRef.current?.querySelector('svg');
    if (!svg || !selectedWagon) return;

    // Размеры берём из viewBox, а не из clientWidth: при max-w-full на
    // узком экране layout-ширина не совпадает с системой координат SVG.
    const vb = (svg as SVGSVGElement).viewBox.baseVal;
    const w = vb && vb.width ? vb.width : svg.clientWidth;
    const h = vb && vb.height ? vb.height : svg.clientHeight;
    if (!w || !h) return;

    // Подставляем явные размеры: иначе в img размеры не определены
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

    const xml = new XMLSerializer().serializeToString(clone);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((png) => {
        if (!png) return;
        const a = document.createElement('a');
        const pngUrl = URL.createObjectURL(png);
        a.href = pngUrl;
        a.download = `platform-${selectedWagon.name}.png`;
        a.click();
        URL.revokeObjectURL(pngUrl);
      });
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const diagram =
    shown && selectedWagon && nextWagon && shown.evaluation.sections.length > 0 ? (
      <div ref={svgHostRef} className="overflow-x-auto rounded-xl border border-neutral-200/80 bg-white p-1 sm:p-1.5">
        <SchemeDiagram
          evaluation={shown.evaluation}
          wagon={selectedWagon}
          nextWagon={nextWagon}
          margin={params.margin}
          width={1100}
        />
      </div>
    ) : undefined;

  return (
    <div className="min-h-screen bg-[#fafaf9] text-neutral-900">
      <div className="mx-auto max-w-[1400px] px-5 pb-16 sm:px-8 lg:px-12">
        <header className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1 border-b border-neutral-200/80 py-8">
          <h1 className="text-[22px] font-semibold leading-none tracking-tight">
            Конфигуратор весовой платформы
          </h1>
          <p className="text-[11px] uppercase tracking-[0.16em] text-neutral-400">
            расчёт по геометрии вагонов
          </p>
        </header>

        <div className="grid gap-12 pt-10 lg:grid-cols-[minmax(300px,340px)_minmax(0,1fr)] lg:gap-16">
          <aside className="space-y-9">
            <WagonSelector
              custom={customWagons}
              selectedIds={selectedIds}
              onChangeCustom={updateCustomWagons}
              onToggle={toggleWagon}
            />

            <div className="border-t border-neutral-200/80 pt-9">
              <SearchParamsForm params={params} onChange={setParams} onCalculate={calculate} busy={busy} />
              {!canCalculate && (
                <p className="mt-3 text-[11px] text-neutral-400">Отметьте хотя бы один вагон.</p>
              )}
            </div>
          </aside>

          <main className="min-w-0">
            {shown ? (
              <ResultPanel
                result={shown}
                margin={params.margin}
                selectedWagonId={selectedWagonId}
                onSelectWagon={setSelectedWagonId}
                nextWagonId={nextWagon?.id ?? ''}
                onSelectNextWagon={setNextWagonId}
                onDownloadPng={downloadPng}
                diagram={diagram}
              />
            ) : (
              <div className="grid min-h-[440px] place-items-center rounded-xl border border-dashed border-neutral-200/90">
                <p className="max-w-[260px] text-center text-[13px] leading-relaxed text-neutral-400">
                  Отметьте вагоны, задайте параметры и запустите подбор конфигурации.
                </p>
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}

export default App;
