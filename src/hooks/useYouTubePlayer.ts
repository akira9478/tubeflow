import { useCallback, useEffect, useRef, useState } from 'react';
import type { YouTubeDisplayMode } from '../types/music';

interface YTPlayerInstance {
  loadVideoById: (videoId: string, startSeconds?: number) => void;
  cueVideoById: (videoId: string, startSeconds?: number) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  getVideoData?: () => { video_id?: string; title?: string };
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement | string,
    options: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerInstance }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerInstance }) => void;
        onError?: (event: { data: number; target: YTPlayerInstance }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }
  if (window.YT && typeof window.YT.Player === 'function') {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.();
      if (window.YT && typeof window.YT.Player === 'function') {
        resolve(window.YT);
      } else {
        ytApiPromise = null;
        reject(new Error('YouTube IFrame API 載入失敗'));
      }
    };

    const existing = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        ytApiPromise = null;
        reject(new Error('無法連線載入 YouTube IFrame API'));
      };
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

function describeYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return '無效的 YouTube 影片 ID（錯誤 2）';
    case 5:
      return 'HTML5 播放器暫時無法播放此影片（錯誤 5），請嘗試重播或跳下一首';
    case 100:
      return '此影片已被移除或設為私人（錯誤 100）';
    case 101:
    case 150:
      return '此影片受年齡限制或原作者停用外部嵌入播放（錯誤 150），可點「開 YouTube」收聽或直接切下一首';
    default:
      return `YouTube 播放器發生錯誤（代碼 ${code}）`;
  }
}

interface UseYouTubePlayerOptions {
  activeTrackId: string | null;
  onTrackEnded: () => void;
}

