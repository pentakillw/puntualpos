import {
  Cpu,
  Hammer,
  Paperclip,
  Pill,
  Scissors,
  Shirt,
  Store,
  Utensils,
  Wrench,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useInventory, type IndustrySlug } from '../../data/inventoryStore';

interface IndustryOption {
  slug: IndustrySlug;
  label: string;
  icon: LucideIcon;
}

const INDUSTRY_OPTIONS: IndustryOption[] = [
  { slug: 'abarrotes', label: 'Abarrotes', icon: Store },
  { slug: 'moda', label: 'Moda y Calzado', icon: Shirt },
  { slug: 'farmacias', label: 'Farmacias', icon: Pill },
  { slug: 'restaurantes', label: 'Restaurantes', icon: Utensils },
  { slug: 'ferreterias', label: 'Ferreterías', icon: Hammer },
  { slug: 'electronica', label: 'Electrónica', icon: Cpu },
  { slug: 'belleza', label: 'Belleza', icon: Scissors },
  { slug: 'refaccionarias', label: 'Refaccionarias', icon: Wrench },
  { slug: 'papelerias', label: 'Papelerías', icon: Paperclip },
];

interface IndustrySwitcherBarProps {
  label?: string;
  compact?: boolean;
  align?: 'center' | 'left';
}

export function IndustrySwitcherBar({
  label,
  compact = false,
  align = 'center',
}: IndustrySwitcherBarProps) {
  const { activeIndustry, applyIndustryPreset } = useInventory();

  return (
    <div className={align === 'center' ? 'flex flex-col items-center' : 'flex flex-col items-start'}>
      {label && (
        <p className="text-[11px] font-mono font-semibold uppercase tracking-[0.14em] text-zinc-500 mb-2.5">
          {label}
        </p>
      )}
      <div
        role="tablist"
        aria-label="Seleccionar giro de negocio para ver productos reales"
        className={`w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 ${
          align === 'center' ? 'sm:flex-wrap sm:justify-center' : 'sm:flex-wrap sm:justify-start'
        }`}
      >
        {INDUSTRY_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const isActive = activeIndustry === opt.slug;
          return (
            <button
              key={opt.slug}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => applyIndustryPreset(opt.slug)}
              className={`inline-flex items-center gap-1.5 rounded-full font-semibold transition-all cursor-pointer shrink-0 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1 ${
                compact ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-[13px]'
              } ${
                isActive
                  ? 'bg-zinc-950 text-white border-zinc-950 shadow-sm'
                  : 'bg-white text-zinc-600 border-zinc-200/90 hover:border-emerald-400 hover:text-zinc-950 hover:bg-emerald-50/40'
              }`}
            >
              <Icon
                className={`${compact ? 'h-3.5 w-3.5' : 'h-3.5 w-3.5'} shrink-0 ${
                  isActive ? 'text-emerald-400' : 'text-zinc-400'
                }`}
              />
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
