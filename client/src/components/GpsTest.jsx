import { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  MapPin,
  Radar,
  Clock3,
  SignalHigh,
  SignalMedium,
  SignalLow,
  Bell,
  X,
  TrainFront,
  RotateCcw,
  Volume2,
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import {
  ensureAudioUnlocked,
  isAudioUnlocked,
  playAlarmSound,
} from '../Audio';
import Button from './ui/Button';
import Card from './ui/Card';
import Container from './ui/Container';
import MetroLine from './MetroLine';

function getDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function showAlarmNotification(stationName) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    new Notification('🔔 Metro Alarm', {
      body: `${stationName} aa gaya — utarne ki tayyari karo!`,
      requireInteraction: true,
    });
  } catch (err) {
    console.error('Notification failed:', err);
  }
}

function signalQuality(accuracy) {
  if (accuracy == null) return { label: 'Searching', icon: SignalLow, color: 'text-faint' };
  if (accuracy <= 20) return { label: 'Strong', icon: SignalHigh, color: 'text-success' };
  if (accuracy <= 60) return { label: 'Fair', icon: SignalMedium, color: 'text-time-from' };
  return { label: 'Weak', icon: SignalLow, color: 'text-danger' };
}

function GpsTest({ alarm, token, onCancel }) {
  const [position, setPosition] = useState(null);
  const [status, setStatus] = useState('Waiting for GPS...');
  const [failCount, setFailCount] = useState(0);
  const [fallbackMode, setFallbackMode] = useState(alarm.triggerMode === 'time-fallback');
  const [distance, setDistance] = useState(null);
  const [triggered, setTriggered] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [audioUnlocked, setAudioUnlocked] = useState(() => isAudioUnlocked());

  const watchIdRef = useRef(null);
  const wakeLockRef = useRef(null);
  const initialDistanceRef = useRef(null);
  const workerRef = useRef(null);

  // Restore transitionSync from localStorage if available across page reloads
  const [transitionSync, setTransitionSync] = useState(() => {
    if (!alarm?._id) return null;
    try {
      const raw = localStorage.getItem(`metro-alarm:transition:${alarm._id}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const transitionSyncedRef = useRef(Boolean(transitionSync));
  const gpsWasActiveRef = useRef(false);

  const fireAlarm = useCallback(async () => {
    setTriggered(true);
    setStatus('🔔 ALARM! Destination aa gaya');
    playAlarmSound();
    showAlarmNotification(alarm.triggerStation || alarm.destinationStation);

    if (watchIdRef.current != null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    wakeLockRef.current?.release().catch(() => {});

    if (workerRef.current) {
      workerRef.current.postMessage({ action: 'STOP' });
    }

    try {
      localStorage.removeItem(`metro-alarm:origin:${alarm._id}`);
      localStorage.removeItem(`metro-alarm:transition:${alarm._id}`);
    } catch (err) {
      console.error('Failed to clear cached coords:', err);
    }

    try {
      await fetch(`${API_BASE_URL}/api/alarms/${alarm._id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: 'triggered' }),
      });
    } catch (err) {
      console.error('Status update failed:', err);
    }
  }, [alarm, token]);

  // Auto-dismiss banner and unlock audio on ANY touch/click anywhere on screen
  useEffect(() => {
    if (audioUnlocked) return;

    const handleAnyInteraction = async () => {
      await ensureAudioUnlocked();
      setAudioUnlocked(true);
    };

    ['click', 'touchstart', 'pointerdown', 'keydown'].forEach((evt) => {
      window.addEventListener(evt, handleAnyInteraction, { once: true, passive: true });
    });

    return () => {
      ['click', 'touchstart', 'pointerdown', 'keydown'].forEach((evt) => {
        window.removeEventListener(evt, handleAnyInteraction);
      });
    };
  }, [audioUnlocked]);

  // Screen Wake Lock (while tab is in foreground)
  useEffect(() => {
    let released = false;

    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
        }
      } catch (err) {
        console.log('Wake lock note:', err.message);
      }
    };

    requestWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !released) {
        requestWakeLock();
        // Immediately sync now on tab wake/resume
        const currentNow = Date.now();
        setNow(currentNow);

        // Immediate check if target passed during background/suspension
        const etaMs = transitionSync
          ? transitionSync.end
          : alarm.expectedArrivalTime
          ? new Date(alarm.expectedArrivalTime).getTime()
          : null;

        if (fallbackMode && etaMs && currentNow >= etaMs && !triggered) {
          fireAlarm();
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      released = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      wakeLockRef.current?.release().catch(() => {});
    };
  }, [fallbackMode, transitionSync, alarm.expectedArrivalTime, triggered, fireAlarm]);

  // Web Worker Background Timer (Best-effort background ticker with Date.now() source of truth)
  useEffect(() => {
    let worker = null;
    try {
      worker = new Worker(new URL('../workers/timerWorker.js', import.meta.url), {
        type: 'module',
      });
      workerRef.current = worker;

      worker.onmessage = (e) => {
        const { type } = e.data || {};
        // Always use real Date.now()
        const currentNow = Date.now();
        setNow(currentNow);

        if (type === 'TRIGGER' && !triggered) {
          fireAlarm();
        }
      };

      const etaMs = transitionSync
        ? transitionSync.end
        : alarm.expectedArrivalTime
        ? new Date(alarm.expectedArrivalTime).getTime()
        : null;

      worker.postMessage({ action: 'START', targetTimeMs: etaMs });
    } catch (err) {
      console.log('Worker initialization note, fallback to setInterval:', err);
      const fallbackInterval = setInterval(() => setNow(Date.now()), 1000);
      return () => clearInterval(fallbackInterval);
    }

    return () => {
      if (worker) {
        worker.postMessage({ action: 'STOP' });
        worker.terminate();
        workerRef.current = null;
      }
    };
  }, [alarm.expectedArrivalTime, fireAlarm, transitionSync, triggered]);

  // Update target on worker whenever transitionSync changes
  useEffect(() => {
    if (workerRef.current && fallbackMode) {
      const etaMs = transitionSync
        ? transitionSync.end
        : alarm.expectedArrivalTime
        ? new Date(alarm.expectedArrivalTime).getTime()
        : null;

      workerRef.current.postMessage({ action: 'UPDATE_TARGET', targetTimeMs: etaMs });
    }
  }, [transitionSync, fallbackMode, alarm.expectedArrivalTime]);

  // Geolocation watcher
  useEffect(() => {
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, accuracy } = pos.coords;
        setPosition({ latitude, longitude, accuracy });
        setFailCount(0);
      },
      (error) => {
        console.log('GPS Error:', error.code, error.message);
        setFailCount((prev) => prev + 1);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
    return () => navigator.geolocation.clearWatch(watchIdRef.current);
  }, []);

  useEffect(() => {
    if (failCount >= 1) setFallbackMode(true);
  }, [failCount]);

  useEffect(() => {
    if (!fallbackMode && distance != null) {
      gpsWasActiveRef.current = true;
    }
  }, [fallbackMode, distance]);

  // Mid-journey transition from GPS to Time Fallback
  useEffect(() => {
    if (
      transitionSyncedRef.current ||
      !fallbackMode ||
      !gpsWasActiveRef.current ||
      distance == null ||
      !initialDistanceRef.current
    ) {
      return;
    }
    transitionSyncedRef.current = true;

    const t0 = now;
    const capturedProgress = Math.min(0.999, Math.max(0, 1 - distance / initialDistanceRef.current));
    const capturedRemainingMinutes = Math.max(
      0,
      (alarm.durationMinutes * distance) / initialDistanceRef.current
    );
    const end = t0 + capturedRemainingMinutes * 60000;
    const start = (t0 - capturedProgress * end) / (1 - capturedProgress);
    const syncObj = { start, end };

    setTransitionSync(syncObj);
    try {
      localStorage.setItem(`metro-alarm:transition:${alarm._id}`, JSON.stringify(syncObj));
    } catch (err) {
      console.error('Failed to cache transition sync:', err);
    }
  }, [fallbackMode, distance, now, alarm.durationMinutes, alarm._id]);

  // Seed baseline from true origin station cached in localStorage
  useEffect(() => {
    if (initialDistanceRef.current != null || !alarm?._id) return;
    try {
      const raw = localStorage.getItem(`metro-alarm:origin:${alarm._id}`);
      if (!raw) return;
      const origin = JSON.parse(raw);
      const target = alarm.triggerCoords || alarm.destinationCoords;
      if (origin?.lat != null && origin?.lng != null && target) {
        initialDistanceRef.current = getDistanceMeters(origin.lat, origin.lng, target.lat, target.lng);
      }
    } catch (err) {
      console.error('Failed to read cached origin coords:', err);
    }
  }, [alarm]);

  const modeSyncedRef = useRef(alarm.triggerMode === 'time-fallback');

  useEffect(() => {
    if (fallbackMode && !modeSyncedRef.current) {
      modeSyncedRef.current = true;
      fetch(`${API_BASE_URL}/api/alarms/${alarm._id}/mode`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ triggerMode: 'time-fallback' }),
      }).catch((err) => console.error('Mode sync failed:', err));
    }
  }, [fallbackMode, alarm._id, token]);

  // GPS Mode Trigger Logic
  useEffect(() => {
    if (!alarm || triggered) return;

    if (!fallbackMode && position) {
      const target = alarm.triggerCoords || alarm.destinationCoords;
      const targetName = alarm.triggerStation || alarm.destinationStation;
      const d = getDistanceMeters(
        position.latitude,
        position.longitude,
        target.lat,
        target.lng
      );
      if (initialDistanceRef.current == null) {
        initialDistanceRef.current = d;
      }
      setDistance(d);
      setStatus(`GPS mode — ${Math.round(d)}m from ${targetName}`);
      if (d <= alarm.triggerDistance) fireAlarm();
    }
  }, [position, fallbackMode, alarm, triggered, fireAlarm]);

  // Time-fallback Mode Trigger Logic
  useEffect(() => {
    if (!fallbackMode || !alarm || triggered) return;

    const etaMs = transitionSync
      ? transitionSync.end
      : alarm.expectedArrivalTime
      ? new Date(alarm.expectedArrivalTime).getTime()
      : null;

    if (!etaMs) return;

    const eta = new Date(etaMs);
    setStatus(`Time-fallback mode — ETA ${eta.toLocaleTimeString()}`);
    if (now >= etaMs) fireAlarm();
  }, [now, fallbackMode, alarm, triggered, transitionSync, fireAlarm]);

  const handleCancel = async () => {
    if (watchIdRef.current != null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    if (workerRef.current) {
      workerRef.current.postMessage({ action: 'STOP' });
    }
    try {
      localStorage.removeItem(`metro-alarm:origin:${alarm._id}`);
      localStorage.removeItem(`metro-alarm:transition:${alarm._id}`);
    } catch (err) {
      console.error('Failed to clear cached coords:', err);
    }
    try {
      await fetch(`${API_BASE_URL}/api/alarms/${alarm._id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: 'cancelled' }),
      });
    } catch (err) {
      console.error('Cancel failed:', err);
    }
    onCancel();
  };

  // Presentation-only derived values
  const targetName = alarm.triggerStation || alarm.destinationStation;

  let progress = 0;
  if (fallbackMode && alarm.startTime && (alarm.expectedArrivalTime || transitionSync)) {
    const start = transitionSync ? transitionSync.start : new Date(alarm.startTime).getTime();
    const end = transitionSync ? transitionSync.end : new Date(alarm.expectedArrivalTime).getTime();
    progress = end > start ? (now - start) / (end - start) : 0;
  } else if (!fallbackMode && distance != null) {
    const initial = initialDistanceRef.current || distance || 1;
    progress = 1 - distance / initial;
  }
  progress = Math.min(1, Math.max(0, progress));

  const gpsRemainingMinutes =
    !fallbackMode && distance != null && initialDistanceRef.current
      ? Math.max(0, (alarm.durationMinutes * distance) / initialDistanceRef.current)
      : null;

  const signal = signalQuality(position?.accuracy);
  const SignalIcon = signal.icon;

  if (triggered) {
    return (
      <Container size="sm" className="py-10 sm:py-16">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <Card className="p-8 text-center relative overflow-hidden">
            <div className="flex justify-center mb-6 relative">
              <span className="absolute w-24 h-24 rounded-full bg-danger/20 animate-pulse-ring" />
              <span className="absolute w-24 h-24 rounded-full bg-danger/20 animate-pulse-ring [animation-delay:0.5s]" />
              <motion.span
                initial={{ scale: 0.6 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 260, damping: 14 }}
                className="relative w-20 h-20 rounded-2xl bg-gradient-to-br from-danger to-time-from flex items-center justify-center shadow-lg"
              >
                <Bell className="w-9 h-9 text-white" />
              </motion.span>
            </div>
            <h2 className="font-display text-2xl font-semibold mb-1">You've arrived!</h2>
            <p className="text-muted text-sm mb-6">
              Time to get off at <strong className="text-text">{targetName}</strong>.
            </p>
            <Button onClick={onCancel} icon={RotateCcw} className="w-full" size="lg">
              Set New Alarm
            </Button>
          </Card>
        </motion.div>
      </Container>
    );
  }

  return (
    <Container size="sm" className="py-10 sm:py-16">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }}>
        <div className="mb-6 flex items-center justify-between">
          <div>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-full mb-2 ${
                fallbackMode
                  ? 'bg-time-from/10 text-time-from border border-time-from/25'
                  : 'bg-gps-from/10 text-gps-to border border-gps-from/25'
              }`}
            >
              {fallbackMode ? <Clock3 className="w-3 h-3" /> : <Radar className="w-3 h-3" />}
              {fallbackMode ? 'Time-fallback tracking' : 'Live GPS tracking'}
            </span>
            <h1 className="font-display text-2xl font-semibold tracking-tight">
              Heading to {targetName}
            </h1>
          </div>
          <motion.span
            animate={{ scale: [1, 1.15, 1] }}
            transition={{ repeat: Infinity, duration: 2 }}
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              fallbackMode ? 'bg-gradient-time shadow-glow-time' : 'bg-gradient-gps shadow-glow'
            }`}
          >
            <TrainFront className="w-5 h-5 text-white" />
          </motion.span>
        </div>

        {!audioUnlocked && (
          <div
            onClick={async () => {
              await ensureAudioUnlocked();
              setAudioUnlocked(true);
            }}
            className="mb-4 p-3 bg-time-from/10 border border-time-from/30 rounded-xl flex items-center justify-between cursor-pointer hover:bg-time-from/15 transition-colors"
          >
            <span className="flex items-center gap-2 text-xs text-time-from font-medium">
              <Volume2 className="w-4 h-4 shrink-0 animate-pulse" />
              Tap anywhere to ensure alarm audio is enabled
            </span>
            <span className="text-[11px] font-mono text-muted underline">Enable</span>
          </div>
        )}

        <Card className="p-6 mb-4">
          <MetroLine progress={progress} mode={fallbackMode ? 'time' : 'gps'} />

          <div className="grid grid-cols-2 gap-3 mt-2">
            <Stat label="Destination" value={targetName} icon={MapPin} />
            <Stat
              label={fallbackMode ? 'ETA' : 'Distance'}
              value={
                fallbackMode
                  ? new Date(
                      transitionSync ? transitionSync.end : alarm.expectedArrivalTime
                    ).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : distance != null
                  ? `${Math.round(distance)} m${
                      gpsRemainingMinutes != null ? ` · ~${Math.round(gpsRemainingMinutes)} min` : ''
                    }`
                  : '—'
              }
              icon={fallbackMode ? Clock3 : Radar}
            />
            <Stat
              label="GPS accuracy"
              value={position ? `${Math.round(position.accuracy)} m` : '—'}
              icon={SignalIcon}
              valueClass={signal.color}
            />
            <Stat label="Signal" value={signal.label} icon={SignalIcon} valueClass={signal.color} />
          </div>
        </Card>

        <Card className="p-4 mb-6">
          <p className="text-xs text-faint font-mono truncate">{status}</p>
        </Card>

        <Button variant="ghost" onClick={handleCancel} icon={X} className="w-full">
          Cancel Alarm
        </Button>
      </motion.div>
    </Container>
  );
}

function Stat({ label, value, icon: Icon, valueClass = 'text-text' }) {
  return (
    <div className="bg-surface-2 border border-border rounded-xl px-4 py-3">
      <p className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-faint mb-1">
        <Icon className="w-3 h-3" /> {label}
      </p>
      <p className={`text-sm font-medium font-mono truncate ${valueClass}`}>{value}</p>
    </div>
  );
}

export default GpsTest;