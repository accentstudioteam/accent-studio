import { useCallback, useEffect, useRef, useState } from "react";
import { withDuration } from "@/lib/webm-duration";

export type BVBRecorderStatus = "idle" | "requesting" | "recording" | "done" | "error";

const CANDIDATE_TYPES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];
const LEVEL_HISTORY = 28;

function pickMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  return CANDIDATE_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
}

function friendlyError(e: unknown): string {
  const name = (e as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Microphone permission was refused. Allow the mic for this site and try again.";
  }
  if (name === "NotFoundError") return "No microphone was found on this device.";
  if (typeof MediaRecorder === "undefined") return "This browser cannot record audio. Try Chrome or Safari.";
  return "Recording did not start. Check the mic and try again.";
}

export interface TrackSettings {
  echoCancellation: boolean | null;
  noiseSuppression: boolean | null;
  autoGainControl: boolean | null;
  sampleRate: number | null;
  channelCount: number | null;
}

/**
 * Raw audio recorder for the BVB benchmark study.
 *
 * Unlike the Apply flow's useRecorder, this hook does NOT apply any signal
 * processing chain (no gain boost, no compressor, no limiter). The
 * MediaRecorder captures the raw microphone signal because any processing
 * would invalidate the benchmark results.
 *
 * It reads back track.getSettings() to verify what the browser actually
 * applied, since browsers silently ignore constraints they do not support.
 */
export function useBVBRecorder(maxSeconds = 60) {
  const [status, setStatus] = useState<BVBRecorderStatus>("idle");
  const [seconds, setSeconds] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [mime, setMime] = useState("audio/webm");
  const [error, setError] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const [trackSettings, setTrackSettings] = useState<TrackSettings | null>(null);
  const [peakDbfs, setPeakDbfs] = useState<number>(-Infinity);
  const [rmsDbfs, setRmsDbfs] = useState<number>(-Infinity);

  const recRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const startedAtRef = useRef(0);
  const urlRef = useRef<string | null>(null);
  const peakRef = useRef(0);
  const sumSqRef = useRef(0);
  const sampleCountRef = useRef(0);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const stopMeter = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  };

  const startMeter = (stream: MediaStream) => {
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      audioCtxRef.current = ctx;
      void ctx.resume().catch(() => undefined);
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      peakRef.current = 0;
      sumSqRef.current = 0;
      sampleCountRef.current = 0;
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let sum = 0;
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
          const abs = Math.abs(v);
          if (abs > peak) peak = abs;
        }
        const rms = Math.sqrt(sum / buf.length);
        const level = Math.min(1, rms * 2.4);
        setLevels((prev) => [...prev.slice(-(LEVEL_HISTORY - 1)), level]);
        if (peak > peakRef.current) peakRef.current = peak;
        sumSqRef.current += sum;
        sampleCountRef.current += buf.length;
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      // metering is cosmetic
    }
  };

  const stop = useCallback(() => {
    clearTimer();
    const rec = recRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setTrackSettings(null);
    setPeakDbfs(-Infinity);
    setRmsDbfs(-Infinity);
    setStatus("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, sampleRate: 48000 },
      });
      streamRef.current = stream;

      const track = stream.getAudioTracks()[0];
      if (track) {
        const s = track.getSettings();
        setTrackSettings({
          echoCancellation: s.echoCancellation ?? null,
          noiseSuppression: s.noiseSuppression ?? null,
          autoGainControl: s.autoGainControl ?? null,
          sampleRate: s.sampleRate ?? null,
          channelCount: s.channelCount ?? null,
        });
      }

      // No signal processing chain. Record the raw mic signal.
      const type = pickMimeType();
      const rec = type
        ? new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 128_000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 128_000 });
      recRef.current = rec;
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        const pk = peakRef.current;
        const totalRms = sampleCountRef.current > 0 ? Math.sqrt(sumSqRef.current / sampleCountRef.current) : 0;
        setPeakDbfs(pk > 0 ? 20 * Math.log10(pk) : -Infinity);
        setRmsDbfs(totalRms > 0 ? 20 * Math.log10(totalRms) : -Infinity);
        stopMeter();
        const finalType = rec.mimeType || type || "audio/webm";
        const raw = new Blob(chunksRef.current, { type: finalType });
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const secs = Math.round(((Date.now() - startedAtRef.current) / 1000) * 10) / 10;
        void withDuration(raw, secs).then((out) => {
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          const objectUrl = URL.createObjectURL(out);
          urlRef.current = objectUrl;
          setMime(finalType);
          setBlob(out);
          setUrl(objectUrl);
          setSeconds(secs);
          setLevels([]);
          setStatus("done");
        });
      };
      rec.start(250);
      startedAtRef.current = Date.now();
      setSeconds(0);
      setLevels([]);
      setStatus("recording");
      startMeter(stream);
      timerRef.current = window.setInterval(() => {
        const s = (Date.now() - startedAtRef.current) / 1000;
        setSeconds(Math.floor(s));
        if (s >= maxSeconds) stop();
      }, 200);
    } catch (e) {
      setStatus("error");
      setError(friendlyError(e));
    }
  }, [maxSeconds, stop]);

  const reset = useCallback(() => {
    clearTimer();
    stopMeter();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setBlob(null);
    setUrl(null);
    setSeconds(0);
    setLevels([]);
    setError(null);
    setTrackSettings(null);
    setPeakDbfs(-Infinity);
    setRmsDbfs(-Infinity);
    setStatus("idle");
  }, []);

  useEffect(() => {
    return () => {
      clearTimer();
      stopMeter();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  return { status, seconds, blob, url, mime, error, levels, trackSettings, peakDbfs, rmsDbfs, start, stop, reset };
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
