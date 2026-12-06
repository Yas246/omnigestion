'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { decodeFrame, grabVideoFrame } from '@/lib/services/barcode-decoder';

type ScannerStatus = 'starting' | 'scanning' | 'error';
type CameraError = 'denied' | 'missing' | 'insecure' | 'engine' | 'unknown';

const CAMERA_ERRORS: Record<CameraError, string> = {
  denied: "Accès à la caméra refusé. Autorisez la caméra pour ce site, ou tapez le code-barres ci-dessous.",
  missing: 'Aucune caméra détectée sur cet appareil. Utilisez un lecteur code-barres ou la saisie manuelle.',
  insecure: 'La caméra nécessite une connexion sécurisée (https). Tapez le code-barres ci-dessous.',
  engine: 'Moteur de scan indisponible. Tapez le code-barres ci-dessous.',
  unknown: 'Impossible de démarrer la caméra. Tapez le code-barres ci-dessous.',
};

const SCAN_INTERVAL_MS = 120;

const errorKind = (error: unknown): CameraError => {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing';
  if (name === 'EngineError') return 'engine';
  return 'unknown';
};

interface CameraScannerProps {
  onDetected: (code: string) => void;
  onClose: () => void;
  hint?: string;
}

export function CameraScanner({ onDetected, onClose, hint = 'Présentez le code-barres dans le cadre' }: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onDetectedRef = useRef(onDetected);
  const [status, setStatus] = useState<ScannerStatus>('starting');
  const [error, setCameraError] = useState<CameraError>('unknown');
  const [manualValue, setManualValue] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stream: MediaStream | null = null;
    setStatus('starting');
    setCameraError('unknown');

    const stopStream = (value: MediaStream | null) => value?.getTracks().forEach((track) => track.stop());

    const start = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('insecure');
        setStatus('error');
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (err) {
        if (!stopped) {
          setCameraError(errorKind(err));
          setStatus('error');
        }
        return;
      }
      if (stopped) {
        stopStream(stream);
        return;
      }

      const video = videoRef.current;
      if (!video) {
        stopStream(stream);
        return;
      }
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        // Lecture bloquée : la saisie manuelle reste disponible
      }
      if (stopped) {
        stopStream(stream);
        return;
      }
      setStatus('scanning');

      if (!canvasRef.current) canvasRef.current = document.createElement('canvas');
      const canvas = canvasRef.current;

      const loop = async () => {
        if (stopped) return;
        const startedAt = performance.now();
        try {
          const frame = grabVideoFrame(video, canvas);
          if (frame) {
            const text = await decodeFrame(frame);
            if (!stopped && text) onDetectedRef.current(text);
          }
        } catch (err) {
          console.error('[CameraScanner] Échec du décodage :', err);
          if (!stopped) {
            setCameraError('engine');
            setStatus('error');
            stopStream(stream);
          }
          return;
        }
        if (!stopped) {
          timer = setTimeout(loop, Math.max(0, SCAN_INTERVAL_MS - (performance.now() - startedAt)));
        }
      };
      loop();
    };

    start();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stopStream(stream);
    };
  }, [attempt]);

  const submitManual = () => {
    const value = manualValue.trim();
    if (!value) return;
    setManualValue('');
    onDetected(value);
  };

  return (
    <div className="space-y-2 rounded-lg border bg-muted/30 p-2" data-testid="camera-scanner" data-status={status}>
      <div className="relative mx-auto aspect-video w-full max-w-md overflow-hidden rounded-md bg-black">
        <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
        {status === 'scanning' && (
          <div className="pointer-events-none absolute inset-x-6 top-1/4 bottom-1/4 rounded border-2 border-white/80" />
        )}
        {status !== 'scanning' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background p-4 text-center text-sm">
            {status === 'starting' ? (
              <>
                <Loader2 className="h-6 w-6 animate-spin" />
                <p>Démarrage de la caméra…</p>
              </>
            ) : (
              <>
                <p>{CAMERA_ERRORS[error]}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAttempt((value) => value + 1)}
                >
                  <RefreshCw className="mr-2 h-4 w-4" />
                  Réessayer
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{hint}</p>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          <X className="mr-2 h-4 w-4" />
          Fermer la caméra
        </Button>
      </div>
      <Input
        value={manualValue}
        autoFocus={status === 'error'}
        onChange={(event) => setManualValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            submitManual();
          }
        }}
        placeholder="Ou tapez le code-barres puis Entrée"
        aria-label="Code-barres saisi manuellement"
      />
    </div>
  );
}
