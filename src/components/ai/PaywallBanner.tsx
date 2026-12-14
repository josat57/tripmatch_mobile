import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Colors, Fonts } from '../../theme';
import type { Paywall } from './types';

const FEATURE_LABEL: Record<string, string> = {
  advancedFilters: 'Advanced filters',
  matchViewLimit: 'Unlimited matches',
  priorityRanking: 'Priority ranking',
  conversationLimit: 'Unlimited conversations',
};

/** Shown when the curator hits a Pro-gated feature. Opens the Pro screen. */
export default function PaywallBanner({ paywall }: { paywall: Paywall }) {
  return (
    <View style={styles.banner}>
      <View style={styles.icon}>
        <Ionicons name="star" size={14} color={Colors.earth} />
      </View>
      <View style={styles.body}>
        <Text style={styles.kicker}>{FEATURE_LABEL[paywall.feature] || 'TripMatch Pro'}</Text>
        <Text style={styles.message}>{paywall.message}</Text>
        <TouchableOpacity
          style={styles.btn}
          onPress={() => router.push('/profile/pro-subscription')}
          accessibilityRole="button"
        >
          <Text style={styles.btnText}>Upgrade{paywall.priceLabel ? ` — ${paywall.priceLabel}` : ''}</Text>
          <Ionicons name="arrow-forward" size={12} color={Colors.white} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: Colors.warningBg,
    borderColor: Colors.warningBorder,
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 12,
  },
  icon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Colors.warningBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 4 },
  kicker: { fontSize: 11, fontFamily: Fonts.bodyBold, color: Colors.warning, textTransform: 'uppercase', letterSpacing: 0.5 },
  message: { fontSize: 13, fontFamily: Fonts.body, color: Colors.textBody, lineHeight: 18 },
  btn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.earth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 4,
  },
  btnText: { fontSize: 12, fontFamily: Fonts.bodyBold, color: Colors.white },
});