export function useYouTubePlayer({ activeTrackId, onTrackEnded }: UseYouTubePlayerOptions) {
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);

  const [playerReady, setPlayerReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [volume, setVolumeState] = useState<number>(() => {
    const saved = Number(localStorage.getItem('tubeflow_volume'));
    return Number.isFinite(saved) && saved >= 0 && saved <= 100 ? saved : 85;
  });
  const [isMuted, setIsMuted] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [displayMode, setDisplayModeState] = useState<YouTubeDisplayMode>(() => {
    const saved = localStorage.getItem('tubeflow_player_display_mode');
    return saved === 'cover' || saved === 'video' ? saved : 'video';
  });

  const onTrackEndedRef = useRef(onTrackEnded);
  onTrackEndedRef.current = onTrackEnded;

  const activeTrackIdRef = useRef(activeTrackId);
  activeTrackIdRef.current = activeTrackId;

  const loadedVideoIdRef = useRef<string | null>(null);
  const pendingPlayVideoIdRef = useRef<string | null>(null);
  const lastEndedGuardRef = useRef<string>('');
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const isMutedRef = useRef(isMuted);
  isMutedRef.current = isMuted;

  const setDisplayMode = useCallback((mode: YouTubeDisplayMode) => {
    setDisplayModeState(mode);
    localStorage.setItem('tubeflow_player_display_mode', mode);
  }, []);

  const toggleDisplayMode = useCallback(() => {
    setDisplayModeState((prev) => {
      const next: YouTubeDisplayMode = prev === 'video' ? 'cover' : 'video';
      localStorage.setItem('tubeflow_player_display_mode', next);
      return next;
    });
  }, []);

  // Initialize persistent YouTube IFrame Player once
  useEffect(() => {
    let cancelled = false;
    const hostEl = playerContainerRef.current;
    if (!hostEl) return;

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !playerContainerRef.current) return;

        // Create dedicated inner node so React reconciliation never clashes with YT's iframe replacement
        playerContainerRef.current.innerHTML = '';
        const mountNode = document.createElement('div');
        mountNode.style.width = '100%';
        mountNode.style.height = '100%';
        playerContainerRef.current.appendChild(mountNode);

        const initialVideoId = activeTrackIdRef.current || undefined;

        const player = new YT.Player(mountNode, {
          width: '100%',
          height: '100%',
          videoId: initialVideoId,
          playerVars: {
            autoplay: 0,
            controls: 1,
            playsinline: 1,
            rel: 0,
            modestbranding: 1,
            iv_load_policy: 3,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              const target = event.target;
              playerRef.current = target;
              loadedVideoIdRef.current = initialVideoId || null;
              try {
                if (volumeRef.current > 0 && !isMutedRef.current) {
                  target.unMute();
                }
                target.setVolume(volumeRef.current);
              } catch {
                // ignore
              }
              setPlayerReady(true);
              setPlayerError(null);

              const pending = pendingPlayVideoIdRef.current;
              if (pending) {
                pendingPlayVideoIdRef.current = null;
                loadedVideoIdRef.current = pending;
                target.loadVideoById(pending);
              }
            },
            onStateChange: (event) => {
              if (cancelled) return;
              const st = event.data;
              const target = event.target;

              if (st === YT.PlayerState.PLAYING) {
                setIsPlaying(true);
                setPlayerError(null);
                try {
                  const dur = target.getDuration();
                  const cur = target.getCurrentTime();
                  if (Number.isFinite(dur) && dur > 0) setDurationMs(Math.round(dur * 1000));
                  if (Number.isFinite(cur) && cur >= 0) setPositionMs(Math.round(cur * 1000));
                  if (typeof target.isMuted === 'function') {
                    setIsMuted(Boolean(target.isMuted()));
                  }
                  const vol = target.getVolume();
                  if (Number.isFinite(vol)) {
                    setVolumeState(Math.round(vol));
                  }
                } catch {
                  // ignore
                }
              } else if (st === YT.PlayerState.PAUSED) {
                setIsPlaying(false);
              } else if (st === YT.PlayerState.CUED) {
                setIsPlaying(false);
                try {
                  const dur = target.getDuration();
                  if (Number.isFinite(dur) && dur > 0) setDurationMs(Math.round(dur * 1000));
                } catch {
                  // ignore
                }
              } else if (st === YT.PlayerState.ENDED) {
                setIsPlaying(false);
                const now = Date.now();
                const curId = activeTrackIdRef.current || '';
                const guardKey = `${curId}:${Math.floor(now / 1500)}`;
                if (lastEndedGuardRef.current !== guardKey) {
                  lastEndedGuardRef.current = guardKey;
                  onTrackEndedRef.current();
                }
              }
            },
            onError: (event) => {
              if (cancelled) return;
              setIsPlaying(false);
              setPlayerError(describeYouTubeError(event.data));
            },
          },
        });

        playerRef.current = player;
      })
      .catch((err) => {
        if (!cancelled) {
          setPlayerError(err instanceof Error ? err.message : 'YouTube 播放器載入失敗');
        }
      });

    return () => {
      cancelled = true;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
      if (hostEl) {
        hostEl.innerHTML = '';
      }
      setPlayerReady(false);
    };
  }, []);

  // When activeTrackId changes passively (e.g. initial hydration or queue load without autoplay), cue it cleanly
  useEffect(() => {
    if (!playerReady || !playerRef.current) return;
    if (!activeTrackId) {
      loadedVideoIdRef.current = null;
      return;
    }
    if (loadedVideoIdRef.current !== activeTrackId) {
      loadedVideoIdRef.current = activeTrackId;
      setPositionMs(0);
      setPlayerError(null);
      try {
        playerRef.current.cueVideoById(activeTrackId);
      } catch {
        // ignore
      }
    }
  }, [activeTrackId, playerReady]);

  // Smooth 100ms progress polling directly from YT.Player (zero network cost, powers silky karaoke sweep)
  useEffect(() => {
    if (!isPlaying || !playerReady) return;
    const timer = window.setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const cur = p.getCurrentTime();
        const dur = p.getDuration();
        if (Number.isFinite(cur) && cur >= 0) {
          setPositionMs(Math.round(cur * 1000));
        }
        if (Number.isFinite(dur) && dur > 0) {
          setDurationMs(Math.round(dur * 1000));
        }
      } catch {
        // ignore transient iframe state errors
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [isPlaying, playerReady]);

  const playVideo = useCallback((videoId: string) => {
    if (!videoId) return;
    setPlayerError(null);
    setPositionMs(0);

    const p = playerRef.current;
    if (!p || !playerReady) {
      pendingPlayVideoIdRef.current = videoId;
      return;
    }
    loadedVideoIdRef.current = videoId;
    try {
      if (!isMutedRef.current && volumeRef.current > 0) {
        p.unMute();
        p.setVolume(volumeRef.current);
      }
      p.loadVideoById(videoId);
    } catch {
      setPlayerError('無法啟動 YouTube 播放，請稍後再試');
    }
  }, [playerReady]);

  const togglePlay = useCallback(() => {
    const p = playerRef.current;
    const targetId = activeTrackIdRef.current;
    if (!targetId) return;

    setPlayerError(null);
    if (!p || !playerReady) {
      pendingPlayVideoIdRef.current = targetId;
      return;
    }

    try {
      if (loadedVideoIdRef.current !== targetId) {
        loadedVideoIdRef.current = targetId;
        if (!isMutedRef.current && volumeRef.current > 0) {
          p.unMute();
          p.setVolume(volumeRef.current);
        }
        p.loadVideoById(targetId);
        return;
      }
      const state = p.getPlayerState();
      if (state === 1) {
        p.pauseVideo();
        setIsPlaying(false);
      } else {
        if (!isMutedRef.current && volumeRef.current > 0) {
          p.unMute();
          p.setVolume(volumeRef.current);
        }
        p.playVideo();
      }
    } catch {
      setPlayerError('切換播放狀態失敗');
    }
  }, [playerReady]);

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    setPositionMs(0);
    setDurationMs(0);
    setPlayerError(null);
    loadedVideoIdRef.current = null;
    pendingPlayVideoIdRef.current = null;
    const p = playerRef.current;
    if (p && playerReady) {
      try {
        p.stopVideo();
      } catch {
        // ignore
      }
    }
  }, [playerReady]);

  const seekTo = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.round(ms));
      setPositionMs(clamped);
      const p = playerRef.current;
      if (p && playerReady) {
        try {
          p.seekTo(clamped / 1000, true);
        } catch {
          // ignore
        }
      }
    },
    [playerReady]
  );

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(vol)));
      setVolumeState(clamped);
      localStorage.setItem('tubeflow_volume', String(clamped));
      const p = playerRef.current;
      if (p && playerReady) {
        try {
          p.setVolume(clamped);
          if (clamped > 0 && p.isMuted()) {
            p.unMute();
            setIsMuted(false);
          }
        } catch {
          // ignore
        }
      }
    },
    [playerReady]
  );

  const toggleMute = useCallback(() => {
    const p = playerRef.current;
    if (!p || !playerReady) return;
    try {
      if (p.isMuted()) {
        p.unMute();
        setIsMuted(false);
      } else {
        p.mute();
        setIsMuted(true);
      }
    } catch {
      // ignore
    }
  }, [playerReady]);

  return {
    playerContainerRef,
    playerReady,
    isPlaying,
    positionMs,
    durationMs,
    volume,
    isMuted,
    playerError,
    displayMode,
    setDisplayMode,
    toggleDisplayMode,
    playVideo,
    togglePlay,
    stopPlayback,
    seekTo,
    setVolume,
    toggleMute,
  };
}
