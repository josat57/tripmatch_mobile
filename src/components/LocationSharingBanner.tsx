import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts } from '../theme';

/**
 * Always-visible reminder that location sharing is on.
 *
 * This is a safety control, not decoration. The failure mode this feature has
 * to avoid is someone forgetting they are broadcasting, so the banner states
 * plainly who can see them, how long is left, and offers a one-tap stop that is
 * never more than a tap away.
 */

export interface LocationSharingBannerProps {
  viewerCount: number;
  secondsRemaining: number | null;
  onStop: () => void;
  onPress?: () => void;
}

const formatRemaining = (seconds: number | null) => {
  if (seconds === null) return '';
  if (seconds <= 0) return 'ending now';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m left`;
  if (minutes > 0) return `${minutes}m left`;
  return `${seconds}s left`;
};

export default function LocationSharingBanner({
  viewerCount,
  secondsRemaining,
  onStop,
  onPress,
}: LocationSharingBannerProps) {
  const who = viewerCount === 1 ? '1 person' : `${viewerCount} people`;

  return (
    <TouchableOpacity
      style={styles.container}
      onPress={onPress}
      activeOpacity={onPress ? 0.85 : 1}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`Sharing your location with ${who}, ${formatRemaining(secondsRemaining)}`}
    >
      <View style={styles.pulse}>
        <Ionicons name="navigate" size={15} color={Colors.white} />
      </View>

      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          Sharing your location with {who}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {formatRemaining(secondsRemaining)} · only while the app is open
        </Text>
      </View>

      <TouchableOpacity
        style={styles.stop}
        onPress={onStop}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Stop sharing location"
      >
        <Text style={styles.stopText}>Stop</Text>
      </TouchableOpacity>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.earth,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginHorizontal: 16,
    marginBottom: 12,
    gap: 10,
  },
  pulse: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1 },
  title: { fontFamily: Fonts.bodySemiBold, fontSize: 13.5, color: Colors.white },
  meta: { fontFamily: Fonts.body, fontSize: 11.5, color: 'rgba(255,255,255,0.75)', marginTop: 1 },
  stop: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  stopText: { fontFamily: Fonts.bodyBold, fontSize: 13, color: Colors.white },
});
