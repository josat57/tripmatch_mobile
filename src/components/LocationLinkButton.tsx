import { useState } from 'react';
import { TouchableOpacity, Text, StyleSheet, Alert, Share, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LocationShares } from '../api/api';
import { Colors, Fonts } from '../theme';

/**
 * Send a location link to someone without a TripMatch account — over WhatsApp,
 * SMS, or anything else in the native share sheet.
 *
 * This is a weaker model than in-app sharing and the UI says so before anything
 * is created. The recipient cannot be authenticated, so the link is a bearer
 * credential: whoever ends up holding it can view. Messages get forwarded, so
 * the confirmation is deliberately blunt rather than reassuring.
 */

const DEFAULT_WEB_URL = 'https://tripmatch.online';
const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL ?? DEFAULT_WEB_URL).replace(/\/$/, '');

/** Kept short: a sent message cannot be unsent, only revoked. */
const LINK_MINUTES = 60;

export default function LocationLinkButton({ shareId }: { shareId: string }) {
  const [busy, setBusy] = useState(false);

  const createAndShare = async () => {
    setBusy(true);
    try {
      const { token } = await LocationShares.createLink(shareId, {
        durationMinutes: LINK_MINUTES,
        // Coarse: a forwarded link showing a neighbourhood is survivable; one
        // showing a doorstep is not. Exact stays an in-app-only option.
        precision: 'approx',
      });

      const url = `${WEB_URL}/live/${token}`;

      await Share.share({
        message: `I'm sharing my location with you for the next hour: ${url}`,
        url, // iOS uses this for richer targets; Android reads `message`.
      });
    } catch (e: any) {
      Alert.alert(
        'Could not create link',
        e?.response?.data?.message ?? 'Please try again in a moment.',
      );
    } finally {
      setBusy(false);
    }
  };

  const confirm = () => {
    Alert.alert(
      'Send a location link?',
      `Anyone who has this link can see your approximate location for the next hour — including anyone it gets forwarded to. You can revoke it at any time, but you cannot unsend the message.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Create link', style: 'destructive', onPress: createAndShare },
      ],
    );
  };

  return (
    <TouchableOpacity
      style={styles.button}
      onPress={confirm}
      disabled={busy}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel="Send a location link to someone without a TripMatch account"
    >
      {busy ? (
        <ActivityIndicator size="small" color={Colors.textBody} />
      ) : (
        <Ionicons name="share-outline" size={17} color={Colors.textBody} />
      )}
      <Text style={styles.text}>Send a link to someone off TripMatch</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.bgCard,
  },
  text: { fontFamily: Fonts.bodySemiBold, fontSize: 13.5, color: Colors.textBody },
});
