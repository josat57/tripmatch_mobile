import { useEffect, useMemo, useState } from 'react';
import {
  View, Modal, ScrollView, TouchableOpacity, Text, StyleSheet,
  ActivityIndicator, Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts } from '../theme';
import type { LocationShareViewer } from '../api/api';

/**
 * Choose who sees your location, and for how long.
 *
 * The list is opt-in per person: nobody is preselected, and there is no
 * "share with everyone" shortcut. Trip membership is not consent — the whole
 * point of this feature is that it is narrower than the trip.
 */

const DURATIONS = [
  { label: '1 hour', minutes: 60 },
  { label: '4 hours', minutes: 240 },
  { label: '8 hours', minutes: 480 },
  { label: '24 hours', minutes: 1440 },
];

export interface LocationShareSheetProps {
  visible: boolean;
  onClose: () => void;
  /** Accepted trip members, excluding the current user. */
  candidates: LocationShareViewer[];
  loadingCandidates?: boolean;
  isStarting?: boolean;
  error?: string | null;
  onConfirm: (params: {
    viewerIds: string[];
    durationMinutes: number;
    precision: 'exact' | 'approx';
  }) => void;
}

const displayName = (person: LocationShareViewer) =>
  [person.firstName, person.lastName].filter(Boolean).join(' ') || 'Traveller';

export default function LocationShareSheet({
  visible,
  onClose,
  candidates,
  loadingCandidates = false,
  isStarting = false,
  error = null,
  onConfirm,
}: LocationShareSheetProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [minutes, setMinutes] = useState(60);
  const [precision, setPrecision] = useState<'exact' | 'approx'>('exact');

  // Never carry a previous selection into a new share.
  useEffect(() => {
    if (visible) {
      setSelected([]);
      setMinutes(60);
      setPrecision('exact');
    }
  }, [visible]);

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));

  const canConfirm = selected.length > 0 && !isStarting;

  const summary = useMemo(() => {
    if (!selected.length) return 'No one selected yet';
    const who = selected.length === 1 ? '1 person' : `${selected.length} people`;
    const label = DURATIONS.find((d) => d.minutes === minutes)?.label ?? `${minutes} min`;
    return `${who} · ${label}`;
  }, [selected, minutes]);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Share your location</Text>
              <Text style={styles.subtitle}>{summary}</Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={Colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} keyboardShouldPersistTaps="handled">
            <Text style={styles.sectionLabel}>WHO CAN SEE IT</Text>

            {loadingCandidates ? (
              <ActivityIndicator color={Colors.primary} style={{ marginVertical: 24 }} />
            ) : candidates.length === 0 ? (
              <Text style={styles.empty}>
                No one else has joined this trip yet, so there is nobody to share with.
              </Text>
            ) : (
              candidates.map((person) => {
                const isOn = selected.includes(person._id);
                return (
                  <TouchableOpacity
                    key={person._id}
                    style={[styles.person, isOn && styles.personOn]}
                    onPress={() => toggle(person._id)}
                    activeOpacity={0.7}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isOn }}
                    accessibilityLabel={displayName(person)}
                  >
                    {person.profileImage ? (
                      <Image source={{ uri: person.profileImage }} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, styles.avatarFallback]}>
                        <Text style={styles.avatarInitial}>
                          {displayName(person).charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <Text style={styles.personName} numberOfLines={1}>
                      {displayName(person)}
                    </Text>
                    <View style={[styles.checkbox, isOn && styles.checkboxOn]}>
                      {isOn && <Ionicons name="checkmark" size={15} color={Colors.white} />}
                    </View>
                  </TouchableOpacity>
                );
              })
            )}

            <Text style={styles.sectionLabel}>FOR HOW LONG</Text>
            <View style={styles.chips}>
              {DURATIONS.map((d) => (
                <TouchableOpacity
                  key={d.minutes}
                  style={[styles.chip, minutes === d.minutes && styles.chipOn]}
                  onPress={() => setMinutes(d.minutes)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.chipText, minutes === d.minutes && styles.chipTextOn]}>
                    {d.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.hint}>
              Sharing stops automatically when the time is up. You can stop sooner at any point.
            </Text>

            <Text style={styles.sectionLabel}>HOW PRECISE</Text>
            <View style={styles.chips}>
              <TouchableOpacity
                style={[styles.chip, precision === 'exact' && styles.chipOn]}
                onPress={() => setPrecision('exact')}
                activeOpacity={0.7}
              >
                <Text style={[styles.chipText, precision === 'exact' && styles.chipTextOn]}>
                  Exact
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.chip, precision === 'approx' && styles.chipOn]}
                onPress={() => setPrecision('approx')}
                activeOpacity={0.7}
              >
                <Text style={[styles.chipText, precision === 'approx' && styles.chipTextOn]}>
                  Approximate
                </Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.hint}>
              {precision === 'exact'
                ? 'Shows exactly where you are — best for meeting up.'
                : 'Shows the neighbourhood you are in, not your exact spot.'}
            </Text>

            {error ? <Text style={styles.error}>{error}</Text> : null}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity
              style={[styles.confirm, !canConfirm && styles.confirmDisabled]}
              onPress={() => onConfirm({ viewerIds: selected, durationMinutes: minutes, precision })}
              disabled={!canConfirm}
              activeOpacity={0.85}
            >
              {isStarting ? (
                <ActivityIndicator color={Colors.white} />
              ) : (
                <>
                  <Ionicons name="navigate" size={18} color={Colors.white} />
                  <Text style={styles.confirmText}>Start sharing</Text>
                </>
              )}
            </TouchableOpacity>
            <Text style={styles.footnote}>
              Only the people you pick can see this. Location is never shared with the whole trip.
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: Colors.bgCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  title: { fontFamily: Fonts.heading, fontSize: 19, color: Colors.textDark },
  subtitle: { fontFamily: Fonts.body, fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  body: { paddingHorizontal: 20 },
  sectionLabel: {
    fontFamily: Fonts.bodySemiBold,
    fontSize: 11,
    letterSpacing: 1.2,
    color: Colors.textMuted,
    marginTop: 20,
    marginBottom: 10,
  },
  empty: { fontFamily: Fonts.body, fontSize: 14, color: Colors.textMuted, paddingVertical: 12 },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 8,
  },
  personOn: { borderColor: Colors.primary, backgroundColor: '#F4FAEC' },
  avatar: { width: 36, height: 36, borderRadius: 18, marginRight: 12 },
  avatarFallback: { backgroundColor: Colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontFamily: Fonts.bodyBold, color: Colors.white, fontSize: 15 },
  personName: { flex: 1, fontFamily: Fonts.body, fontSize: 15, color: Colors.textDark },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontFamily: Fonts.body, fontSize: 14, color: Colors.textBody },
  chipTextOn: { color: Colors.white, fontFamily: Fonts.bodySemiBold },
  hint: { fontFamily: Fonts.body, fontSize: 12, color: Colors.textMuted, marginTop: 8, lineHeight: 17 },
  error: {
    fontFamily: Fonts.body,
    fontSize: 13,
    color: Colors.error,
    backgroundColor: Colors.errorBg,
    borderRadius: 10,
    padding: 10,
    marginTop: 16,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderTopColor: Colors.borderLight,
  },
  confirm: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    paddingVertical: 15,
    borderRadius: 14,
  },
  confirmDisabled: { opacity: 0.45 },
  confirmText: { fontFamily: Fonts.bodyBold, fontSize: 16, color: Colors.white },
  footnote: {
    fontFamily: Fonts.body,
    fontSize: 11.5,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 16,
  },
});
