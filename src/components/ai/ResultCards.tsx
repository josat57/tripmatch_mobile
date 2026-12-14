import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts } from '../../theme';
import type { BuddyResult, TripResult } from './types';

const fmtDate = (d?: string) =>
  d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null;

/** A real trip the curator found — tap to open it. */
export function TripResultCard({ trip }: { trip: TripResult }) {
  const start = fmtDate(trip.startDate);
  const end = fmtDate(trip.endDate);
  const meta = [
    trip.location,
    start ? (end && end !== start ? `${start} – ${end}` : start) : null,
    trip.budget?.amount != null ? `${trip.budget.currency ?? ''} ${trip.budget.amount.toLocaleString()}`.trim() : null,
  ].filter(Boolean).join(' · ');

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={() => router.push({ pathname: '/trips/[id]', params: { id: trip.id } })}
      accessibilityRole="button"
      accessibilityLabel={`Open trip ${trip.title}`}
    >
      <View style={styles.iconBox}>
        <Ionicons name="airplane-outline" size={16} color={Colors.primaryDark} />
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>{trip.title}</Text>
        {!!meta && <Text style={styles.meta} numberOfLines={1}>{meta}</Text>}
        {(trip.category || trip.participants != null) && (
          <Text style={styles.sub} numberOfLines={1}>
            {[trip.category, trip.participants != null ? `${trip.participants} going` : null].filter(Boolean).join(' · ')}
          </Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={16} color={Colors.textLight} />
    </TouchableOpacity>
  );
}

/** A compatible traveller the curator surfaced. */
export function BuddyResultCard({ buddy }: { buddy: BuddyResult }) {
  return (
    <View style={styles.card}>
      <View style={[styles.iconBox, styles.avatar]}>
        <Text style={styles.initial}>{buddy.name?.[0]?.toUpperCase() ?? '?'}</Text>
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>{buddy.name}</Text>
        {!!buddy.matchReasons?.length && (
          <Text style={styles.meta} numberOfLines={2}>{buddy.matchReasons.slice(0, 2).join(' · ')}</Text>
        )}
      </View>
      {buddy.compatibilityScore != null && (
        <View style={styles.score}>
          <Text style={styles.scoreText}>{Math.round(buddy.compatibilityScore)}%</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 10,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: Colors.mist,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: { borderRadius: 16, backgroundColor: Colors.primaryLight },
  initial: { fontSize: 14, fontFamily: Fonts.bodyBold, color: Colors.earth },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontFamily: Fonts.bodySemiBold, color: Colors.textDark },
  meta: { fontSize: 12, fontFamily: Fonts.body, color: Colors.textMuted },
  sub: { fontSize: 11, fontFamily: Fonts.body, color: Colors.textLight },
  score: { backgroundColor: Colors.mist, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  scoreText: { fontSize: 12, fontFamily: Fonts.bodyBold, color: Colors.forest },
});
