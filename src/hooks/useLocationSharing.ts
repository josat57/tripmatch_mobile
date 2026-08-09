import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import * as Location from 'expo-location';
import { LocationShares, type LocationShare } from '../api/api';
import { connectSocket, getSocket } from '../lib/socket';

/**
 * Live location sharing — the producer side.
 *
 * Foreground only, deliberately. Background location requires
 * ACCESS_BACKGROUND_LOCATION plus a Play Console declaration and demo video,
 * and iOS "Always" authorisation with App Store justification. Both are
 * frequently rejected. "Shares while the app is open" needs neither, and covers
 * the real cases: meeting up, checking in, arriving somewhere.
 *
 * The watcher is therefore torn down when the app backgrounds, and resumed on
 * return — matching what the permission actually grants rather than appearing
 * to track continuously and silently stopping.
 */

/** Metres of movement before a new fix is delivered. */
const DISTANCE_INTERVAL_M = 30;

/** Floor between fixes. The server's budget is 40/min; this stays well under. */
const TIME_INTERVAL_MS = 5_000;

export interface UseLocationSharing {
  activeShare: LocationShare | null;
  isSharing: boolean;
  isStarting: boolean;
  error: string | null;
  /** Seconds until the share expires, or null when not sharing. */
  secondsRemaining: number | null;
  startSharing: (params: {
    tripId: string;
    viewerIds: string[];
    durationMinutes: number;
    precision?: 'exact' | 'approx';
  }) => Promise<LocationShare | null>;
  stopSharing: () => Promise<void>;
  refresh: () => Promise<void>;
}

export function useLocationSharing(): UseLocationSharing {
  const [activeShare, setActiveShare] = useState<LocationShare | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState<number | null>(null);

  const watcher = useRef<Location.LocationSubscription | null>(null);
  const shareRef = useRef<LocationShare | null>(null);

  shareRef.current = activeShare;

  const stopWatcher = useCallback(() => {
    watcher.current?.remove();
    watcher.current = null;
  }, []);

  /** Begin streaming fixes for the current share. Safe to call repeatedly. */
  const startWatcher = useCallback(async () => {
    if (watcher.current || !shareRef.current) return;

    const { status } = await Location.getForegroundPermissionsAsync();
    if (status !== Location.PermissionStatus.GRANTED) return;

    const socket = await connectSocket();
    if (!socket) return;

    watcher.current = await Location.watchPositionAsync(
      {
        // Balanced, not BestForNavigation: the extra precision is not worth the
        // battery cost for showing someone roughly where a friend is.
        accuracy: Location.Accuracy.Balanced,
        distanceInterval: DISTANCE_INTERVAL_M,
        timeInterval: TIME_INTERVAL_MS,
      },
      (position) => {
        const share = shareRef.current;
        if (!share) return;

        getSocket()?.emit('location:update', {
          shareId: share._id,
          lng: position.coords.longitude,
          lat: position.coords.latitude,
          accuracy: position.coords.accuracy ?? undefined,
        });
      },
    );
  }, []);

  /** Pick up a share that outlived the app process (restart, crash, reload). */
  const refresh = useCallback(async () => {
    try {
      const shares = await LocationShares.mine();
      const live = shares.find((s) => s.status === 'active' && new Date(s.expiresAt) > new Date());
      setActiveShare(live ?? null);
    } catch {
      // Non-fatal: the user can start a new share.
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Drive the watcher from whether there is a live share.
  useEffect(() => {
    if (activeShare) {
      startWatcher();
    } else {
      stopWatcher();
    }
    return stopWatcher;
  }, [activeShare, startWatcher, stopWatcher]);

  // Foreground-only: tear the watcher down when the app leaves the foreground,
  // and resume on return.
  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state === 'active') {
        if (shareRef.current) startWatcher();
      } else {
        stopWatcher();
      }
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [startWatcher, stopWatcher]);

  // Countdown, and self-stop at expiry so the UI never claims to be sharing
  // after the server has stopped accepting updates.
  useEffect(() => {
    if (!activeShare) {
      setSecondsRemaining(null);
      return;
    }

    const tick = () => {
      const remaining = Math.floor((new Date(activeShare.expiresAt).getTime() - Date.now()) / 1000);
      if (remaining <= 0) {
        setSecondsRemaining(0);
        setActiveShare(null);
        stopWatcher();
        return;
      }
      setSecondsRemaining(remaining);
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [activeShare, stopWatcher]);

  const startSharing = useCallback<UseLocationSharing['startSharing']>(
    async (params) => {
      setError(null);

      if (!params.viewerIds.length) {
        setError('Choose at least one person to share with.');
        return null;
      }

      setIsStarting(true);
      try {
        // Ask only for foreground access — requesting "always" here is what
        // triggers the store review burden we are avoiding.
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== Location.PermissionStatus.GRANTED) {
          setError('Location permission is needed to share where you are.');
          return null;
        }

        const share = await LocationShares.start({ precision: 'exact', ...params });
        setActiveShare(share);

        // Send one fix immediately so viewers see something before the first
        // movement threshold is crossed.
        const first = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const socket = await connectSocket();
        socket?.emit('location:update', {
          shareId: share._id,
          lng: first.coords.longitude,
          lat: first.coords.latitude,
          accuracy: first.coords.accuracy ?? undefined,
        });

        return share;
      } catch (e: any) {
        setError(e?.response?.data?.message ?? 'Could not start sharing your location.');
        return null;
      } finally {
        setIsStarting(false);
      }
    },
    [],
  );

  const stopSharing = useCallback(async () => {
    const share = shareRef.current;
    // Stop emitting first, so nothing is sent between the request and its reply.
    stopWatcher();
    setActiveShare(null);

    if (!share) return;
    try {
      await LocationShares.stop(share._id);
    } catch {
      // The share still expires on its own, and the server ejects viewers when
      // it does — so a failed stop degrades to "ends sooner or later", not
      // "keeps broadcasting".
      setError('We could not confirm the stop with the server. It will expire shortly.');
    }
  }, [stopWatcher]);

  return {
    activeShare,
    isSharing: Boolean(activeShare),
    isStarting,
    error,
    secondsRemaining,
    startSharing,
    stopSharing,
    refresh,
  };
}

export default useLocationSharing;
