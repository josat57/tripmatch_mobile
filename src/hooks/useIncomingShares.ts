import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { LocationShares, type LocationShare, type LocationSharePosition } from '../api/api';
import { connectSocket, getSocket } from '../lib/socket';

/**
 * Live location sharing — the viewer side.
 *
 * Loads the shares other people have chosen to show you, subscribes to each
 * one's room, and tracks incoming positions.
 *
 * Positions expire: the server caches them for 90s, so a device that goes quiet
 * stops reporting rather than leaving a stale pin implying someone is somewhere
 * they left hours ago. `isStale` surfaces that instead of hiding it.
 */

/** Matches the server's Redis TTL for a cached position. */
const POSITION_TTL_MS = 90_000;

export interface LiveShare extends LocationShare {
  position: LocationSharePosition | null;
  /** True when the last fix is older than the server would still serve. */
  isStale: boolean;
}

const withStaleness = (share: LocationShare, position: LocationSharePosition | null): LiveShare => ({
  ...share,
  position,
  isStale: !position || Date.now() - position.at > POSITION_TTL_MS,
});

export function useIncomingShares(tripId?: string) {
  const [shares, setShares] = useState<LiveShare[]>([]);
  const [loading, setLoading] = useState(true);
  const joined = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      const incoming = await LocationShares.incoming();
      const scoped = tripId
        ? incoming.filter((s) => (typeof s.trip === 'string' ? s.trip : s.trip?._id) === tripId)
        : incoming;
      setShares(scoped.map((s) => withStaleness(s, s.position ?? null)));
    } catch {
      setShares([]);
    } finally {
      setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    load();
  }, [load]);

  // Subscribe to each share's room. The server re-checks authorization on join
  // and on every broadcast, so this cannot be used to watch a share you are not
  // on the allowlist for.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const socket = await connectSocket();
      if (!socket || cancelled) return;

      const wanted = new Set(shares.map((s) => s._id));

      for (const id of wanted) {
        if (!joined.current.has(id)) {
          socket.emit('location:join', id);
          joined.current.add(id);
        }
      }

      // Leave rooms for shares that have ended or scrolled out of scope.
      for (const id of [...joined.current]) {
        if (!wanted.has(id)) {
          socket.emit('location:leave', id);
          joined.current.delete(id);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [shares]);

  // Apply incoming positions.
  useEffect(() => {
    let socket = getSocket();

    const onMoved = (payload: LocationSharePosition & { shareId: string }) => {
      setShares((prev) =>
        prev.map((s) =>
          s._id === payload.shareId
            ? withStaleness(s, {
                lng: payload.lng,
                lat: payload.lat,
                accuracy: payload.accuracy ?? null,
                at: payload.at ?? Date.now(),
              })
            : s,
        ),
      );
    };

    // The owner stopped, or access was withdrawn — drop it from the list rather
    // than leaving a frozen last-known position on screen.
    const onRevoked = ({ room }: { room?: string }) => {
      const id = room?.replace('locshare:', '');
      if (!id) return;
      joined.current.delete(id);
      setShares((prev) => prev.filter((s) => s._id !== id));
    };

    const attach = async () => {
      socket = (await connectSocket()) ?? null;
      socket?.on('location:moved', onMoved);
      socket?.on('room:revoked', onRevoked);
    };
    attach();

    return () => {
      socket?.off('location:moved', onMoved);
      socket?.off('room:revoked', onRevoked);
    };
  }, []);

  // Re-evaluate staleness on a timer so a pin visibly ages rather than looking
  // permanently current.
  useEffect(() => {
    const timer = setInterval(() => {
      setShares((prev) => {
        const next = prev.map((s) => withStaleness(s, s.position));
        return next.some((s, i) => s.isStale !== prev[i].isStale) ? next : prev;
      });
    }, 15_000);
    return () => clearInterval(timer);
  }, []);

  // Refresh on return to foreground — shares may have expired while away.
  useEffect(() => {
    const onChange = (state: AppStateStatus) => {
      if (state === 'active') load();
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [load]);

  return { shares, loading, refresh: load };
}

export default useIncomingShares;
