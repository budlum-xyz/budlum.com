import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, Pause, Play } from 'lucide-react';
import { qrPixels, readQr } from './bud/index';
import { Spinner } from './components';

/** A QR code for text, such as an invitation link. */
export function QrImage({ text, label, size = 240 }: { text: string; label: string; size?: number }) {
  const [image, setImage] = useState('');
  useEffect(() => {
    let alive = true;
    void import('qrcode').then((QRCode) => QRCode.toDataURL(text, { width: size * 2, margin: 2, errorCorrectionLevel: 'L', color: { dark: '#10170d', light: '#f0f4e9' } })).then((png) => { if (alive) setImage(png); });
    return () => { alive = false; };
  }, [text, size]);
  return image ? <div className="gd-qr"><img src={image} width={size} height={size} alt={label} /></div> : <Spinner label="Drawing the code…" />;
}

function drawFrame(canvas: HTMLCanvasElement, frame: Uint8Array) {
  const image = qrPixels(frame, 3);
  canvas.width = image.width; canvas.height = image.height;
  canvas.getContext('2d')!.putImageData(new ImageData(image.pixels, image.width, image.height), 0, 0);
}
/** Plays the QR video of an object: every frame in turn, lead first, looping. */
export function QrVideo({ frames, fps = 6 }: { frames: Uint8Array[]; fps?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  useEffect(() => { if (canvas.current && frames.length) drawFrame(canvas.current, frames[index % frames.length]); }, [frames, index]);
  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const timer = setInterval(() => setIndex((value) => (value + 1) % frames.length), 1000 / fps);
    return () => clearInterval(timer);
  }, [playing, frames.length, fps]);
  return <div className="gd-qr-video">
    <canvas ref={canvas} className="gd-qr-canvas" aria-label={`QR video frame ${index % Math.max(1, frames.length) + 1} of ${frames.length}`} role="img" data-frame={index % Math.max(1, frames.length)} />
    <div className="gd-qr-video-bar"><button type="button" className="gd-icon-button" aria-label={playing ? 'Pause the QR video' : 'Play the QR video'} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={17} /> : <Play size={17} />}</button><span>Frame {index % Math.max(1, frames.length) + 1} of {frames.length}</span></div>
  </div>;
}

type Detector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> };
/**
 * Reads QR codes from the camera. Every decoded code is handed over as bytes;
 * `BarcodeDetector` is used where the browser has it, the bundled decoder
 * everywhere else (and always for binary frames, which it reads exactly).
 */
export function CameraScanner({ onCode, binary = false, label = 'Point the camera at the code' }: { onCode: (bytes: Uint8Array) => boolean | void; binary?: boolean; label?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<'starting' | 'running' | 'denied' | 'unavailable'>('starting');
  const handler = useRef(onCode);
  handler.current = onCode;
  useEffect(() => {
    let stream: MediaStream | null = null;
    let alive = true;
    let timer = 0;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const Native = (window as unknown as { BarcodeDetector?: new (options: { formats: string[] }) => Detector }).BarcodeDetector;
    const detector = !binary && Native ? new Native({ formats: ['qr_code'] }) : null;
    const scan = async () => {
      if (!alive) return;
      const element = video.current;
      if (element && element.readyState >= 2 && context) {
        try {
          if (detector) {
            for (const code of await detector.detect(element)) if (code.rawValue && handler.current(new TextEncoder().encode(code.rawValue)) === true) return;
          } else {
            const width = Math.min(720, element.videoWidth), height = Math.round(element.videoHeight * width / Math.max(1, element.videoWidth));
            canvas.width = width; canvas.height = height;
            context.drawImage(element, 0, 0, width, height);
            const bytes = readQr(context.getImageData(0, 0, width, height).data, width, height);
            if (bytes && handler.current(bytes) === true) return;
          }
        } catch { /* The next frame is tried. */ }
      }
      timer = window.setTimeout(() => { void scan(); }, 120);
    };
    if (!navigator.mediaDevices?.getUserMedia) { setState('unavailable'); return; }
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(async (media) => {
      if (!alive) { media.getTracks().forEach((track) => track.stop()); return; }
      stream = media;
      if (video.current) { video.current.srcObject = media; await video.current.play().catch(() => {}); }
      setState('running');
      void scan();
    }).catch((error: unknown) => { if (alive) setState(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'unavailable'); });
    return () => { alive = false; clearTimeout(timer); stream?.getTracks().forEach((track) => track.stop()); };
  }, [binary]);
  return <div className="gd-camera">
    <video ref={video} muted playsInline aria-label={label} className={state === 'running' ? '' : 'gd-hidden'} />
    {state === 'starting' && <Spinner label="Opening the camera…" />}
    {state === 'running' && <p className="gd-small"><Camera size={14} />{label}</p>}
    {(state === 'denied' || state === 'unavailable') && <p className="gd-small"><CameraOff size={14} />{state === 'denied' ? 'The camera is not allowed. Paste the invitation instead.' : 'No camera is available. Paste the invitation instead.'}</p>}
  </div>;
}
