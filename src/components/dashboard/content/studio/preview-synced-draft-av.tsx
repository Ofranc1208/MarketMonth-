"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Pure policy: when muted motion ends, keep VO playing (compose holds last frame).
 * Only pause audio on a genuine user/programmatic pause while motion is mid-clip.
 */
export function shouldPauseAudioOnVideoPause(videoEnded: boolean): boolean {
  return !videoEnded;
}

/**
 * Pure policy: after motion ends (or audio seeks past motion), freeze the last
 * frame — do not restart/play video while VO continues.
 */
export function shouldKeepVideoFrozen(
  audioCurrentTime: number,
  videoDuration: number,
  videoEnded: boolean
): boolean {
  if (videoEnded) return true;
  if (!Number.isFinite(videoDuration)) return false;
  return audioCurrentTime >= videoDuration - 0.02;
}

/**
 * Draft preview helpers: voice is the master clock (matches final compose).
 * Motion plays once from t=0; when it ends the last frame holds while VO continues.
 */
export function useSyncedDraftAv(enabled: boolean) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const syncingRef = useRef(false);

  const withSyncLock = useCallback(async (fn: () => Promise<void>) => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    try {
      await fn();
    } finally {
      syncingRef.current = false;
    }
  }, []);

  const playBothFrom = useCallback(
    async (seconds: number) => {
      const video = videoRef.current;
      const audio = audioRef.current;
      if (!video || !audio) return;
      await withSyncLock(async () => {
        const t = Math.max(0, seconds);
        const vDur = Number.isFinite(video.duration) ? video.duration : t;
        video.currentTime = Math.min(t, vDur);
        audio.currentTime = Math.min(
          t,
          Number.isFinite(audio.duration) ? audio.duration : t
        );
        const plays: Promise<void>[] = [
          audio.play().catch(() => undefined),
        ];
        if (!shouldKeepVideoFrozen(audio.currentTime, vDur, false)) {
          plays.push(video.play().catch(() => undefined));
        } else {
          video.pause();
        }
        await Promise.all(plays);
      });
    },
    [withSyncLock]
  );

  const pauseBoth = useCallback(async () => {
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video || !audio) return;
    await withSyncLock(async () => {
      video.pause();
      audio.pause();
    });
  }, [withSyncLock]);

  useEffect(() => {
    if (!enabled) return;
    const video = videoRef.current;
    const audio = audioRef.current;
    if (!video || !audio) return;

    const onVideoPlay = () => {
      if (syncingRef.current) return;
      void withSyncLock(async () => {
        // Align VO to motion only while motion is still the active leader at start.
        if (!video.ended) {
          audio.currentTime = video.currentTime;
        }
        if (audio.paused) await audio.play().catch(() => undefined);
      });
    };
    const onAudioPlay = () => {
      if (syncingRef.current) return;
      void withSyncLock(async () => {
        const vDur = Number.isFinite(video.duration) ? video.duration : Infinity;
        if (shouldKeepVideoFrozen(audio.currentTime, vDur, video.ended)) {
          video.currentTime = Number.isFinite(vDur) ? vDur : video.currentTime;
          video.pause();
          return;
        }
        video.currentTime = Math.min(audio.currentTime, vDur);
        if (video.paused) await video.play().catch(() => undefined);
      });
    };
    const onVideoPause = () => {
      if (syncingRef.current) return;
      // Hold last frame while VO continues after motion ends (compose parity).
      if (!shouldPauseAudioOnVideoPause(video.ended)) return;
      if (!audio.paused) audio.pause();
    };
    const onAudioPause = () => {
      if (syncingRef.current) return;
      if (!video.paused && !video.ended) video.pause();
    };
    const onVideoSeeked = () => {
      if (syncingRef.current) return;
      if (video.ended) return;
      if (Math.abs(audio.currentTime - video.currentTime) > 0.12) {
        audio.currentTime = video.currentTime;
      }
    };
    const onAudioSeeked = () => {
      if (syncingRef.current) return;
      const vDur = Number.isFinite(video.duration) ? video.duration : Infinity;
      const next = Math.min(audio.currentTime, vDur);
      if (Math.abs(video.currentTime - next) > 0.12) {
        video.currentTime = next;
      }
      if (shouldKeepVideoFrozen(audio.currentTime, vDur, video.ended)) {
        video.pause();
      }
    };
    const onAudioEnded = () => {
      if (!video.paused) video.pause();
    };
    const onVideoEnded = () => {
      // Leave audio running; browser keeps the last decoded frame painted.
    };

    video.addEventListener("play", onVideoPlay);
    audio.addEventListener("play", onAudioPlay);
    video.addEventListener("pause", onVideoPause);
    audio.addEventListener("pause", onAudioPause);
    video.addEventListener("seeked", onVideoSeeked);
    audio.addEventListener("seeked", onAudioSeeked);
    audio.addEventListener("ended", onAudioEnded);
    video.addEventListener("ended", onVideoEnded);
    return () => {
      video.removeEventListener("play", onVideoPlay);
      audio.removeEventListener("play", onAudioPlay);
      video.removeEventListener("pause", onVideoPause);
      audio.removeEventListener("pause", onAudioPause);
      video.removeEventListener("seeked", onVideoSeeked);
      audio.removeEventListener("seeked", onAudioSeeked);
      audio.removeEventListener("ended", onAudioEnded);
      video.removeEventListener("ended", onVideoEnded);
    };
  }, [enabled, withSyncLock]);

  return { videoRef, audioRef, playBothFrom, pauseBoth };
}
