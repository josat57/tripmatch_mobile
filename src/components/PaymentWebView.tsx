import { useMemo, useState } from 'react';
import { View, Modal, TouchableOpacity, Text, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../api/api';
import { Colors, Fonts } from '../theme';

interface PaymentWebViewProps {
  visible: boolean;
  onClose: () => void;
  /** Payment completed (and verified, when `onVerify` is given). */
  onSuccess: () => void;
  title?: string;

  /**
   * Stripe hosted Checkout (Pro subscription). Loaded directly; completion is
   * detected from the redirect to the success/cancel URL.
   */
  checkoutUrl?: string;

  /** Otherwise: our hosted checkout page (/api/payments/checkout) with these params. */
  provider?: 'stripe' | 'flutterwave';
  amount?: number; // major units
  currency?: string;
  clientSecret?: string; // Stripe PaymentIntent
  publicKey?: string; // Flutterwave
  txRef?: string;
  customer?: { email: string; name: string };
  meta?: Record<string, string>;
  paymentPlan?: string | number; // Flutterwave recurring (enrols the card)

  /**
   * Confirm a completed payment server-side with the provider transaction id
   * (e.g. Payments.verifyBadge, Subscriptions.flwVerify). The webhook is the
   * authoritative grant, so a failure here is reported but not fatal.
   */
  onVerify?: (transactionId: string) => Promise<unknown>;
}

type PageMessage =
  | { type: 'payment_success'; transactionId?: string | number }
  | { type: 'payment_error'; message?: string }
  | { type: 'payment_close' };

// Stripe Checkout redirects here when done (see the API's subscription routes).
const STRIPE_SUCCESS = 'upgraded=true';
const STRIPE_CANCEL = 'upgrade_cancelled=true';

/**
 * In-app payment sheet. Loads the provider checkout in a WebView and listens
 * for the page's postMessage events (our hosted page emits payment_success /
 * payment_error / payment_close), so the app knows when to verify and refresh.
 */
export default function PaymentWebView(props: PaymentWebViewProps) {
  const { visible, onClose, onSuccess, onVerify, checkoutUrl, title } = props;
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const uri = useMemo(() => {
    if (checkoutUrl) return checkoutUrl;
    const params = new URLSearchParams({
      provider: props.provider ?? 'stripe',
      amount: String(props.amount ?? ''),
      currency: props.currency ?? 'USD',
      clientSecret: props.clientSecret ?? '',
      publicKey: props.publicKey ?? '',
      txRef: props.txRef ?? '',
      customer: JSON.stringify(props.customer ?? {}),
      meta: JSON.stringify(props.meta ?? {}),
    });
    if (props.paymentPlan != null && props.paymentPlan !== '') params.set('paymentPlan', String(props.paymentPlan));
    return `${API_BASE_URL}/payments/checkout?${params.toString()}`;
  }, [checkoutUrl, props.provider, props.amount, props.currency, props.clientSecret, props.publicKey,
    props.txRef, props.customer, props.meta, props.paymentPlan]);

  const complete = async (transactionId?: string) => {
    if (onVerify && transactionId) {
      setVerifying(true);
      try {
        await onVerify(transactionId);
      } catch {
        Alert.alert(
          'Payment received',
          "We're still confirming your payment. It will show on your account in a moment.",
        );
      } finally {
        setVerifying(false);
      }
    }
    onSuccess();
  };

  const onMessage = (event: WebViewMessageEvent) => {
    let msg: PageMessage;
    try {
      msg = JSON.parse(event.nativeEvent.data) as PageMessage;
    } catch {
      return;
    }
    if (msg.type === 'payment_success') {
      complete(msg.transactionId != null ? String(msg.transactionId) : undefined);
    } else if (msg.type === 'payment_error') {
      setError(msg.message || 'Payment was not successful. Please try again.');
    } else if (msg.type === 'payment_close') {
      onClose();
    }
  };

  // Stripe hosted Checkout finishes by redirecting to our web app; intercept
  // that instead of loading the site inside the sheet.
  const onShouldStartLoad = (req: ShouldStartLoadRequest) => {
    if (!checkoutUrl) return true;
    if (req.url.includes(STRIPE_SUCCESS)) { complete(); return false; }
    if (req.url.includes(STRIPE_CANCEL)) { onClose(); return false; }
    return true;
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>{title ?? 'Secure checkout'}</Text>
          <TouchableOpacity onPress={onClose} disabled={verifying} accessibilityLabel="Close checkout" style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={Colors.textDark} />
          </TouchableOpacity>
        </View>

        {!!error && (
          <View style={styles.errorBar}>
            <Ionicons name="alert-circle-outline" size={16} color={Colors.error} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {visible && (
          <WebView
            source={{ uri }}
            onMessage={onMessage}
            onShouldStartLoadWithRequest={onShouldStartLoad}
            onLoadStart={() => { setLoading(true); setError(null); }}
            onLoadEnd={() => setLoading(false)}
            onError={() => { setLoading(false); setError('Could not load the payment page. Check your connection and try again.'); }}
            javaScriptEnabled
            domStorageEnabled
            setSupportMultipleWindows={false}
            style={styles.webview}
          />
        )}

        {(loading || verifying) && (
          <View style={styles.overlay} pointerEvents="none">
            <ActivityIndicator size="large" color={Colors.primary} />
            {verifying && <Text style={styles.overlayText}>Confirming your payment…</Text>}
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderLight,
  },
  title: { fontSize: 16, fontFamily: Fonts.heading, color: Colors.textDark },
  closeBtn: { padding: 4 },
  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.errorBg,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  errorText: { flex: 1, fontSize: 13, fontFamily: Fonts.body, color: Colors.error },
  webview: { flex: 1 },
  overlay: {
    ...StyleSheet.absoluteFill,
    top: 56,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.7)',
    gap: 12,
  },
  overlayText: { fontSize: 14, fontFamily: Fonts.body, color: Colors.textMuted },
});
