import { useCallback, useEffect, useRef, useState } from "react";
import { withDuration } from "@/lib/webm-duration";

export type BVBRecorderStatus = "idle" | "requesting" | "recording" | "done" | "error";

/** AAC-LC in MP4: the format every recording should end up in. */
export const AAC_MP4_TYPE = "audio/mp4;codecs=mp4a.40.2";

// Order matters. AAC is asked for by its exact codec: Chrome answers plain "audio/mp4" with Opus
// inside MP4, which many players cannot open. Plain "audio/mp4" comes after WebM, so only browsers
// without WebM reach it (older Safari, which records AAC). Firefox records WebM/Opus; that is
// converted to MP4 after upload.
const CANDIDATE_TYPES = [
  AAC_MP4_TYPE,
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus",
];
const LEVEL_HISTORY = 28;
/** If the AAC recorder gives no audio data by then, the take restarts with the next type. */
const FIRST_DATA_TIMEOUT_MS = 1500;
const TIMESLICE_MS = 250;
const BITRATE = 128_000;

// Once AAC fails on this page, later takes go straight to the fallback.
let aacFailedOnThisPage = false;

function candidateTypes(): string[] {
  if (typeof MediaRecorder === "undefined") return [];
  return CANDIDATE_TYPES.filter(
    (t) => !(t === AAC_MP4_TYPE && aacFailedOnThisPage) && MediaRecorder.isTypeSupported(t),
  );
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
  const watchdogRef = useRef<number | null>(null);
  const userStoppedRef = useRef(false);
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

  const clearWatchdog = () => {
    if (watchdogRef.current !== null) {
      window.clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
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
    clearWatchdog();
    userStoppedRef.current = true;
    const rec = recRef.current;
    if (rec && rec.state !== "inactive") rec.stop();
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setTrackSettings(null);
    setPeakDbfs(-Infinity);
    setRmsDbfs(-Infinity);
    setStatus("requesting");
    userStoppedRef.current = false;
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
      const types = candidateTypes();
      let next = 0;

      const wire = (rec: MediaRecorder, type: string) => {
        let gotData = false;
        rec.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            gotData = true;
            chunksRef.current.push(ev.data);
          }
        };
        rec.onstop = () => {
          clearWatchdog();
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
        if (type === AAC_MP4_TYPE) {
          // AAC is the only type with a fallback in the same take: if it errors or stays silent
          // at the start, drop it and carry on recording with the next type.
          const fallBack = () => {
            // Not rec.state: a recorder that errors is already "inactive" when onerror fires.
            if (recRef.current !== rec || gotData || userStoppedRef.current) return;
            aacFailedOnThisPage = true;
            rec.ondataavailable = null;
            rec.onstop = null;
            rec.onerror = null;
            try {
              rec.stop();
            } catch {
              // already stopped
            }
            launch();
          };
          rec.onerror = fallBack;
          clearWatchdog();
          watchdogRef.current = window.setTimeout(fallBack, FIRST_DATA_TIMEOUT_MS);
        }
      };

      // Start the first type that works; the browser default is the last resort.
      const launch = (): MediaRecorder => {
        chunksRef.current = [];
        startedAtRef.current = Date.now();
        while (next < types.length) {
          const type = types[next++];
          try {
            const rec = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: BITRATE });
            recRef.current = rec;
            wire(rec, type);
            rec.start(TIMESLICE_MS);
            return rec;
          } catch {
            if (type === AAC_MP4_TYPE) aacFailedOnThisPage = true;
          }
        }
        const rec = new MediaRecorder(stream, { audioBitsPerSecond: BITRATE });
        recRef.current = rec;
        wire(rec, "");
        rec.start(TIMESLICE_MS);
        return rec;
      };

      launch();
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
    clearWatchdog();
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
      clearWatchdog();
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
