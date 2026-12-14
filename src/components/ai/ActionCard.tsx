import { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AI } from '../../api/api';
import { Colors, Fonts } from '../../theme';
import type { ActionCard as ActionCardType, CardType } from './types';

type IconName = keyof typeof Ionicons.glyphMap;

const ICON: Record<CardType, IconName> = {
  create_trip: 'add-circle-outline',
  join_trip: 'person-add-outline',
  buddy_request: 'person-add-outline',
  save_trip: 'bookmark-outline',
  invite_to_trip: 'mail-outline',
  save_search_intent: 'notifications-outline',
  upgrade: 'star-outline',
};

const SUCCESS_LABEL: Record<CardType, string> = {
  create_trip: 'Trip created',
  join_trip: 'Request sent',
  buddy_request: 'Request sent',
  save_trip: 'Saved',
  invite_to_trip: 'Invite sent',
  save_search_intent: 'Alert set',
  upgrade: 'Upgraded',
};

type State = 'idle' | 'loading' | 'done' | 'error';

/**
 * A curator "action card": the AI proposes, the user confirms. Confirm calls
 * the real REST endpoint the card points at, so all validation stays server-side.
 * Gated cards route into the matching flow instead (KYC → /kyc, upgrade → Pro).
 */
export default function ActionCard({ card }: { card: ActionCardType }) {
  const [state, setState] = useState<State>('idle');
  const [error, setError] = useState<string | null>(null);
  const done = state === 'done';

  const confirm = async () => {
    setState('loading');
    setError(null);
    try {
      await AI.executeCard(card);
      setState('done');
    } catch (e) {
      const err = e as { response?: { data?: { message?: string } }; message?: string };
      setError(err.response?.data?.message || err.message || 'Something went wrong. Please try again.');
      setState('error');
    }
  };

  // Gate: identity verification first (create/join trips).
  if (card.requiresKyc) {
    return (
      <View style={styles.card}>
        <CardTitle icon={ICON[card.type]} label={card.label} />
        <View style={styles.noteRow}>
          <Ionicons name="shield-checkmark-outline" size={14} color={Colors.warning} />
          <Text style={[styles.note, { color: Colors.warning }]}>
            Verify your identity to continue — it only takes a minute.
          </Text>
        </View>
        <PrimaryButton label="Verify identity" icon="arrow-forward" onPress={() => router.push('/kyc')} />
      </View>
    );
  }

  // Upgrade: provider-specific checkout lives on the Pro screen.
  if (card.type === 'upgrade') {
    return (
      <View style={styles.card}>
        <CardTitle icon={ICON.upgrade} label={card.label} />
        {!!card.features?.length && (
          <Text style={styles.note} numberOfLines={2}>{card.features.join(' · ')}</Text>
        )}
        <PrimaryButton label="See Pro" icon="arrow-forward" onPress={() => router.push('/profile/pro-subscription')} />
      </View>
    );
  }

  return (
    <View style={[styles.card, done && styles.cardDone]}>
      <View style={styles.row}>
        <CardTitle icon={ICON[card.type]} label={card.label} done={done} />
        {done ? (
          <View style={styles.doneBadge}>
            <Ionicons name="checkmark" size={14} color={Colors.forest} />
            <Text style={styles.doneText}>{SUCCESS_LABEL[card.type]}</Text>
          </View>
        ) : (
          <TouchableOpacity
            style={[styles.confirmBtn, state === 'loading' && styles.disabled]}
            onPress={confirm}
            disabled={state === 'loading'}
            accessibilityRole="button"
            accessibilityLabel={`Confirm: ${card.label}`}
          >
            {state === 'loading'
              ? <ActivityIndicator size="small" color={Colors.white} />
              : <Text style={styles.confirmText}>Confirm</Text>}
          </TouchableOpacity>
        )}
      </View>

      {card.type === 'create_trip' && card.priorityRankingAvailable === false && !done && (
        <Text style={styles.tip}>Tip: Pro trips rank first for compatible travellers.</Text>
      )}

      {state === 'error' && !!error && (
        <View style={styles.noteRow}>
          <Ionicons name="alert-circle-outline" size={14} color={Colors.error} />
          <Text style={[styles.note, { color: Colors.error }]}>{error}</Text>
        </View>
      )}
    </View>
  );
}

function CardTitle({ icon, label, done }: { icon: IconName; label: string; done?: boolean }) {
  return (
    <View style={styles.titleRow}>
      <Ionicons name={icon} size={16} color={done ? Colors.forest : Colors.textMuted} />
      <Text style={styles.title} numberOfLines={2}>{label}</Text>
    </View>
  );
}

function PrimaryButton({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.linkBtn} onPress={onPress} accessibilityRole="button">
      <Text style={styles.confirmText}>{label}</Text>
      <Ionicons name={icon} size={12} color={Colors.white} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    gap: 8,
  },
  cardDone: { borderColor: Colors.forest, backgroundColor: '#F0FAF4' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  title: { fontSize: 14, fontFamily: Fonts.bodySemiBold, color: Colors.textDark, flexShrink: 1 },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  note: { fontSize: 12, fontFamily: Fonts.body, color: Colors.textMuted, flexShrink: 1, lineHeight: 17 },
  tip: { fontSize: 11, fontFamily: Fonts.body, color: Colors.textLight },
  confirmBtn: {
    backgroundColor: Colors.earth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minWidth: 76,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.earth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  confirmText: { fontSize: 12, fontFamily: Fonts.bodyBold, color: Colors.white },
  disabled: { opacity: 0.6 },
  doneBadge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  doneText: { fontSize: 12, fontFamily: Fonts.bodyBold, color: Colors.forest },
});
