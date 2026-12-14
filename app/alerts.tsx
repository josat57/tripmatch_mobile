import { useCallback, useEffect, useState } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, RefreshControl,
} from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AI } from '../src/api/api';
import { Colors, Fonts } from '../src/theme';
import type { SavedIntent } from '../src/components/ai/types';

// Human summary of an alert's search criteria.
function describe(f: SavedIntent['filters']) {
  const date = (d?: string) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null);
  const budget = f.minBudget != null || f.maxBudget != null
    ? `Budget ${f.minBudget ?? 0}–${f.maxBudget ?? '∞'}`
    : null;
  const dates = f.startDate || f.endDate ? [date(f.startDate), date(f.endDate)].filter(Boolean).join(' – ') : null;
  return [f.location || f.query, f.category, budget, dates].filter(Boolean).join(' · ') || 'Any trip';
}

/**
 * Trip alerts: saved searches the curator watches ("notify me when a matching
 * trip is posted"). Alerts are created by confirming the curator's card.
 */
export default function AlertsScreen() {
  const [intents, setIntents] = useState<SavedIntent[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setIntents(await AI.listIntents());
    } catch {
      Alert.alert('Could not load alerts', 'Please pull to refresh.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const remove = (intent: SavedIntent) => {
    Alert.alert('Remove this alert?', intent.label, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setRemoving(intent._id);
          try {
            await AI.deleteIntent(intent._id);
            setIntents((prev) => prev.filter((i) => i._id !== intent._id));
          } catch {
            Alert.alert('Could not remove the alert', 'Please try again.');
          } finally {
            setRemoving(null);
          }
        },
      },
    ]);
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Trip Alerts', headerShown: true }} />
      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={Colors.primary} /></View>
      ) : (
        <FlatList
          style={styles.container}
          contentContainerStyle={intents.length ? styles.list : styles.emptyWrap}
          data={intents}
          keyExtractor={(i) => i._id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          ListEmptyComponent={(
            <View style={styles.empty}>
              <Ionicons name="notifications-outline" size={40} color={Colors.textLight} />
              <Text style={styles.emptyTitle}>No trip alerts yet</Text>
              <Text style={styles.emptyText}>
                Ask the curator to &quot;notify me&quot; about a destination and we&apos;ll tell you when a matching trip is posted.
              </Text>
              <TouchableOpacity style={styles.cta} onPress={() => router.push('/ai-planner')}>
                <Ionicons name="sparkles-outline" size={14} color={Colors.white} />
                <Text style={styles.ctaText}>Open the curator</Text>
              </TouchableOpacity>
            </View>
          )}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardIcon}>
                <Ionicons name="notifications" size={16} color={Colors.primaryDark} />
              </View>
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle} numberOfLines={1}>{item.label}</Text>
                <Text style={styles.cardMeta} numberOfLines={2}>{describe(item.filters)}</Text>
                <Text style={styles.cardSub}>
                  {item.matchCount > 0 ? `${item.matchCount} match${item.matchCount === 1 ? '' : 'es'} so far` : 'Watching for new trips'}
                  {item.active ? '' : ' · paused'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => remove(item)}
                disabled={removing === item._id}
                accessibilityLabel={`Remove alert ${item.label}`}
                style={styles.removeBtn}
              >
                {removing === item._id
                  ? <ActivityIndicator size="small" color={Colors.textMuted} />
                  : <Ionicons name="trash-outline" size={18} color={Colors.textMuted} />}
              </TouchableOpacity>
            </View>
          )}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.mist },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Colors.mist },
  list: { padding: 16, gap: 10 },
  emptyWrap: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  empty: { alignItems: 'center', gap: 8 },
  emptyTitle: { fontSize: 18, fontFamily: Fonts.heading, color: Colors.textDark, marginTop: 4 },
  emptyText: { fontSize: 13, fontFamily: Fonts.body, color: Colors.textMuted, textAlign: 'center', lineHeight: 19 },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.earth,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 8,
  },
  ctaText: { fontSize: 13, fontFamily: Fonts.bodyBold, color: Colors.white },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
  },
  cardIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Colors.mist,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { flex: 1, gap: 2 },
  cardTitle: { fontSize: 14, fontFamily: Fonts.bodySemiBold, color: Colors.textDark },
  cardMeta: { fontSize: 12, fontFamily: Fonts.body, color: Colors.textMuted },
  cardSub: { fontSize: 11, fontFamily: Fonts.body, color: Colors.textLight },
  removeBtn: { padding: 6 },
});
