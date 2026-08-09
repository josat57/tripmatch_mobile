import { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking, Platform, Image } from 'react-native';
import * as Location from 'expo-location';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts } from '../theme';
import type { LiveShare } from '../hooks/useIncomingShares';
import type { LocationShareViewer } from '../api/api';

/**
 * People currently sharing their location with you on this trip.
 *
 * There is no embedded map: react-native-maps needs a Google Maps API key and a
 * fresh native build on Android, so this hands off to the device's own map app
 * instead. That works in the current build, and the maps app is better at
 * navigation anyway.
 */

const displayName = (person: LocationShareViewer | string | undefined) => {
  if (!person || typeof person === 'string') return 'Traveller';
  return [person.firstName, person.lastName].filter(Boolean).join(' ') || 'Traveller';
};

const avatarOf = (person: LocationShareViewer | string | undefined) =>
  !person || typeof person === 'string' ? undefined : person.profileImage;

/** Great-circle distance, for a rough "how far away" readout. */
const distanceKm = (
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
) => {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat));
  return 2 * R * Math.asin(Math.sqrt(h));
};

const formatDistance = (km: number) =>
  km < 1 ? `${Math.round(km * 1000)} m away` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km away`;

const formatAge = (at: number) => {
  const seconds = Math.floor((Date.now() - at) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)}h ago`;
};

const openInMaps = (lat: number, lng: number, label: string) => {
  const url = Platform.select({
    ios: `maps://?ll=${lat},${lng}&q=${encodeURIComponent(label)}`,
    android: `geo:${lat},${lng}?q=${lat},${lng}(${encodeURIComponent(label)})`,
    default: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
  });
  Linking.openURL(url).catch(() =>
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`),
  );
};

export default function LiveLocationList({ shares }: { shares: LiveShare[] }) {
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);

  // Only read our own position if permission was already granted — viewing
  // someone else's location is not a reason to prompt for yours.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { status } = await Location.getForegroundPermissionsAsync();
      if (status !== Location.PermissionStatus.GRANTED) return;
      try {
        const pos = await Location.getLastKnownPositionAsync();
        if (pos && !cancelled) {
          setMe({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        }
      } catch {
        // Distance is a nicety; absence is fine.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!shares.length) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.heading}>Sharing with you</Text>

      {shares.map((share) => {
        const name = displayName(share.user);
        const avatar = avatarOf(share.user);
        const position = share.position;

        return (
          <View key={share._id} style={styles.row}>
            <View style={styles.avatarWrap}>
              {avatar ? (
                <Image source={{ uri: avatar }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Text style={styles.avatarInitial}>{name.charAt(0).toUpperCase()}</Text>
                </View>
              )}
              <View style={[styles.dot, share.isStale ? styles.dotStale : styles.dotLive]} />
            </View>

            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={1}>
                {name}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {!position
                  ? 'Waiting for a location…'
                  : share.isStale
                    ? `Last seen ${formatAge(position.at)}`
                    : [
                        me ? formatDistance(distanceKm(me, position)) : 'Live now',
                        share.precision === 'approx' ? 'approximate' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
              </Text>
            </View>

            {position && (
              <TouchableOpacity
                style={styles.mapBtn}
                onPress={() => openInMaps(position.lat, position.lng, name)}
                accessibilityRole="button"
                accessibilityLabel={`Open ${name}'s location in Maps`}
              >
                <Ionicons name="map-outline" size={18} color={Colors.primaryDark} />
              </TouchableOpacity>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 20,
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  heading: {
    fontFamily: Fonts.bodySemiBold,
    fontSize: 11,
    letterSpacing: 1.1,
    color: Colors.textMuted,
    marginTop: 6,
    marginBottom: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 12 },
  avatarWrap: { width: 40, height: 40 },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: { backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontFamily: Fonts.bodyBold, color: Colors.white, fontSize: 16 },
  dot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: Colors.bgCard,
  },
  dotLive: { backgroundColor: Colors.primary },
  dotStale: { backgroundColor: Colors.textLight },
  info: { flex: 1 },
  name: { fontFamily: Fonts.bodySemiBold, fontSize: 15, color: Colors.textDark },
  meta: { fontFamily: Fonts.body, fontSize: 12.5, color: Colors.textMuted, marginTop: 1 },
  mapBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4FAEC',
    borderWidth: 1,
    borderColor: Colors.primary,
  },
});
