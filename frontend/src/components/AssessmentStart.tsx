import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ShieldCheck,
  Loader2,
  CheckCircle2,
  AlertCircle,
  PlayCircle,
  RefreshCw,
  Lock,
} from 'lucide-react';
import { LOGO_URL } from '../utils';
import { LoadingSpinner } from './ui';

type Props = {
  cid: number | null;
  token: string | null;
};

const dataURLtoBlob = (dataUrl: string) => {
  const [header, base64String] = dataUrl.split(',');
  const mime = header.match(/:(.*?);/)?.[1] || 'image/jpeg';
  const binary = atob(base64String);
  const buffer = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    buffer[i] = binary.charCodeAt(i);
  }
  return new Blob([buffer], { type: mime });
};

type Status = 'loading' | 'live' | 'captured' | 'verifying' | 'verified' | 'failed';

export const AssessmentStart: React.FC<Props> = ({ cid, token }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [message, setMessage] = useState('');

  /* ── Start camera on mount ──────────────────────────────────────────── */
  const startCamera = async () => {
    setStatus('loading');
    setMessage('');
    setCapturedImage(null);
    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = mediaStream;
      if (videoRef.current) videoRef.current.srcObject = mediaStream;
      setStatus('live');
    } catch {
      setStatus('failed');
      setMessage('Unable to access camera. Please allow camera permissions and reload the page.');
    }
  };

  useEffect(() => {
    startCamera();
    return () => {
      if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Stop camera helper ─────────────────────────────────────────────── */
  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  /* ── Capture ────────────────────────────────────────────────────────── */
  const capturePhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    setCapturedImage(canvas.toDataURL('image/jpeg'));
    setStatus('captured');
    setMessage('');
    stopCamera();

    // Shutter flash feedback
    const flash = document.createElement('div');
    flash.setAttribute(
      'style',
      'position:fixed;inset:0;background:#fff;z-index:9999;pointer-events:none;opacity:0.9;transition:opacity 300ms ease-out',
    );
    document.body.appendChild(flash);
    requestAnimationFrame(() => {
      flash.style.opacity = '0';
      setTimeout(() => flash.remove(), 320);
    });
  };

  /* ── Retake ─────────────────────────────────────────────────────────── */
  const retake = () => {
    setCapturedImage(null);
    setMessage('');
    startCamera();
  };

  /* ── Verify ─────────────────────────────────────────────────────────── */
  const verifyPhoto = async () => {
    if (!capturedImage || !cid || !token) return;
    setStatus('verifying');
    setMessage('Verifying your identity… Please wait.');
    try {
      const fileBlob = dataURLtoBlob(capturedImage);
      const formData = new FormData();
      formData.append('image', fileBlob, 'capture.jpg');
      formData.append('cid', cid.toString());
      formData.append('token', token);

      const response = await fetch('/api/hat/face-verification', {
        method: 'POST',
        body: formData,
      });
      const result = await response.json();

      if (!response.ok) throw new Error(result.message || result.error || 'Verification failed');

      if (result?.data?.verified) {
        setStatus('verified');
        setMessage('Identity verified! You may now start your assessment.');
      } else {
        setStatus('failed');
        setMessage(result?.message || 'Verification failed. Please retake with a clearer photo.');
      }
    } catch (error) {
      setStatus('failed');
      setMessage(error instanceof Error ? error.message : 'Verification request failed. Please try again.');
    }
  };

  /* ── Start test ─────────────────────────────────────────────────────── */
  const startTest = () => {
    if (!cid || !token || status !== 'verified') return;
    window.location.href = `/candidate-test?cid=${cid}&token=${encodeURIComponent(token)}`;
  };

  /* ── Render ─────────────────────────────────────────────────────────── */
  return (
    <div className="min-h-screen bg-[var(--canvas)] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg bg-white rounded-xl shadow-[var(--shadow-2)] border border-[#E5E9F0] overflow-hidden animate-fade-up">

        {/* Header */}
        <div className="bg-white border-b border-[#E5E9F0] px-6 sm:px-8 py-5">
          <div className="flex items-center gap-2.5">
            <img src={LOGO_URL} alt="Highspring" className="h-8 w-8 object-contain shrink-0" />
            <div>
              <h2 className="font-heading text-sm font-semibold text-[#0B1F3A] leading-none">Highspring</h2>
              <span className="text-xs text-slate-500">Assessments Portal</span>
            </div>
          </div>
          <div className="mt-4">
            <h1 className="font-heading text-xl font-semibold text-[#0B1F3A]">Identity Verification</h1>
            <p className="text-slate-500 text-sm mt-1">
              Capture a live photo to verify your identity before starting the assessment.
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="px-6 sm:px-8 py-6 space-y-5">

          {/* Live camera feed */}
          {(status === 'loading' || status === 'live') && (
            <div className="space-y-3">
              <p className="text-xs font-medium text-slate-600 flex items-center gap-2">
                {status === 'live' && (
                  <span className="inline-block h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                )}
                {status === 'loading' ? 'Starting camera…' : 'Position your face in the frame'}
              </p>
              <div className="relative rounded-lg overflow-hidden border border-[#E5E9F0] bg-slate-950 aspect-video">
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
                {/* face guide overlay: oval + scanning line + pulsing corner brackets */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-32 h-40 border-2 border-white/50 rounded-full opacity-60" />
                </div>
                {status === 'live' && (
                  <div aria-hidden className="pointer-events-none absolute inset-0">
                    <div className="scan-line"></div>
                    <span className="absolute left-4 top-4 h-7 w-7 rounded-tl-lg border-l-2 border-t-2 border-white/70 corner-pulse" />
                    <span className="absolute right-4 top-4 h-7 w-7 rounded-tr-lg border-r-2 border-t-2 border-white/70 corner-pulse" style={{ animationDelay: '150ms' }} />
                    <span className="absolute bottom-4 left-4 h-7 w-7 rounded-bl-lg border-b-2 border-l-2 border-white/70 corner-pulse" style={{ animationDelay: '300ms' }} />
                    <span className="absolute bottom-4 right-4 h-7 w-7 rounded-br-lg border-b-2 border-r-2 border-white/70 corner-pulse" style={{ animationDelay: '450ms' }} />
                  </div>
                )}
                {status === 'loading' && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                    <LoadingSpinner className="py-0" />
                  </div>
                )}
              </div>
              <button
                id="btn-capture-photo"
                type="button"
                onClick={capturePhoto}
                disabled={status !== 'live'}
                className="btn-primary w-full py-2.5"
              >
                <Camera size={17} />
                Capture Photo
              </button>
            </div>
          )}

          {/* Captured preview — verify or retake */}
          {capturedImage && status !== 'verified' && (
            <div className="space-y-3">
              <div className="relative rounded-lg overflow-hidden border border-[#E5E9F0]">
                <img src={capturedImage} alt="Captured identity photo" className="w-full object-cover max-h-64" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  id="btn-retake"
                  type="button"
                  onClick={retake}
                  disabled={status === 'verifying'}
                  className="btn-secondary py-2.5"
                >
                  <RefreshCw size={15} />
                  Retake
                </button>
                <button
                  id="btn-verify-photo"
                  type="button"
                  onClick={verifyPhoto}
                  disabled={status === 'verifying'}
                  className="btn-primary py-2.5"
                >
                  {status === 'verifying' ? (
                    <><Loader2 size={15} className="animate-spin" /> Verifying…</>
                  ) : (
                    <><ShieldCheck size={15} /> Verify Identity</>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Verified state */}
          {status === 'verified' && capturedImage && (
            <div className="relative rounded-xl overflow-hidden border-2 border-emerald-300 animate-pop-in">
              <img src={capturedImage} alt="Verified identity" className="w-full object-cover max-h-48 opacity-80" />
              <div className="absolute inset-0 bg-emerald-500/10 flex items-center justify-center">
                <div className="relative bg-white/90 backdrop-blur-sm rounded-full p-3 shadow-lg">
                  <span aria-hidden className="absolute inset-0 rounded-full border-2 border-emerald-400 animate-ping-ring" />
                  <CheckCircle2 size={32} className="relative text-emerald-500 animate-pop-in" />
                </div>
              </div>
            </div>
          )}

          {/* Status message */}
          {message && (
            <div className={`flex items-start gap-2 px-4 py-3 rounded-lg text-sm font-medium animate-fade-in
              ${status === 'failed' ? 'animate-shake ' : ''}
              ${status === 'verified' ? 'bg-emerald-50 border border-emerald-200 text-emerald-600' :
                status === 'failed' ? 'bg-rose-50 border border-rose-200 text-rose-500' :
                'bg-blue-50 border border-blue-200 text-blue-500'}`}>
              {status === 'verified' && <CheckCircle2 size={16} className="text-emerald-400 shrink-0 mt-0.5" />}
              {status === 'failed' && <AlertCircle size={16} className="text-rose-400 shrink-0 mt-0.5" />}
              {status === 'verifying' && <Loader2 size={16} className="animate-spin text-blue-400 shrink-0 mt-0.5" />}
              <p>{message}</p>
            </div>
          )}

          {/* Failed — retry */}
          {status === 'failed' && (
            <button
              id="btn-retry"
              type="button"
              onClick={retake}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border-2 border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <RefreshCw size={15} />
              Try Again
            </button>
          )}

          {/* Start Assessment */}
          <button
            id="btn-start-assessment"
            type="button"
            onClick={startTest}
            disabled={status !== 'verified'}
            className={`w-full flex items-center justify-center gap-3 py-4 rounded-xl font-bold text-base transition-all duration-300 cursor-pointer
              ${status === 'verified'
                ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-600/30 hover:shadow-blue-700/40 hover:-translate-y-0.5 sweep-host'
                : 'bg-slate-100 text-slate-400 cursor-not-allowed'}`}
          >
            {status === 'verified' ? (
              <><PlayCircle size={22} /> Begin Assessment</>
            ) : (
              <><Lock size={18} /> Verification Required</>
            )}
          </button>

          {/* Footer */}
          <div className="flex items-center justify-center pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <ShieldCheck size={12} className="text-emerald-400" />
              <span>Secure &amp; Proctored</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
