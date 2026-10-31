"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Pause, Play, RotateCcw, Square } from "lucide-react";
import styles from "./shapemaker.module.css";

type Playback = "idle" | "loading" | "playing" | "paused" | "ended" | "error";

export function Shapemaker({ className = "" }: { className?: string }) {
  const scene = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const request = useRef(0);
  const prefersReducedMotion = useRef(true);
  const autoplayed = useRef(false);
  const currentPlayback = useRef<Playback>("idle");
  const [reducedMotion, setReducedMotion] = useState(true);
  const [playback, setPlayback] = useState<Playback>("idle");
  const [transparentReady, setTransparentReady] = useState(false);
  const [alphaUnsupported, setAlphaUnsupported] = useState(false);
  const [notice, setNotice] = useState<{ message: string; error: boolean } | null>(null);

  const updatePlayback = useCallback((next: Playback) => {
    currentPlayback.current = next;
    setPlayback(next);
  }, []);

  const reset = useCallback(() => {
    request.current += 1;
    updatePlayback("idle");
    setNotice(null);
    if (video.current) {
      video.current.pause();
      video.current.currentTime = 0;
    }
  }, [updatePlayback]);

  const play = useCallback(async () => {
    const player = video.current;
    if (!player || prefersReducedMotion.current) return;
    const id = ++request.current;
    if (currentPlayback.current === "error") player.load();
    if (currentPlayback.current !== "paused") player.currentTime = 0;
    setNotice(null);
    updatePlayback("loading");
    try {
      await player.play();
      if (id === request.current && !prefersReducedMotion.current) updatePlayback("playing");
    } catch (error) {
      if (id !== request.current) return;
      if (error instanceof Error && error.name === "NotAllowedError") {
        updatePlayback("idle");
        setNotice({ message: "Autoplay was blocked. Press Play to watch Shapemaker create.", error: false });
      } else {
        updatePlayback("error");
        setNotice({ message: "The activity could not play. Please retry or download the video from the brand page.", error: true });
      }
    }
  }, [updatePlayback]);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const syncPreference = () => {
      prefersReducedMotion.current = preference.matches;
      setReducedMotion(preference.matches);
      if (preference.matches) reset();
    };
    syncPreference();
    preference.addEventListener("change", syncPreference);
    return () => preference.removeEventListener("change", syncPreference);
  }, [reset]);

  useEffect(() => {
    const player = video.current;
    return () => {
      request.current += 1;
      player?.pause();
    };
  }, []);

  useEffect(() => {
    const player = video.current;
    if (playback !== "playing" || transparentReady || !player) return;
    const unsupported = () => {
      request.current += 1;
      setAlphaUnsupported(true);
      updatePlayback("error");
      player.pause();
      setNotice({ message: "This browser cannot show the transparent animation. The clean portrait is shown instead.", error: false });
    };
    if (typeof player.requestVideoFrameCallback !== "function") {
      unsupported();
      return;
    }
    // Some browsers decode VP9 but discard alpha; never display an opaque replacement.
    const callback = player.requestVideoFrameCallback(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) {
        unsupported();
        return;
      }
      try {
        context.drawImage(player, 0, 0, 1, 1, 0, 0, 1, 1);
        if (context.getImageData(0, 0, 1, 1).data[3] !== 0) {
          unsupported();
        } else {
          setTransparentReady(true);
        }
      } catch {
        request.current += 1;
        updatePlayback("error");
        player.pause();
        setNotice({ message: "The animation's transparency could not be verified. Please retry.", error: true });
      }
    });
    return () => player.cancelVideoFrameCallback(callback);
  }, [playback, transparentReady, updatePlayback]);

  useEffect(() => {
    if (reducedMotion || autoplayed.current || !scene.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.35)) {
        observer.disconnect();
        if (autoplayed.current) return;
        autoplayed.current = true;
        void play();
      }
    }, { threshold: 0.35 });
    observer.observe(scene.current);
    return () => observer.disconnect();
  }, [reducedMotion, play]);

  const activityActive = !reducedMotion && playback !== "idle" && playback !== "error";
  const showingVideo = activityActive && transparentReady;
  const playing = playback === "playing";
  const label = reducedMotion ? "Motion off" : alphaUnsupported ? "Portrait only" : playback === "loading" ? "Loading activity..." : playing ? "Pause activity" : playback === "paused" ? "Resume activity" : playback === "ended" ? "Replay activity" : playback === "error" ? "Retry activity" : "Play activity";

  return (
    <div
      ref={scene}
      className={`${styles.mascot} ${className}`}
      data-playback={reducedMotion ? "reduced" : playback}
    >
      <div className={styles.media}>
        <Image
          src="/brand/shapemaker.png"
          alt="Shapemaker, Dooniq's soft velvet Q-shaped companion with warm eyes and a friendly smile"
          width={768}
          height={768}
          unoptimized
          hidden={showingVideo}
          className={styles.portrait}
          onError={() => setNotice({ message: "The mascot portrait could not be loaded.", error: true })}
        />
        <video
          ref={video}
          src="/brand/shapemaker-create.webm"
          poster="/brand/shapemaker-create-poster.png"
          aria-label="Shapemaker inspects a blank tile, draws a sunrise and waves, then smiles and celebrates the finished design"
          width={768}
          height={768}
          preload="none"
          muted
          playsInline
          loop
          hidden={!activityActive}
          data-alpha-ready={transparentReady}
          className={styles.video}
          onPause={() => {
            if (video.current?.ended || prefersReducedMotion.current) return;
            if (currentPlayback.current === "playing" || currentPlayback.current === "loading") updatePlayback("paused");
          }}
          onEnded={() => {
            if (!prefersReducedMotion.current && ["playing", "paused", "loading"].includes(currentPlayback.current)) updatePlayback("ended");
          }}
          onError={() => {
            request.current += 1;
            updatePlayback("error");
            video.current?.pause();
            setNotice({ message: "The activity video could not be loaded. Please retry or download it from the brand page.", error: true });
          }}
        />
      </div>
      <div className={styles.controls}>
        <button
          type="button"
          className={styles.control}
          disabled={reducedMotion || alphaUnsupported || playback === "loading"}
          aria-label={reducedMotion ? "Activity off for reduced motion" : alphaUnsupported ? "Transparent animation unavailable in this browser" : `${label.replace(" activity", "")} Shapemaker activity`}
          onClick={() => {
            autoplayed.current = true;
            if (playing) {
              video.current?.pause();
              updatePlayback("paused");
            } else {
              void play();
            }
          }}
        >
          {playing ? <Pause size={14} aria-hidden="true" /> : playback === "ended" ? <RotateCcw size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
          {label}
        </button>
        {activityActive ? (
          <button type="button" className={styles.control} aria-label="Stop activity and show Shapemaker portrait" onClick={reset}>
            <Square size={13} aria-hidden="true" /> Portrait
          </button>
        ) : <span className={styles.duration}>8 sec</span>}
      </div>
      {notice ? <p className={styles.notice} role={notice.error ? "alert" : "status"}>{notice.message}</p> : null}
    </div>
  );
}
