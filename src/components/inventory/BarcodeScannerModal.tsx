import { useEffect, useRef, useState } from 'react';
import { prepareZXingModule, readBarcodes, type ReaderOptions } from 'zxing-wasm/reader';
import zxingReaderWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { Barcode, Camera, CheckCircle2, Keyboard, RefreshCw, X, ZoomIn } from 'lucide-react';

// Configurar WASM local (bundled por Vite, 100% offline y sin depender de CDN)
prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) =>
      path.endsWith('.wasm') ? zxingReaderWasmUrl : `${prefix}${path}`,
  },
});

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
  title?: string;
}

const ZXING_OPTIONS: ReaderOptions = {
  formats: [
    'EAN-13',
    'EAN-8',
    'UPC-A',
    'UPC-E',
    'Code128',
    'Code39',
    'Code93',
    'ITF',
    'Codabar',
    'QRCode',
    'DataBar',
    'DataBarExpanded',
  ],
  tryHarder: true,
  tryRotate: true,
  tryInvert: true,
  tryDownscale: true,
  tryDenoise: true,
  maxNumberOfSymbols: 1,
};

function playScanBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1280;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.09);
  } catch {
    // ignore audio errors
  }
}

export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
  title = 'Escanear código de barras',
}: BarcodeScannerModalProps) {
  const [mode, setMode] = useState<'usb' | 'camera'>('camera');
  const [usbBuffer, setUsbBuffer] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [detectedCode, setDetectedCode] = useState<string | null>(null);
  const [detectedFormat, setDetectedFormat] = useState<string | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [digitalZoom, setDigitalZoom] = useState<1 | 1.5 | 2>(1.5);
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectedOnceRef = useRef(false);
  const zoomRef = useRef<number>(1.5);

  useEffect(() => {
    zoomRef.current = digitalZoom;
  }, [digitalZoom]);

  useEffect(() => {
    if (!open) {
      setUsbBuffer('');
      setCameraError(null);
      setCameraReady(false);
      setDetectedCode(null);
      setDetectedFormat(null);
      detectedOnceRef.current = false;
      return;
    }
    if (mode === 'usb') {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open, mode]);

  useEffect(() => {
    if (!open || mode !== 'camera') return;
    let active = true;
    let timerId = 0;
    detectedOnceRef.current = false;

    const stopCamera = () => {
      if (timerId) window.clearTimeout(timerId);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      const vid = videoRef.current;
      if (vid) {
        vid.srcObject = null;
      }
    };

    const startCamera = async () => {
      setCameraError(null);
      setCameraReady(false);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          'Tu navegador bloqueó el acceso a la cámara (asegúrate de abrir el sistema en HTTPS o localhost).'
        );
        return;
      }

      try {
        // Precalentar módulo WASM en paralelo
        const wasmWarmup = prepareZXingModule({
          overrides: {
            locateFile: (path: string, prefix: string) =>
              path.endsWith('.wasm') ? zxingReaderWasmUrl : `${prefix}${path}`,
          },
          fireImmediately: true,
        });

        const baseVideoConstraints: MediaTrackConstraints = selectedDeviceId
          ? {
              deviceId: { exact: selectedDeviceId },
              width: { ideal: 1920, min: 640 },
              height: { ideal: 1080, min: 480 },
            }
          : {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1920, min: 640 },
              height: { ideal: 1080, min: 480 },
            };

        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: baseVideoConstraints,
        });

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        // Intentar activar enfoque continuo si la cámara lo soporta
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.applyConstraints === 'function') {
          try {
            await track.applyConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            });
          } catch {
            // No todas las webcams soportan focusMode
          }
        }

        // Listar cámaras disponibles (ya con permisos concedidos para obtener etiquetas)
        try {
          const allDevices = await navigator.mediaDevices.enumerateDevices();
          if (active) {
            setCameras(allDevices.filter((d) => d.kind === 'videoinput'));
          }
        } catch {
          // ignore
        }

        const vid = videoRef.current;
        if (!vid) return;
        vid.srcObject = stream;
        await vid.play();
        await wasmWarmup;
        if (!active) return;
        setCameraReady(true);

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;

        let frameCount = 0;

        const scanLoop = async () => {
          if (!active || detectedOnceRef.current) return;
          const v = videoRef.current;
          if (v && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            frameCount += 1;
            const vw = v.videoWidth;
            const vh = v.videoHeight;

            try {
              // Alternar entre recorte central (mayor densidad de píxeles a distancia normal) y cuadro completo
              const useCrop = frameCount % 3 !== 0;
              let sx = 0;
              let sy = 0;
              let sw = vw;
              let sh = vh;

              if (useCrop) {
                const factor = zoomRef.current >= 2 ? 0.52 : zoomRef.current >= 1.5 ? 0.68 : 0.85;
                sw = Math.round(vw * factor);
                sh = Math.round(vh * factor);
                sx = Math.round((vw - sw) / 2);
                sy = Math.round((vh - sh) / 2);
              }

              // Escalar a máximo 1280px de ancho para velocidad + precisión en WASM
              const maxW = 1280;
              const scale = sw > maxW ? maxW / sw : 1;
              const cw = Math.max(1, Math.round(sw * scale));
              const ch = Math.max(1, Math.round(sh * scale));

              if (canvas.width !== cw || canvas.height !== ch) {
                canvas.width = cw;
                canvas.height = ch;
              }
              ctx.drawImage(v, sx, sy, sw, sh, 0, 0, cw, ch);
              const imgData = ctx.getImageData(0, 0, cw, ch);

              const results = await readBarcodes(imgData, ZXING_OPTIONS);
              if (!active || detectedOnceRef.current) return;

              const hit = results.find((r) => r.isValid && r.text?.trim());
              if (hit) {
                const code = hit.text.trim();
                detectedOnceRef.current = true;
                playScanBeep();
                setDetectedCode(code);
                setDetectedFormat(hit.format || null);
                onDetected(code);
                window.setTimeout(() => {
                  if (active) onClose();
                }, 320);
                return;
              }
            } catch {
              // ignorar error de un frame individual
            }
          }
          if (active && !detectedOnceRef.current) {
            timerId = window.setTimeout(scanLoop, 110);
          }
        };

        timerId = window.setTimeout(scanLoop, 120);
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : '';
        if (/NotAllowedError|Permission denied/i.test(msg)) {
          setCameraError(
            'Permiso de cámara denegado. Haz clic en el candado junto a la URL para permitir la cámara.'
          );
        } else if (/NotFoundError|Requested device not found/i.test(msg)) {
          setCameraError('No se detectó ninguna cámara disponible en este dispositivo.');
        } else if (/NotReadableError|Could not start video source/i.test(msg)) {
          setCameraError(
            'La cámara está siendo usada por otra aplicación (Zoom, Teams, etc.). Ciérrala e intenta de nuevo.'
          );
        } else {
          setCameraError(msg ? `No se pudo iniciar la cámara: ${msg}` : 'No se pudo iniciar la cámara.');
        }
      }
    };

    void startCamera();

    return () => {
      active = false;
      stopCamera();
    };
  }, [open, mode, selectedDeviceId, onDetected, onClose]);

  if (!open) return null;

  const commitUsbCode = () => {
    const clean = usbBuffer.trim();
    if (!clean) return;
    playScanBeep();
    setDetectedCode(clean);
    onDetected(clean);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-carbon-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-carbon-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-carbon-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <Barcode className="h-4 w-4" />
            </span>
            <div>
              <h3 className="font-display text-sm font-bold text-carbon-950">{title}</h3>
              <p className="text-[11px] text-carbon-400">Motor C++ WebAssembly · EAN-13, UPC, Code 128, QR</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-carbon-400 hover:text-carbon-900 hover:bg-carbon-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-carbon-100">
            <button
              type="button"
              onClick={() => setMode('camera')}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === 'camera' ? 'bg-white text-carbon-950 shadow-xs' : 'text-carbon-600 hover:text-carbon-900'
              }`}
            >
              <Camera className="h-3.5 w-3.5" /> Cámara
            </button>
            <button
              type="button"
              onClick={() => setMode('usb')}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === 'usb' ? 'bg-white text-carbon-950 shadow-xs' : 'text-carbon-600 hover:text-carbon-900'
              }`}
            >
              <Keyboard className="h-3.5 w-3.5" /> Lector USB / Bluetooth
            </button>
          </div>

          {mode === 'usb' ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-900">
                Apunta tu lector de código de barras al producto y dispara. Al detectar{' '}
                <span className="font-bold">Enter</span>, el código se capturará automáticamente en el formulario.
              </div>
              <div>
                <label className="block text-xs font-semibold text-carbon-700 mb-1.5">
                  Esperando lectura del escáner…
                </label>
                <input
                  ref={inputRef}
                  type="text"
                  value={usbBuffer}
                  onChange={(e) => setUsbBuffer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitUsbCode();
                    }
                  }}
                  placeholder="Ej. 7501055304745"
                  className="w-full rounded-xl border-2 border-emerald-500/60 bg-white px-3.5 py-3 font-mono text-sm text-carbon-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 rounded-xl border border-carbon-200 text-xs font-semibold text-carbon-600 hover:bg-carbon-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!usbBuffer.trim()}
                  onClick={commitUsbCode}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                >
                  Aplicar código
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {cameras.length > 1 ? (
                  <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
                    <RefreshCw className="h-3.5 w-3.5 text-carbon-400 shrink-0" />
                    <select
                      value={selectedDeviceId}
                      onChange={(e) => setSelectedDeviceId(e.target.value)}
                      className="flex-1 rounded-xl border border-carbon-200 bg-white px-2.5 py-1.5 text-xs text-carbon-800"
                    >
                      <option value="">Cámara predeterminada</option>
                      {cameras.map((cam, i) => (
                        <option key={cam.deviceId} value={cam.deviceId}>
                          {cam.label || `Cámara ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <span className="text-[11px] font-medium text-carbon-500">Enfoque inteligente activo</span>
                )}

                <div className="inline-flex items-center gap-1 rounded-xl bg-carbon-100 p-0.5 text-[11px]">
                  <ZoomIn className="h-3.5 w-3.5 text-carbon-500 ml-1.5" />
                  {([1, 1.5, 2] as const).map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setDigitalZoom(z)}
                      className={`px-2 py-1 rounded-lg font-bold transition cursor-pointer ${
                        digitalZoom === z
                          ? 'bg-white text-carbon-950 shadow-xs'
                          : 'text-carbon-500 hover:text-carbon-900'
                      }`}
                    >
                      {z}×
                    </button>
                  ))}
                </div>
              </div>

              {cameraError ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-2">
                  <p className="font-semibold">{cameraError}</p>
                  <button
                    type="button"
                    onClick={() => setMode('usb')}
                    className="text-emerald-700 font-bold hover:underline cursor-pointer"
                  >
                    Cambiar a Lector USB / Teclado →
                  </button>
                </div>
              ) : (
                <div className="relative rounded-xl overflow-hidden bg-carbon-950 aspect-video flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    style={{ transform: `scale(${digitalZoom})` }}
                    className="w-full h-full object-cover transition-transform duration-200"
                  />
                  {cameraReady && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                      <div className="relative w-4/5 h-32 rounded-xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.38)]">
                        <div className="absolute left-3 right-3 top-1/2 -translate-y-1/2 h-0.5 bg-rose-500/90 shadow-[0_0_8px_rgba(244,63,94,0.85)] animate-pulse" />
                      </div>
                      <span className="mt-2.5 px-2.5 py-0.5 rounded-full bg-black/65 text-[10px] font-semibold text-white">
                        Sostén el código a 15–35 cm con buena luz
                      </span>
                    </div>
                  )}
                  {!cameraReady && (
                    <span className="absolute text-xs text-white/80 font-medium">Iniciando cámara HD…</span>
                  )}
                </div>
              )}

              {detectedCode && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800">
                  <span className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Detectado: <span className="font-mono font-bold">{detectedCode}</span>
                  </span>
                  {detectedFormat && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-200/70 text-[10px] font-bold">
                      {detectedFormat}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
