import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Wifi } from 'lucide-react';

interface RealAppViewportProps {
  /** URL shown in the browser bar (e.g. "app.puntualpos.com/app") */
  urlLabel: string;
  /** Route opened when clicking the live CTA (e.g. "/app" or "/app/pos") */
  openTo?: string;
  /** Virtual desktop canvas width in px before proportional scaling */
  virtualWidth?: number;
  /** Virtual desktop canvas height in px before proportional scaling */
  virtualHeight?: number;
  /** Allow real clicks/typing inside the embedded real interface */
  interactive?: boolean;
  /** Optional status label on the right of the browser chrome */
  statusLabel?: string;
  children: ReactNode;
}

export function RealAppViewport({
  urlLabel,
  openTo = '/app',
  virtualWidth = 1280,
  virtualHeight = 760,
  interactive = false,
  statusLabel = 'Interfaz real',
  children,
}: RealAppViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.75);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const width = el.clientWidth;
      if (width > 0) {
        setScale(Math.min(1, width / virtualWidth));
      }
    };

    updateScale();
    const observer = new ResizeObserver(updateScale);
    observer.observe(el);
    return () => observer.disconnect();
  }, [virtualWidth]);

  const scaledHeight = Math.round(virtualHeight * scale);

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white shadow-[0_24px_70px_-15px_rgba(9,9,11,0.16)] overflow-hidden">
      {/* Browser chrome */}
      <div className="h-10 bg-zinc-50 border-b border-zinc-200 px-3.5 sm:px-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
        </div>

        <div className="hidden sm:flex items-center gap-2 bg-white border border-zinc-200 rounded-md px-3 py-0.5 text-[11px] font-mono text-zinc-500 truncate max-w-[300px]">
          {urlLabel}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
            <Wifi className="h-3 w-3" />
            <span className="hidden sm:inline">{statusLabel}</span>
          </span>
          {openTo && (
            <Link
              to={openTo}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-zinc-950 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors"
            >
              Abrir en vivo
              <ExternalLink className="h-3 w-3" />
            </Link>
          )}
        </div>
      </div>

      {/* Proportionally scaled real /app viewport */}
      <div
        ref={containerRef}
        className="relative w-full overflow-hidden bg-[#f6f6f7]"
        style={{ height: `${scaledHeight}px` }}
      >
        <div
          className={interactive ? '' : 'pointer-events-none select-none'}
          style={{
            width: `${virtualWidth}px`,
            height: `${virtualHeight}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
