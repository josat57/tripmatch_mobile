import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  Subscriptions, type ProPriceQuote, type SubscriptionCheckout, type SubscriptionStatus,
} from '../../src/api/api';
import { Colors, Fonts } from '../../src/theme';
import PaymentWebView from '../../src/components/PaymentWebView';

// Mirrors Subscription.PLANS.pro on the API.
const PRO_BENEFITS = [
  'Unlimited daily matches',
  'Unlimited conversations',
  'Advanced match filters',
  'Priority ranking for your trips',
  'Read receipts',
];

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null;

const apiMessage = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback;

// After checkout the webhook may land a moment later — poll briefly for Pro.
const CONFIRM_ATTEMPTS = 4;
const CONFIRM_DELAY_MS = 2500;
const wait = (ms: number) => new Promise<void>((r) => { setTimeout(r, ms); });

export default function ProSubscriptionScreen() {
  const [status, setStatus] = useState<SubscriptionStatus | null>(null);
  const [quote, setQuote] = useState<ProPriceQuote | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [checkout, setCheckout] = useState<SubscriptionCheckout | null>(null);

  const load = useCallback(async () => {
    const [s, q] = await Promise.allSettled([Subscriptions.getStatus(), Subscriptions.getPrice()]);
    if (s.status === 'fulfilled') setStatus(s.value);
    if (q.status === 'fulfilled') setQuote(q.value);
    setLoading(false);
    return s.status === 'fulfilled' ? s.value : null;
  }, []);

  useEffect(() => { load(); }, [load]);

  const subscribe = async () => {
    if (starting) return;
    setStarting(true);
    try {
      setCheckout(await Subscriptions.create());
    } catch (e) {
      Alert.alert('Could not start checkout', apiMessage(e, 'Please try again in a moment.'));
    } finally {
      setStarting(false);
    }
  };

  const onPaid = async () => {
    setCheckout(null);
    setConfirming(true);
    try {
      for (let i = 0; i < CONFIRM_ATTEMPTS; i += 1) {
        const s = await load();
        if (s?.isPro) {
          Alert.alert("You're Pro! 🎉", 'Your Pro benefits are unlocked.');
          return;
        }
        await wait(CONFIRM_DELAY_MS);
      }
      Alert.alert('Payment received', "We're still confirming it — Pro will switch on in a moment.");
    } finally {
      setConfirming(false);
    }
  };

  const cancel = () => {
    Alert.alert(
      'Cancel Pro?',
      `Your subscription won't renew. You keep Pro until ${fmtDate(status?.currentPeriodEnd) ?? 'the end of this period'}.`,
      [
        { text: 'Keep Pro', style: 'cancel' },
        {
          text: 'Cancel renewal',
          style: 'destructive',
          onPress: async () => {
            setCancelling(true);
            try {
              await Subscriptions.cancel();
              await load();
            } catch (e) {
              Alert.alert('Could not cancel', apiMessage(e, 'Please try again.'));
            } finally {
              setCancelling(false);
            }
          },
        },
      ],
    );
  };

  if (loading) {
    return (
      <>
        <Stack.Screen options={{ title: 'TripMatch Pro' }} />
        <View style={styles.center}><ActivityIndicator size="large" color={Colors.primary} /></View>
      </>
    );
  }

  const isPro = status?.isPro === true;
  const periodEnd = fmtDate(status?.currentPeriodEnd);
  const per = quote ? (quote.periodDays === 30 ? 'month' : `${quote.periodDays} days`) : 'month';

  return (
    <>
      <Stack.Screen options={{ title: 'TripMatch Pro' }} />
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Ionicons name="star" size={44} color={Colors.primary} />
          <Text style={styles.title}>TripMatch Pro</Text>
          <Text style={styles.subtitle}>Unlimited matching and priority visibility for your trips</Text>
        </View>

        {isPro && (
          <View style={styles.statusCard}>
            <Ionicons name="checkmark-circle" size={24} color={Colors.forest} />
            <View style={{ flex: 1 }}>
              <Text style={styles.statusTitle}>You&apos;re a Pro member</Text>
              {!!periodEnd && (
                <Text style={styles.statusText}>
                  {status?.cancelAtPeriodEnd ? `Active until ${periodEnd} · won't renew` : `Renews or ends on ${periodEnd}`}
                </Text>
              )}
            </View>
          </View>
        )}

        <View style={styles.planCard}>
          <View style={styles.planHeader}>
            <Text style={styles.planName}>Pro</Text>
            {quote ? (
              <Text style={styles.planPrice}>
                {quote.label}<Text style={styles.planPer}> / {per}</Text>
              </Text>
            ) : (
              <Text style={styles.planPer}>Price shown at checkout</Text>
            )}
          </View>

          <View style={styles.benefitsList}>
            {PRO_BENEFITS.map((b) => (
              <View key={b} style={styles.benefitItem}>
                <Ionicons name="checkmark" size={18} color={Colors.forest} />
                <Text style={styles.benefitText}>{b}</Text>
              </View>
            ))}
          </View>

          {!isPro && (
            <TouchableOpacity
              style={[styles.primaryBtn, (starting || confirming) && styles.disabled]}
              onPress={subscribe}
              disabled={starting || confirming}
              accessibilityLabel="Subscribe to TripMatch Pro"
            >
              {starting || confirming
                ? <ActivityIndicator color={Colors.white} />
                : <Text style={styles.primaryBtnText}>{quote ? `Get Pro — ${quote.priceLabel}` : 'Get Pro'}</Text>}
            </TouchableOpacity>
          )}

          {isPro && !status?.cancelAtPeriodEnd && (
            <TouchableOpacity style={styles.secondaryBtn} onPress={cancel} disabled={cancelling}>
              {cancelling
                ? <ActivityIndicator color={Colors.textMuted} />
                : <Text style={styles.secondaryBtnText}>Cancel renewal</Text>}
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.faqSection}>
          <Text style={styles.faqTitle}>Questions</Text>
          <View style={styles.faqItem}>
            <Text style={styles.faqQ}>Can I cancel anytime?</Text>
            <Text style={styles.faqA}>Yes. Cancelling stops renewal and you keep Pro until the end of the period you paid for.</Text>
          </View>
          <View style={styles.faqItem}>
            <Text style={styles.faqQ}>How do I pay?</Text>
            <Text style={styles.faqA}>
              Checkout is secure and in your local currency where supported — by card, or local options such as bank transfer
              for one-off payments. Automatic renewals are charged to a card.
            </Text>
          </View>
        </View>
      </ScrollView>

      {checkout?.provider === 'stripe' && (
        <PaymentWebView
          visible
          title="TripMatch Pro"
          checkoutUrl={checkout.checkoutUrl}
          onClose={() => setCheckout(null)}
          onSuccess={onPaid}
        />
      )}
      {checkout?.provider === 'flutterwave' && (
        <PaymentWebView
          visible
          title="TripMatch Pro"
          provider="flutterwave"
          amount={checkout.amount}
          currency={checkout.currency}
          publicKey={checkout.publicKey}
          txRef={checkout.txRef}
          customer={checkout.customer}
          meta={checkout.meta}
          paymentPlan={checkout.paymentPlan}
          onVerify={Subscriptions.flwVerify}
          onClose={() => setCheckout(null)}
          onSuccess={onPaid}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.mist },
  content: { padding: 20, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.mist },
  header: { alignItems: 'center', marginBottom: 24, paddingTop: 12 },
  title: { fontSize: 28, fontFamily: Fonts.heading, color: Colors.textDark, marginTop: 12 },
  subtitle: { fontSize: 14, fontFamily: Fonts.body, color: Colors.textMuted, marginTop: 8, textAlign: 'center' },
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: Colors.forest,
  },
  statusTitle: { fontSize: 14, fontFamily: Fonts.bodyBold, color: Colors.forest },
  statusText: { fontSize: 12, fontFamily: Fonts.body, color: Colors.textMuted, marginTop: 2 },
  planCard: {
    backgroundColor: Colors.white,
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    borderWidth: 2,
    borderColor: Colors.primary,
  },
  planHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16 },
  planName: { fontSize: 18, fontFamily: Fonts.heading, color: Colors.textDark },
  planPrice: { fontSize: 22, fontFamily: Fonts.heading, color: Colors.primaryDark },
  planPer: { fontSize: 13, fontFamily: Fonts.body, color: Colors.textMuted },
  benefitsList: { marginBottom: 20, gap: 12 },
  benefitItem: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  benefitText: { fontSize: 13, fontFamily: Fonts.body, color: Colors.textDark, flex: 1 },
  primaryBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    minHeight: 48,
    justifyContent: 'center',
  },
  primaryBtnText: { fontSize: 15, fontFamily: Fonts.bodyBold, color: Colors.white },
  secondaryBtn: {
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    minHeight: 44,
    justifyContent: 'center',
  },
  secondaryBtnText: { fontSize: 14, fontFamily: Fonts.bodySemiBold, color: Colors.textMuted },
  disabled: { opacity: 0.6 },
  faqSection: { marginTop: 4 },
  faqTitle: { fontSize: 16, fontFamily: Fonts.heading, color: Colors.textDark, marginBottom: 12 },
  faqItem: {
    backgroundColor: Colors.white,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  faqQ: { fontSize: 13, fontFamily: Fonts.bodyBold, color: Colors.textDark, marginBottom: 6 },
  faqA: { fontSize: 12, fontFamily: Fonts.body, color: Colors.textMuted, lineHeight: 18 },
});
